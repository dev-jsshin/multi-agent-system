"""Thread metadata store.

LangGraph's `AsyncSqliteSaver` persists raw conversation state per
`(thread_id, checkpoint_id)`, but it does **not** keep a list of threads
or any UI-friendly metadata (title, last-touched timestamp, agent name).
This module owns a sibling `threads` table in the same SQLite file and
exposes simple CRUD for the sidebar.

Single writer, many readers — SQLite handles that fine. We open one
connection per call (cheap) instead of pooling, to avoid lifetime
coupling with FastAPI lifespan.
"""
from __future__ import annotations

import time
from pathlib import Path

import aiosqlite
from pydantic import BaseModel

DB_PATH = Path("var/state.db")
TITLE_MAX = 80


class ThreadInfo(BaseModel):
    id: str
    agent: str
    title: str
    first_message: str
    created_at: float
    updated_at: float
    message_count: int


def _ensure_dir() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)


async def init_threads() -> None:
    """Create the `threads` table on app startup. Idempotent.

    first_message 컬럼은 첫 사용자 메시지를 영구 보존 (사이드바 hover preview 용).
    title 은 사용자가 rename 가능하므로 first_message 와 분리. 기존 row 는
    title 값으로 backfill — 어차피 초기 title 은 첫 메시지였음.
    """
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        await conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS threads (
                id            TEXT PRIMARY KEY,
                agent         TEXT NOT NULL,
                title         TEXT NOT NULL DEFAULT '',
                created_at    REAL NOT NULL,
                updated_at    REAL NOT NULL,
                message_count INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_threads_updated
                ON threads(updated_at DESC);
            """
        )
        # Migration: add first_message column on first run after upgrade.
        # SQLite 에 IF NOT EXISTS column 이 없어서 PRAGMA 로 확인 후 ALTER.
        cur = await conn.execute("PRAGMA table_info(threads)")
        cols = {row[1] for row in await cur.fetchall()}
        if "first_message" not in cols:
            await conn.execute(
                "ALTER TABLE threads ADD COLUMN first_message TEXT NOT NULL DEFAULT ''"
            )
            await conn.execute(
                "UPDATE threads SET first_message = title WHERE first_message = ''"
            )
        await conn.commit()


def _trim_title(text: str) -> str:
    text = " ".join(text.split())  # collapse whitespace
    if len(text) <= TITLE_MAX:
        return text
    return text[:TITLE_MAX].rstrip() + "…"


async def upsert_thread(
    *, thread_id: str, agent: str, user_message: str
) -> bool:
    """Insert if new, otherwise bump updated_at + message_count.

    Returns True if a row was created (this is the first message in the
    thread), False if it already existed.
    """
    _ensure_dir()
    now = time.time()
    title = _trim_title(user_message)

    async with aiosqlite.connect(DB_PATH) as conn:
        cur = await conn.execute("SELECT id FROM threads WHERE id = ?", (thread_id,))
        existed = await cur.fetchone() is not None
        if existed:
            await conn.execute(
                """
                UPDATE threads
                SET updated_at = ?,
                    message_count = message_count + 1
                WHERE id = ?
                """,
                (now, thread_id),
            )
        else:
            await conn.execute(
                """
                INSERT INTO threads (id, agent, title, first_message,
                                     created_at, updated_at, message_count)
                VALUES (?, ?, ?, ?, ?, ?, 1)
                """,
                (thread_id, agent, title, title, now, now),
            )
        await conn.commit()
    return not existed


async def rename_thread(thread_id: str, new_title: str) -> bool:
    """Update thread title. first_message 는 건드리지 않음 (preview 보존)."""
    _ensure_dir()
    trimmed = _trim_title(new_title)
    async with aiosqlite.connect(DB_PATH) as conn:
        cur = await conn.execute(
            "UPDATE threads SET title = ? WHERE id = ?",
            (trimmed, thread_id),
        )
        await conn.commit()
        return cur.rowcount > 0


async def list_threads(*, limit: int = 50) -> list[ThreadInfo]:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            """
            SELECT id, agent, title, first_message, created_at, updated_at, message_count
            FROM threads
            ORDER BY updated_at DESC
            LIMIT ?
            """,
            (limit,),
        )
        rows = await cur.fetchall()
    return [ThreadInfo(**dict(r)) for r in rows]


async def get_thread(thread_id: str) -> ThreadInfo | None:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            """
            SELECT id, agent, title, first_message, created_at, updated_at, message_count
            FROM threads WHERE id = ?
            """,
            (thread_id,),
        )
        row = await cur.fetchone()
    return ThreadInfo(**dict(row)) if row else None


async def delete_thread(thread_id: str) -> None:
    """Remove the metadata row. Checkpointer rows are deleted separately
    by the API layer (it has the checkpointer reference)."""
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        await conn.execute("DELETE FROM threads WHERE id = ?", (thread_id,))
        await conn.commit()
