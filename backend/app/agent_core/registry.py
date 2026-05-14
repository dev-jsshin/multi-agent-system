"""Agent plugin registry — YAML built-ins + DB user catalog merge.

Two sources feed the live registry:

1. **YAML built-ins** — `agents/<name>/config.yaml` + `prompt.md`. Always
   present, version-controlled, the platform's defaults.
2. **DB user catalog** — rows in `custom_agents` (Phase 3A). Created at
   runtime via the admin API.

On name collision **DB wins** so an admin can override a built-in's
config/prompt without touching YAML. The compiled-graph cache in
`app.graph.runner` is invalidated whenever the registry changes (see
`invalidate_agents`).

Nothing in the codebase should hardcode an agent name — call sites
resolve agents through this registry.
"""
from __future__ import annotations

from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field

from app.persistence.catalog import list_custom_agents


class AgentConfig(BaseModel):
    name: str
    model: str
    temperature: float = 0.0
    prompt: str = "prompt.md"
    description: str | None = None
    # Workflow role:
    #   - "agent"        → leaf node, runs a ReAct agent and answers the user
    #   - "supervisor"   → one-shot router: picks ONE sub-agent and exits
    #   - "orchestrator" → iterative router: re-evaluates after each worker,
    #                      can route again or FINISH (max_iterations bounds it)
    kind: Literal["agent", "supervisor", "orchestrator"] = "agent"
    delegates_to: list[str] = Field(default_factory=list)
    # MCP server names (from `backend/config/mcp.yaml`). Only meaningful
    # for `kind: agent` — routers do not invoke tools directly.
    mcp_servers: list[str] = Field(default_factory=list)
    # Knowledge base names (from `backend/config/knowledge.yaml`). Each
    # base exposes itself to the agent as a `search_<name>` tool. Only
    # meaningful for `kind: agent`.
    knowledge: list[str] = Field(default_factory=list)
    # For `kind: orchestrator` only: cap on how many worker hops per user
    # turn before the loop force-finishes (counted from AI messages emitted
    # since the last HumanMessage). Prevents runaway loops.
    max_iterations: int = 6
    # Discoverability surface — 일반 챗 picker / 시스템 에이전트 list 에 노출
    # 할지, 별도 전용 메뉴 (RPA 등) 에서만 보일지 분류. 기본 'chat'.
    # 'rpa' = 자체 surface (/rpa) 에서만 호출, 챗 / 시스템 에이전트 list 에서 숨김.
    category: Literal["chat", "rpa"] = "chat"


class AgentDefinition(BaseModel):
    config: AgentConfig
    prompt_text: str
    # Filesystem path of the agent's plugin folder. None for DB-backed
    # agents (Phase 3A) since they have no on-disk presence.
    path: Path | None = None
    # Provenance — useful in the admin UI to mark "built-in vs custom".
    source: Literal["yaml", "db"] = "yaml"


DEFAULT_AGENTS_DIR = Path("agents")

# In-process cache of the merged registry. Cleared via `invalidate_agents()`
# when the DB user catalog changes. Synchronous reads (sync `load_agents`)
# return the cached snapshot; the cache is populated lazily on first call
# and refreshed by the FastAPI mutation handlers.
_cache: dict[str, AgentDefinition] | None = None


def _load_yaml_agents(agents_dir: Path) -> dict[str, AgentDefinition]:
    out: dict[str, AgentDefinition] = {}
    if not agents_dir.exists():
        return out
    for child in sorted(agents_dir.iterdir()):
        if not child.is_dir() or child.name.startswith("."):
            continue
        cfg_path = child / "config.yaml"
        if not cfg_path.exists():
            continue
        cfg = AgentConfig.model_validate(yaml.safe_load(cfg_path.read_text()))
        prompt_text = (child / cfg.prompt).read_text()
        if cfg.name in out:
            raise ValueError(f"Duplicate YAML agent name: {cfg.name}")
        out[cfg.name] = AgentDefinition(
            config=cfg, prompt_text=prompt_text, path=child, source="yaml"
        )
    return out


def _row_to_definition(row: dict) -> AgentDefinition:
    """Translate a `custom_agents` row into an AgentDefinition.

    DB rows store the prompt body inline (no `prompt.md` indirection).
    """
    cfg = AgentConfig(
        name=row["name"],
        model=row["model"],
        temperature=row.get("temperature", 0.0),
        prompt="<inline>",  # marker — for DB agents, prompt_text is authoritative
        description=row.get("description"),
        kind=row.get("kind", "agent"),
        delegates_to=row.get("delegates_to") or [],
        mcp_servers=row.get("mcp_servers") or [],
        knowledge=row.get("knowledge") or [],
        max_iterations=row.get("max_iterations", 6),
    )
    return AgentDefinition(
        config=cfg, prompt_text=row.get("prompt", ""), path=None, source="db"
    )


async def load_agents_async(
    agents_dir: Path | None = None,
) -> dict[str, AgentDefinition]:
    """Async load: YAML built-ins overlaid with DB user catalog (DB wins).

    Refreshes the in-process cache so subsequent sync `load_agents()` reads
    see the latest state. Also clears the downstream compiled-graph cache
    so any topology change takes effect on the next request.

    Lifespan startup calls this once. Every mutating endpoint
    (POST/PUT/DELETE on /agents) calls this after the DB write.
    """
    global _cache
    yaml_part = _load_yaml_agents(agents_dir or DEFAULT_AGENTS_DIR)
    db_rows = await list_custom_agents()
    merged = dict(yaml_part)  # start from YAML
    for row in db_rows:
        merged[row["name"]] = _row_to_definition(row)  # DB wins
    _cache = merged
    # Local import — graph.runner imports from agent_core, so module-level
    # would cycle.
    from app.graph.runner import get_workflow

    get_workflow.cache_clear()
    return merged


def load_agents(agents_dir: Path | None = None) -> dict[str, AgentDefinition]:
    """Sync accessor used by request handlers and graph compilation.

    Returns the cache populated by `load_agents_async` (warmed during
    lifespan startup). If never warmed (e.g. ad-hoc script before the
    FastAPI lifecycle), falls back to YAML only — DB-defined agents
    won't appear until an async caller refreshes the cache.
    """
    global _cache
    if _cache is not None:
        return _cache
    _cache = _load_yaml_agents(agents_dir or DEFAULT_AGENTS_DIR)
    return _cache


def get_agent(name: str) -> AgentDefinition:
    agents = load_agents()
    if name not in agents:
        raise KeyError(f"Unknown agent {name!r}. Known: {sorted(agents)}")
    return agents[name]
