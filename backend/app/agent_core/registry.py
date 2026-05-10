"""Agent plugin registry.

Scans `agents/<name>/config.yaml` and registers each agent. Nothing in the
codebase should hardcode an agent name — call sites resolve agents through
the registry.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field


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


class AgentDefinition(BaseModel):
    config: AgentConfig
    prompt_text: str
    path: Path


DEFAULT_AGENTS_DIR = Path("agents")


@lru_cache(maxsize=1)
def load_agents(agents_dir: Path | None = None) -> dict[str, AgentDefinition]:
    agents_dir = agents_dir or DEFAULT_AGENTS_DIR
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
            raise ValueError(f"Duplicate agent name: {cfg.name}")
        out[cfg.name] = AgentDefinition(config=cfg, prompt_text=prompt_text, path=child)
    return out


def get_agent(name: str) -> AgentDefinition:
    agents = load_agents()
    if name not in agents:
        raise KeyError(f"Unknown agent {name!r}. Known: {sorted(agents)}")
    return agents[name]
