"""GET /agents, /agents/{name} — full agent / runnable details.

`/health` already lists agents at a high level for the catalog. This
router provides the per-item detail (system prompt, model, knowledge,
tools, delegates) plus the matching workflow detail endpoint, both
keyed by the same name namespace as `/chat` and `/graph/{name}`.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.agent_core import load_agents
from app.workflow import load_workflows

router = APIRouter()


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
    }


@router.get("/agents/{name}")
def get_agent_detail(name: str) -> dict:
    return _agent_detail(name)


@router.get("/workflows/{name}")
def get_workflow_detail(name: str) -> dict:
    """Full detail for a YAML workflow (vs `/graph/{name}` which only
    returns the topology) — adds description + per-node agent links."""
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
