"""GET /graph/{name} — return the graph topology for the trace inspector.

Resolves any runnable name (workflow YAML, supervisor, simple agent) to a
small JSON shape the frontend can render without re-walking the LangGraph
internals.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.agent_core import load_agents
from app.workflow import load_workflows

router = APIRouter()

START = "__start__"
END = "__end__"


@router.get("/graph/{name}")
def graph(name: str) -> dict[str, object]:
    workflows = load_workflows()
    agents = load_agents()

    # Workflows take precedence on name collision (matches runtime resolver).
    if name in workflows:
        return _from_workflow(workflows[name])
    if name in agents:
        return _from_agent(agents[name], agents)

    raise HTTPException(status_code=404, detail=f"Unknown runnable {name!r}.")


def _from_workflow(wf) -> dict[str, object]:
    nodes = [
        {
            "id": START,
            "kind": "sentinel",
            "label": "start",
        },
        *[
            {
                "id": n.id,
                "kind": "agent",
                "label": n.label or n.id,
                "agent": n.agent,
            }
            for n in wf.nodes
        ],
        {"id": END, "kind": "sentinel", "label": "end"},
    ]
    edges = [{"from": e.src, "to": e.dst} for e in wf.edges]
    return {
        "name": wf.name,
        "kind": "workflow",
        "description": wf.description,
        "nodes": nodes,
        "edges": edges,
    }


def _from_agent(definition, agents) -> dict[str, object]:
    cfg = definition.config

    if cfg.kind == "supervisor":
        delegates = cfg.delegates_to
        nodes = [
            {"id": START, "kind": "sentinel", "label": "start"},
            {"id": cfg.name, "kind": "supervisor", "label": cfg.name},
            *[
                {
                    "id": d,
                    "kind": "agent",
                    "label": d,
                    "agent": d,
                    "description": (
                        agents[d].config.description if d in agents else None
                    ),
                }
                for d in delegates
            ],
            {"id": END, "kind": "sentinel", "label": "end"},
        ]
        edges = [
            {"from": START, "to": cfg.name},
            *[{"from": cfg.name, "to": d, "conditional": True} for d in delegates],
            *[{"from": d, "to": END} for d in delegates],
        ]
        return {
            "name": cfg.name,
            "kind": "supervisor",
            "description": cfg.description,
            "nodes": nodes,
            "edges": edges,
        }

    # Simple leaf agent
    nodes = [
        {"id": START, "kind": "sentinel", "label": "start"},
        {"id": cfg.name, "kind": "agent", "label": cfg.name, "agent": cfg.name},
        {"id": END, "kind": "sentinel", "label": "end"},
    ]
    edges = [
        {"from": START, "to": cfg.name},
        {"from": cfg.name, "to": END},
    ]
    return {
        "name": cfg.name,
        "kind": "agent",
        "description": cfg.description,
        "nodes": nodes,
        "edges": edges,
    }
