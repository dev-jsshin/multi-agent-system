"""Per-turn execution log ("run").

A *thread* is the long-lived conversation; a *run* is one user-message →
final-response cycle inside that thread. Each run records the agent
that handled it, totals (input/output tokens, tool calls, node visits,
duration), final status, and a compact JSON event timeline. The trace
inspector / runs page reads from here.

Kept deliberately separate from `threads` so the sidebar listing stays
cheap (it doesn't need per-turn detail).
"""
from __future__ import annotations

import json
import time
import uuid
from typing import Any

import aiosqlite

from app.persistence.threads import DB_PATH

CREATE_RUNS_SQL = """
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  agent TEXT NOT NULL,
  user_message TEXT NOT NULL,
  started_at REAL NOT NULL,
  ended_at REAL,
  duration_ms INTEGER,
  status TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  tool_calls INTEGER NOT NULL DEFAULT 0,
  node_visits INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  events TEXT NOT NULL DEFAULT '[]'
);
"""

CREATE_RUNS_INDEXES = [
    "CREATE INDEX IF NOT EXISTS runs_thread_idx ON runs(thread_id, started_at DESC);",
    "CREATE INDEX IF NOT EXISTS runs_started_idx ON runs(started_at DESC);",
]


async def init_runs() -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(CREATE_RUNS_SQL)
        for sql in CREATE_RUNS_INDEXES:
            await db.execute(sql)
        await db.commit()


def new_run_id() -> str:
    return uuid.uuid4().hex


class RunRecorder:
    """Accumulates metrics + events for a single in-flight run.

    Constructed at the start of a /chat request, updated as LangGraph
    events stream in, and `finish()`-ed on completion or abort. State
    lives in memory until persisted; a single insert + final update
    keeps the write path cheap.
    """

    def __init__(
        self,
        *,
        run_id: str,
        thread_id: str,
        agent: str,
        user_message: str,
    ) -> None:
        self.id = run_id
        self.thread_id = thread_id
        self.agent = agent
        self.user_message = user_message
        self.started_at = time.time()
        self.input_tokens = 0
        self.output_tokens = 0
        self.tool_calls = 0
        self.node_visits = 0
        self._events: list[dict[str, Any]] = []
        self._inserted = False

    async def begin(self) -> None:
        try:
            async with aiosqlite.connect(DB_PATH) as db:
                await db.execute(
                    "INSERT INTO runs "
                    "(id, thread_id, agent, user_message, started_at, status) "
                    "VALUES (?, ?, ?, ?, ?, 'running')",
                    (
                        self.id,
                        self.thread_id,
                        self.agent,
                        self.user_message,
                        self.started_at,
                    ),
                )
                await db.commit()
            self._inserted = True
        except Exception:  # noqa: BLE001 — run logging must never break the stream
            pass

    def event(self, kind: str, *, node: str | None = None, **data: Any) -> None:
        ev: dict[str, Any] = {"t": round(time.time() - self.started_at, 4), "k": kind}
        if node:
            ev["n"] = node
        if data:
            ev.update(data)
        self._events.append(ev)

    def add_node_visit(self, node: str) -> None:
        self.node_visits += 1
        self.event("node", node=node)

    def add_tool_call(self, name: str, node: str | None, args_preview: str) -> None:
        self.tool_calls += 1
        self.event("tool", node=node, name=name, args=args_preview[:200])

    def add_tool_result(self, name: str, node: str | None, result_preview: str) -> None:
        self.event(
            "tool_done",
            node=node,
            name=name,
            result=result_preview[:200],
        )

    def add_token_usage(
        self,
        node: str | None,
        input_tokens: int,
        output_tokens: int,
    ) -> None:
        self.input_tokens += input_tokens
        self.output_tokens += output_tokens
        self.event(
            "tokens",
            node=node,
            **{"in": input_tokens, "out": output_tokens},
        )

    def add_agent_step(self, node: str) -> None:
        self.event("agent_step", node=node)

    async def finish(self, *, status: str, error: str | None = None) -> None:
        if not self._inserted:
            return
        ended_at = time.time()
        duration_ms = int((ended_at - self.started_at) * 1000)
        try:
            async with aiosqlite.connect(DB_PATH) as db:
                await db.execute(
                    "UPDATE runs SET "
                    "ended_at=?, duration_ms=?, status=?, "
                    "input_tokens=?, output_tokens=?, "
                    "tool_calls=?, node_visits=?, "
                    "error=?, events=? "
                    "WHERE id=?",
                    (
                        ended_at,
                        duration_ms,
                        status,
                        self.input_tokens,
                        self.output_tokens,
                        self.tool_calls,
                        self.node_visits,
                        error,
                        json.dumps(self._events, ensure_ascii=False),
                        self.id,
                    ),
                )
                await db.commit()
        except Exception:  # noqa: BLE001
            pass


async def list_runs(
    *,
    thread_id: str | None = None,
    agent: str | None = None,
    limit: int = 100,
) -> list[dict[str, Any]]:
    """Most recent runs, optionally filtered."""
    clauses: list[str] = []
    params: list[Any] = []
    if thread_id:
        clauses.append("thread_id = ?")
        params.append(thread_id)
    if agent:
        clauses.append("agent = ?")
        params.append(agent)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, thread_id, agent, user_message, started_at, ended_at, "
            "duration_ms, status, input_tokens, output_tokens, "
            "tool_calls, node_visits, error "
            f"FROM runs {where} "
            "ORDER BY started_at DESC LIMIT ?",
            (*params, limit),
        ) as cur:
            rows = await cur.fetchall()
    return [dict(r) for r in rows]


async def get_run(run_id: str) -> dict[str, Any] | None:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, thread_id, agent, user_message, started_at, ended_at, "
            "duration_ms, status, input_tokens, output_tokens, "
            "tool_calls, node_visits, error, events "
            "FROM runs WHERE id = ?",
            (run_id,),
        ) as cur:
            row = await cur.fetchone()
    if not row:
        return None
    out = dict(row)
    try:
        out["events"] = json.loads(out.get("events") or "[]")
    except Exception:  # noqa: BLE001
        out["events"] = []
    return out
