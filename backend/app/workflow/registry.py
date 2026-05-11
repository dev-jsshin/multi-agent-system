"""Workflow plugin registry — YAML built-ins + DB user catalog merge.

Symmetric to `app.agent_core.registry`:

1. **YAML built-ins** — `backend/workflows/*.yaml`. Version-controlled
   defaults that ship with the platform.
2. **DB user catalog** — rows in `custom_workflows` (Phase 3A). Created
   at runtime via the admin API.

DB wins on name collision so an admin can override a built-in. The
compiled-graph cache in `app.graph.runner` is cleared whenever the
registry refreshes.
"""
from __future__ import annotations

from pathlib import Path

import yaml

from app.persistence.catalog import list_custom_workflows
from app.workflow.schema import WorkflowDef

DEFAULT_WORKFLOWS_DIR = Path("workflows")

_cache: dict[str, WorkflowDef] | None = None


def _load_yaml_workflows(workflows_dir: Path) -> dict[str, WorkflowDef]:
    out: dict[str, WorkflowDef] = {}
    if not workflows_dir.exists():
        return out
    for path in sorted(workflows_dir.glob("*.yaml")):
        data = yaml.safe_load(path.read_text())
        wf = WorkflowDef.model_validate(data)
        if wf.name in out:
            raise ValueError(f"Duplicate YAML workflow name: {wf.name}")
        out[wf.name] = wf
    return out


def _row_to_workflow(row: dict) -> WorkflowDef:
    """Translate a `custom_workflows` row into a WorkflowDef.

    Edges in the DB are stored with their YAML alias keys (`from`/`to`)
    so the same payload round-trips through Pydantic on the way out.
    """
    return WorkflowDef.model_validate(
        {
            "name": row["name"],
            "description": row.get("description"),
            "nodes": row.get("nodes") or [],
            "edges": row.get("edges") or [],
            "source": "db",
        }
    )


async def load_workflows_async(
    workflows_dir: Path | None = None,
) -> dict[str, WorkflowDef]:
    """Async load: YAML overlaid with DB (DB wins). Refreshes cache and
    clears the compiled-graph cache so changes take effect on next request."""
    global _cache
    yaml_part = _load_yaml_workflows(workflows_dir or DEFAULT_WORKFLOWS_DIR)
    db_rows = await list_custom_workflows()
    merged = dict(yaml_part)
    for row in db_rows:
        merged[row["name"]] = _row_to_workflow(row)
    _cache = merged
    from app.graph.runner import get_workflow

    get_workflow.cache_clear()
    return merged


def load_workflows(
    workflows_dir: Path | None = None,
) -> dict[str, WorkflowDef]:
    """Sync accessor — returns cached snapshot (warmed by lifespan).
    Falls back to YAML-only if never warmed."""
    global _cache
    if _cache is not None:
        return _cache
    _cache = _load_yaml_workflows(workflows_dir or DEFAULT_WORKFLOWS_DIR)
    return _cache


def get_workflow_def(name: str) -> WorkflowDef:
    workflows = load_workflows()
    if name not in workflows:
        raise KeyError(f"Unknown workflow {name!r}. Known: {sorted(workflows)}")
    return workflows[name]
