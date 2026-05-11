"""Workflow definition schema.

A workflow is a YAML file under `backend/workflows/<name>.yaml` that wires
existing leaf agents together as a directed graph. Edges may reference the
sentinels `__start__` and `__end__`. The graph compiler in `app.graph.runner`
turns a `WorkflowDef` into a runnable LangGraph.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

START_SENTINEL = "__start__"
END_SENTINEL = "__end__"


class WorkflowNode(BaseModel):
    """One node in the workflow graph.

    `id`     — local name, used in edges
    `agent`  — must be an `AgentDefinition.name` whose `kind` is `"agent"`
               (nested supervisors and workflows are not supported yet)
    `label`  — optional human-readable label for trace UIs (defaults to id)
    """

    id: str
    agent: str
    label: str | None = None


class WorkflowEdge(BaseModel):
    """One directed edge.

    `from`/`to` are reserved keywords in YAML so we keep them as the YAML
    keys but expose them as `src`/`dst` in Python.
    """

    model_config = ConfigDict(populate_by_name=True)

    src: str = Field(alias="from")
    dst: str = Field(alias="to")


class WorkflowDef(BaseModel):
    name: str
    description: str | None = None
    nodes: list[WorkflowNode]
    edges: list[WorkflowEdge]
    # Provenance — set by the registry, not by YAML files. Surfaced in
    # API responses so the admin UI can mark built-ins differently.
    source: Literal["yaml", "db"] = "yaml"
