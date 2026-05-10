"""Workflow plugin registry — scans `backend/workflows/*.yaml`.

Symmetric to `app.agent_core.registry`: drop a YAML file, get a workflow.
Nothing in the codebase should hardcode a workflow name; resolve through
`get_workflow_def(name)` or `load_workflows()`.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import yaml

from app.workflow.schema import WorkflowDef

DEFAULT_WORKFLOWS_DIR = Path("workflows")


@lru_cache(maxsize=1)
def load_workflows(workflows_dir: Path | None = None) -> dict[str, WorkflowDef]:
    workflows_dir = workflows_dir or DEFAULT_WORKFLOWS_DIR
    out: dict[str, WorkflowDef] = {}
    if not workflows_dir.exists():
        return out
    for path in sorted(workflows_dir.glob("*.yaml")):
        data = yaml.safe_load(path.read_text())
        wf = WorkflowDef.model_validate(data)
        if wf.name in out:
            raise ValueError(f"Duplicate workflow name: {wf.name}")
        out[wf.name] = wf
    return out


def get_workflow_def(name: str) -> WorkflowDef:
    workflows = load_workflows()
    if name not in workflows:
        raise KeyError(f"Unknown workflow {name!r}. Known: {sorted(workflows)}")
    return workflows[name]
