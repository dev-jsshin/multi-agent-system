"""GET /runs, /runs/{id} — execution log API.

Powers the 실행 이력 section. A *run* is one user-message → response
cycle inside a thread; metrics + a compact event timeline are written
during the chat stream by `app.persistence.RunRecorder`.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.auth import require_auth
from app.persistence import get_run, list_runs

router = APIRouter(dependencies=[Depends(require_auth)])


@router.get("/runs")
async def runs(
    thread_id: str | None = None,
    agent: str | None = None,
    limit: int = 100,
) -> dict:
    items = await list_runs(thread_id=thread_id, agent=agent, limit=limit)
    return {"runs": items}


@router.get("/runs/{run_id}")
async def run_detail(run_id: str) -> dict:
    item = await get_run(run_id)
    if not item:
        raise HTTPException(status_code=404, detail=f"Unknown run {run_id!r}.")
    return item
