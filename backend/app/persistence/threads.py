"""Thread metadata store.

LangGraph 의 `AsyncPostgresSaver` 는 `(thread_id, checkpoint_id)` 단위로 raw
conversation state 를 보관하지만 UI 친화적 메타데이터 (제목, 마지막 활동
시각, 활성 agent 이름) 는 없다. 이 모듈이 `threads` 테이블을 별도로 owns
하고 사이드바용 CRUD 를 제공.

`first_message` 는 첫 사용자 메시지를 영구 보존 (사이드바 hover preview).
title 은 사용자가 rename 가능하므로 first_message 와 분리.
"""
from __future__ import annotations

import time

from pydantic import BaseModel

from app.db import acquire

TITLE_MAX = 80


class ThreadInfo(BaseModel):
    id: str
    agent: str
    title: str
    first_message: str
    created_at: float
    updated_at: float
    message_count: int


async def init_threads() -> None:
    """Create the `threads` table on app startup. Idempotent."""
    async with acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS threads (
                id            TEXT PRIMARY KEY,
                agent         TEXT NOT NULL,
                title         TEXT NOT NULL DEFAULT '',
                first_message TEXT NOT NULL DEFAULT '',
                created_at    DOUBLE PRECISION NOT NULL,
                updated_at    DOUBLE PRECISION NOT NULL,
                message_count INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        # 사용자가 삭제돼도 행은 남긴다. 행이 사라지면 같은 thread_id 를 다른
        # 사용자가 선점해 체크포인터에 남은 대화를 이어받을 수 있다.
        await conn.execute(
            """
            ALTER TABLE threads ADD COLUMN IF NOT EXISTS
                user_id BIGINT REFERENCES users(id) ON DELETE SET NULL
            """
        )
        await conn.execute("DROP INDEX IF EXISTS idx_threads_updated")
        await conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_threads_user_updated "
            "ON threads(user_id, updated_at DESC)"
        )


def _trim_title(text: str) -> str:
    text = " ".join(text.split())  # collapse whitespace
    if len(text) <= TITLE_MAX:
        return text
    return text[:TITLE_MAX].rstrip() + "…"


async def upsert_thread(
    *, thread_id: str, user_id: int, agent: str, user_message: str
) -> bool:
    """Insert if new, otherwise bump updated_at + message_count.

    Returns False if the thread belongs to someone else; nothing is written then.
    """
    now = time.time()
    title = _trim_title(user_message)

    async with acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO threads (id, user_id, agent, title, first_message,
                                 created_at, updated_at, message_count)
            VALUES ($1, $2, $3, $4, $5, $6, $7, 1)
            ON CONFLICT (id) DO UPDATE
                SET updated_at = EXCLUDED.updated_at,
                    message_count = threads.message_count + 1
                WHERE threads.user_id = EXCLUDED.user_id
            RETURNING id
            """,
            thread_id,
            user_id,
            agent,
            title,
            title,
            now,
            now,
        )
    return row is not None


async def rename_thread(thread_id: str, new_title: str, *, user_id: int) -> bool:
    """Update thread title. first_message 는 건드리지 않음 (preview 보존)."""
    trimmed = _trim_title(new_title)
    async with acquire() as conn:
        result = await conn.execute(
            "UPDATE threads SET title = $1 WHERE id = $2 AND user_id = $3",
            trimmed,
            thread_id,
            user_id,
        )
    return result.split()[-1] != "0"


async def list_threads(*, user_id: int, limit: int = 50) -> list[ThreadInfo]:
    async with acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT id, agent, title, first_message, created_at, updated_at, message_count
            FROM threads
            WHERE user_id = $1
            ORDER BY updated_at DESC
            LIMIT $2
            """,
            user_id,
            limit,
        )
    return [ThreadInfo(**dict(r)) for r in rows]


async def get_thread(thread_id: str, *, user_id: int) -> ThreadInfo | None:
    async with acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT id, agent, title, first_message, created_at, updated_at, message_count
            FROM threads WHERE id = $1 AND user_id = $2
            """,
            thread_id,
            user_id,
        )
    return ThreadInfo(**dict(row)) if row else None


async def delete_thread(thread_id: str, *, user_id: int) -> None:
    """Remove the metadata row. Checkpointer rows 은 API layer 가 별도로 처리."""
    async with acquire() as conn:
        await conn.execute(
            "DELETE FROM threads WHERE id = $1 AND user_id = $2", thread_id, user_id
        )
