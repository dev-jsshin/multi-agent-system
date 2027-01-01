"""Thread history API.

Lists past conversations (`GET /threads`), reloads a single thread's
messages (`GET /threads/{id}`), and removes one (`DELETE /threads/{id}`).
The list comes from our `threads` metadata table; message reload uses
the LangGraph checkpointer (whatever is currently installed —
`AsyncPostgresSaver` since Phase 4 Stage 4).
"""
from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from pydantic import BaseModel, Field

_AUTH_MARKER = "__AUTH_REQUIRED__"

from app.agent_core import get_runner
from app.auth import current_user, require_auth
from app.persistence import (
    ThreadInfo,
    delete_thread,
    get_thread,
    list_threads,
    rename_thread,
)
from app.persistence.users import UserRow

router = APIRouter(dependencies=[Depends(require_auth)])


@router.get("/threads")
async def list_endpoint(
    limit: int = 50, me: UserRow = Depends(current_user)
) -> dict[str, list[dict[str, Any]]]:
    rows = await list_threads(user_id=me.id, limit=limit)
    return {"threads": [_serialize_info(r) for r in rows]}


@router.get("/threads/{thread_id}")
async def detail_endpoint(
    thread_id: str, me: UserRow = Depends(current_user)
) -> dict[str, Any]:
    info = await get_thread(thread_id, user_id=me.id)
    if not info:
        raise HTTPException(status_code=404, detail=f"Unknown thread {thread_id!r}.")

    runner = get_runner(info.agent)
    state = await runner.aget_state({"configurable": {"thread_id": thread_id}})
    raw_messages: list[BaseMessage] = list(state.values.get("messages", []))

    return {
        **_serialize_info(info),
        "messages": [
            m for m in (_serialize_message(msg) for msg in raw_messages) if m
        ],
    }


class RenameRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)


@router.patch("/threads/{thread_id}")
async def rename_endpoint(
    thread_id: str, body: RenameRequest, me: UserRow = Depends(current_user)
) -> dict[str, str]:
    """제목 변경. first_message (preview) 는 건드리지 않음."""
    ok = await rename_thread(thread_id, body.title, user_id=me.id)
    if not ok:
        raise HTTPException(status_code=404, detail=f"Unknown thread {thread_id!r}.")
    return {"status": "renamed", "id": thread_id, "title": body.title.strip()}


@router.delete("/threads/{thread_id}")
async def delete_endpoint(
    thread_id: str, me: UserRow = Depends(current_user)
) -> dict[str, str]:
    info = await get_thread(thread_id, user_id=me.id)
    if not info:
        raise HTTPException(status_code=404, detail=f"Unknown thread {thread_id!r}.")
    # Drop checkpointer rows too, otherwise the thread "comes back" if
    # the user starts a new chat with the same thread_id.
    runner = get_runner(info.agent)
    cp = getattr(runner, "checkpointer", None)
    if cp is not None and hasattr(cp, "adelete_thread"):
        try:
            await cp.adelete_thread(thread_id)
        except Exception:  # noqa: BLE001
            pass
    await delete_thread(thread_id, user_id=me.id)
    return {"status": "deleted", "id": thread_id}


def _serialize_info(info: ThreadInfo) -> dict[str, Any]:
    return {
        "id": info.id,
        "agent": info.agent,
        "title": info.title,
        "first_message": info.first_message,
        "created_at": info.created_at,
        "updated_at": info.updated_at,
        "message_count": info.message_count,
    }


def _serialize_message(m: BaseMessage) -> dict[str, Any] | None:
    """Convert a LangChain message into the shape the frontend's
    ChatMessage expects. Tool messages and system notes are dropped —
    the UI only renders user / assistant turns.
    """
    if isinstance(m, HumanMessage):
        return {
            "role": "user",
            "content": _extract_text(m.content),
            "agent": None,
        }
    if isinstance(m, AIMessage):
        text = _extract_text(m.content)
        if not text:
            return None  # tool-call-only AI turn — skip in replay
        if text.startswith(_AUTH_MARKER):
            # 사전 체크 차단 메시지 — 별도 카드로 렌더되도록 content 는 비우고
            # auth_required 필드로 페이로드 전달. live SSE 경로와 동일 셰이프.
            try:
                payload = json.loads(text[len(_AUTH_MARKER) :])
            except Exception:  # noqa: BLE001
                payload = {"message": "인증이 필요합니다.", "redirect": "/auth-center"}
            return {
                "role": "assistant",
                "content": "",
                "agent": getattr(m, "name", None),
                "auth_required": payload,
            }
        return {
            "role": "assistant",
            "content": text,
            "agent": getattr(m, "name", None),
        }
    return None


def _extract_text(content: object) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for block in content:
            if isinstance(block, dict) and block.get("type") == "text":
                parts.append(block.get("text", ""))
            elif isinstance(block, str):
                parts.append(block)
        return "".join(parts)
    return ""
