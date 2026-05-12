"""Agents API — read + admin-gated mutate.

GET endpoints expose the merged registry (YAML built-ins + DB user
catalog). POST/PUT/DELETE write to `custom_agents` and refresh the
in-process registry + compiled-graph caches so changes take effect on
the next request.

Built-in agents (source: 'yaml') CANNOT be deleted via this API — only
DB-defined agents (source: 'db') are deletable. To override a built-in,
upsert a DB row with the same name; DB wins on collision.

Mutation endpoints depend on `require_admin` (Bearer ADMIN_TOKEN).
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.agent_core import load_agents, load_agents_async
from app.auth import require_admin, require_auth
from app.persistence import (
    delete_custom_agent,
    list_custom_agents,
    upsert_custom_agent,
)
from app.workflow import load_workflows

router = APIRouter(dependencies=[Depends(require_auth)])


# ───────── request models ─────────


class AgentUpsert(BaseModel):
    """Payload for POST /agents and PUT /agents/{name}.

    `prompt` is the inline system prompt body — for DB agents there is
    no `prompt.md` indirection. All other fields mirror `AgentConfig`.
    """

    name: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_\-]+$")
    kind: Literal["agent", "supervisor", "orchestrator"] = "agent"
    model: str
    temperature: float = 0.0
    prompt: str
    description: str | None = None
    delegates_to: list[str] = Field(default_factory=list)
    mcp_servers: list[str] = Field(default_factory=list)
    knowledge: list[str] = Field(default_factory=list)
    max_iterations: int = 6


# ───────── read endpoints ─────────


def _agent_detail(name: str) -> dict:
    agents = load_agents()
    if name not in agents:
        raise HTTPException(status_code=404, detail=f"Unknown agent {name!r}.")
    d = agents[name]
    cfg = d.config
    return {
        "name": cfg.name,
        "kind": cfg.kind,
        "model": cfg.model,
        "temperature": cfg.temperature,
        "description": cfg.description,
        "delegates_to": cfg.delegates_to,
        "mcp_servers": cfg.mcp_servers,
        "knowledge": cfg.knowledge,
        "max_iterations": cfg.max_iterations if cfg.kind == "orchestrator" else None,
        "prompt": d.prompt_text,
        "source": d.source,
    }


@router.get("/agents/{name}")
def get_agent_detail(name: str) -> dict:
    return _agent_detail(name)


@router.get("/workflows/{name}")
def get_workflow_detail(name: str) -> dict:
    """Full detail for a workflow (vs `/graph/{name}` which only returns
    topology) — adds description + per-node agent links."""
    workflows = load_workflows()
    if name not in workflows:
        raise HTTPException(status_code=404, detail=f"Unknown workflow {name!r}.")
    wf = workflows[name]
    agents = load_agents()
    return {
        "name": wf.name,
        "description": wf.description,
        "nodes": [
            {
                "id": n.id,
                "agent": n.agent,
                "label": n.label or n.id,
                "agent_description": (
                    agents[n.agent].config.description if n.agent in agents else None
                ),
                "agent_model": (
                    agents[n.agent].config.model if n.agent in agents else None
                ),
            }
            for n in wf.nodes
        ],
    }


# ───────── mutate endpoints (admin-gated) ─────────


@router.post(
    "/agents",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin)],
)
async def create_agent(payload: AgentUpsert) -> dict:
    """Create a new DB-backed agent. 409 if the name already exists in
    the DB (overrides of YAML built-ins are also via this endpoint —
    YAML names that don't yet have a DB row are creatable to shadow
    them)."""
    existing = {row["name"] for row in await list_custom_agents()}
    if payload.name in existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Agent {payload.name!r} already exists. Use PUT to update.",
        )
    _validate_references(payload)
    await upsert_custom_agent(payload.model_dump())
    await load_agents_async()
    return _agent_detail(payload.name)


@router.put(
    "/agents/{name}",
    dependencies=[Depends(require_admin)],
)
async def update_agent(name: str, payload: AgentUpsert) -> dict:
    if name != payload.name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="URL name and payload name must match.",
        )
    _validate_references(payload)
    await upsert_custom_agent(payload.model_dump())
    await load_agents_async()
    return _agent_detail(payload.name)


@router.delete(
    "/agents/{name}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
async def remove_agent(name: str) -> None:
    """Delete a DB-defined agent. Built-in (YAML) agents cannot be
    deleted — they're version-controlled. 404 if no DB row matches."""
    deleted = await delete_custom_agent(name)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"No DB-backed agent named {name!r} (built-in YAML agents are "
                "not deletable via the API)."
            ),
        )
    await load_agents_async()


# ───────── helpers ─────────


def _validate_references(payload: AgentUpsert) -> None:
    """Reject upserts that reference unknown delegates / MCP servers /
    knowledge bases. Better to fail at write time than at compile time
    when a user tries to chat with the broken agent."""
    if payload.delegates_to:
        # Read against the current cache; the new agent isn't in it yet,
        # but its delegates must already exist.
        known = set(load_agents())
        unknown = [d for d in payload.delegates_to if d not in known]
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown delegate(s): {unknown}",
            )
    # MCP and knowledge bases are validated leniently (they may be added
    # later); the consuming agent will simply have empty toolsets until
    # the dependency catches up. Still, surface the warning via the
    # detail response by silently allowing — admins see the empty list
    # in the UI and can correct.
