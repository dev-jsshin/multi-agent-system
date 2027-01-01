"""GET /runs, /runs/{id} — execution log API.

Powers the 실행 이력 section. A *run* is one user-message → response
cycle inside a thread; metrics + a compact event timeline are written
during the chat stream by `app.persistence.RunRecorder`.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.auth import current_user, require_auth
from app.persistence import get_run, list_runs
from app.persistence.users import UserRow

router = APIRouter(dependencies=[Depends(require_auth)])


def _scope(me: UserRow) -> int | None:
    """관리자는 전체 실행 이력을, 나머지는 본인 것만 본다."""
    return None if me.role == "admin" else me.id


@router.get("/runs")
async def runs(
    thread_id: str | None = None,
    agent: str | None = None,
    limit: int = 100,
    me: UserRow = Depends(current_user),
) -> dict:
    items = await list_runs(
        user_id=_scope(me), thread_id=thread_id, agent=agent, limit=limit
    )
    return {"runs": items}


@router.get("/runs/{run_id}")
async def run_detail(run_id: str, me: UserRow = Depends(current_user)) -> dict:
    item = await get_run(run_id, user_id=_scope(me))
    if not item:
        raise HTTPException(status_code=404, detail=f"Unknown run {run_id!r}.")
    return item
