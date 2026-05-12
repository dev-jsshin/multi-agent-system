"""Workflows API — admin-gated CRUD.

Reads of individual workflows live in `api/agents.py::get_workflow_detail`
(historical — they share the same name namespace). This router adds the
collection + mutation surface:

  GET    /workflows           — list everything (merged YAML + DB)
  POST   /workflows           — create a DB-backed workflow
  PUT    /workflows/{name}    — update a DB-backed workflow
  DELETE /workflows/{name}    — delete a DB-backed workflow

DB wins on collision so an admin can shadow a YAML built-in.
Built-in YAML workflows cannot be deleted via this API.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.agent_core import load_agents
from app.auth import require_admin, require_auth
from app.persistence import (
    delete_custom_workflow,
    list_custom_workflows,
    upsert_custom_workflow,
)
from app.workflow import load_workflows, load_workflows_async
from app.workflow.schema import WorkflowDef

router = APIRouter(dependencies=[Depends(require_auth)])


class WorkflowNodeIn(BaseModel):
    id: str
    agent: str
    label: str | None = None


class WorkflowEdgeIn(BaseModel):
    """Input edges use friendlier `src`/`dst` field names; we translate
    to the YAML alias keys (`from`/`to`) before persistence so the round
    trip stays consistent with the YAML schema."""

    src: str = Field(alias="from")
    dst: str = Field(alias="to")

    model_config = {"populate_by_name": True}


class WorkflowUpsert(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_\-]+$")
    description: str | None = None
    nodes: list[WorkflowNodeIn]
    edges: list[WorkflowEdgeIn]


# ───────── read ─────────


@router.get("/workflows")
def list_workflows() -> dict:
    """Merged YAML+DB catalog. Each entry includes its source so the UI
    can mark built-ins separately from user-created ones."""
    return {
        "workflows": [
            {
                "name": wf.name,
                "description": wf.description,
                "nodes": [
                    {"id": n.id, "agent": n.agent, "label": n.label or n.id}
                    for n in wf.nodes
                ],
                "edges": [
                    {"from": e.src, "to": e.dst} for e in wf.edges
                ],
            }
            for wf in load_workflows().values()
        ],
    }


# ───────── mutate (admin) ─────────


@router.post(
    "/workflows",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin)],
)
async def create_workflow(payload: WorkflowUpsert) -> dict:
    existing = {row["name"] for row in await list_custom_workflows()}
    if payload.name in existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Workflow {payload.name!r} already exists. Use PUT to update.",
        )
    _validate(payload)
    await upsert_custom_workflow(_serialize(payload))
    await load_workflows_async()
    return _detail(payload.name)


@router.put(
    "/workflows/{name}",
    dependencies=[Depends(require_admin)],
)
async def update_workflow(name: str, payload: WorkflowUpsert) -> dict:
    if name != payload.name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="URL name and payload name must match.",
        )
    _validate(payload)
    await upsert_custom_workflow(_serialize(payload))
    await load_workflows_async()
    return _detail(payload.name)


@router.delete(
    "/workflows/{name}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
async def remove_workflow(name: str) -> None:
    deleted = await delete_custom_workflow(name)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"No DB-backed workflow named {name!r} (built-in YAML "
                "workflows are not deletable via the API)."
            ),
        )
    await load_workflows_async()


# ───────── helpers ─────────


def _serialize(payload: WorkflowUpsert) -> dict:
    """Persist edges with their YAML-alias keys (`from`/`to`) so reading
    back round-trips through the same Pydantic schema as YAML files."""
    return {
        "name": payload.name,
        "description": payload.description,
        "nodes": [n.model_dump() for n in payload.nodes],
        "edges": [{"from": e.src, "to": e.dst} for e in payload.edges],
    }


def _validate(payload: WorkflowUpsert) -> None:
    """Run the same structural checks the runtime compiler does, ahead
    of write — every node references a known leaf agent, every edge
    references a known node id (or a sentinel)."""
    # Try to validate via WorkflowDef so we get the same shape errors.
    try:
        WorkflowDef.model_validate(
            {
                "name": payload.name,
                "description": payload.description,
                "nodes": [n.model_dump() for n in payload.nodes],
                "edges": [{"from": e.src, "to": e.dst} for e in payload.edges],
            }
        )
    except Exception as e:  # pydantic.ValidationError
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Workflow shape invalid: {e}",
        ) from e

    agents = load_agents()
    node_ids = {n.id for n in payload.nodes}
    if len(node_ids) != len(payload.nodes):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Duplicate node id.",
        )

    for n in payload.nodes:
        if n.agent not in agents:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Node {n.id!r} references unknown agent {n.agent!r}.",
            )
        if agents[n.agent].config.kind != "agent":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Node {n.id!r} references {n.agent!r} of kind "
                    f"{agents[n.agent].config.kind!r}; only leaf agents are "
                    "allowed in workflow nodes."
                ),
            )

    sentinels = {"__start__", "__end__"}
    has_entry = False
    for e in payload.edges:
        src_ok = e.src in node_ids or e.src in sentinels
        dst_ok = e.dst in node_ids or e.dst in sentinels
        if not src_ok or not dst_ok:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Edge {e.src!r} → {e.dst!r} references unknown node.",
            )
        if e.src == "__start__":
            has_entry = True
    if not has_entry:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Workflow must have at least one edge from '__start__'.",
        )


def _detail(name: str) -> dict:
    workflows = load_workflows()
    if name not in workflows:
        raise HTTPException(status_code=404, detail=f"Unknown workflow {name!r}.")
    wf = workflows[name]
    return {
        "name": wf.name,
        "description": wf.description,
        "nodes": [
            {"id": n.id, "agent": n.agent, "label": n.label or n.id}
            for n in wf.nodes
        ],
        "edges": [{"from": e.src, "to": e.dst} for e in wf.edges],
    }
