"""Per-turn execution log ("run").

A *thread* is the long-lived conversation; a *run* is one user-message →
final-response cycle inside that thread. 각 run 은 처리한 agent, 토큰/도구/
노드 누적치, 최종 status, 그리고 컴팩트한 JSON 이벤트 타임라인을 기록.
트레이스 인스펙터 / runs 페이지가 여기서 읽는다.

`threads` 와 분리해 사이드바 listing 이 가볍게 유지되도록.
"""
from __future__ import annotations

import json
import time
import uuid
from typing import Any

from app.db import acquire


async def init_runs() -> None:
    async with acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS runs (
              id            TEXT PRIMARY KEY,
              thread_id     TEXT NOT NULL,
              agent         TEXT NOT NULL,
              user_message  TEXT NOT NULL,
              started_at    DOUBLE PRECISION NOT NULL,
              ended_at      DOUBLE PRECISION,
              duration_ms   BIGINT,
              status        TEXT NOT NULL,
              input_tokens  BIGINT NOT NULL DEFAULT 0,
              output_tokens BIGINT NOT NULL DEFAULT 0,
              tool_calls    BIGINT NOT NULL DEFAULT 0,
              node_visits   BIGINT NOT NULL DEFAULT 0,
              error         TEXT,
              events        JSONB NOT NULL DEFAULT '[]'::jsonb
            )
            """
        )
        await conn.execute(
            "CREATE INDEX IF NOT EXISTS runs_thread_idx ON runs(thread_id, started_at DESC)"
        )
        await conn.execute(
            "CREATE INDEX IF NOT EXISTS runs_started_idx ON runs(started_at DESC)"
        )
        await conn.execute(
            """
            ALTER TABLE runs ADD COLUMN IF NOT EXISTS
                user_id BIGINT REFERENCES users(id) ON DELETE SET NULL
            """
        )
        await conn.execute(
            "CREATE INDEX IF NOT EXISTS runs_user_idx ON runs(user_id, started_at DESC)"
        )


def new_run_id() -> str:
    return uuid.uuid4().hex


class RunRecorder:
    """Accumulates metrics + events for a single in-flight run.

    `/chat` 요청 시작 시 생성, LangGraph 이벤트가 들어올 때마다 누적, 완료/취소
    시 `finish()`. 상태는 메모리에 있다가 finish 에서 한 번에 update.
    한 번 INSERT + 한 번 UPDATE 로 write 경로 최소화.
    """

    def __init__(
        self,
        *,
        run_id: str,
        thread_id: str,
        user_id: int,
        agent: str,
        user_message: str,
    ) -> None:
        self.id = run_id
        self.user_id = user_id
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
            async with acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO runs (id, thread_id, user_id, agent, user_message,
                                      started_at, status)
                    VALUES ($1, $2, $3, $4, $5, $6, 'running')
                    """,
                    self.id,
                    self.thread_id,
                    self.user_id,
                    self.agent,
                    self.user_message,
                    self.started_at,
                )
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
            async with acquire() as conn:
                await conn.execute(
                    """
                    UPDATE runs SET
                      ended_at = $1, duration_ms = $2, status = $3,
                      input_tokens = $4, output_tokens = $5,
                      tool_calls = $6, node_visits = $7,
                      error = $8, events = $9::jsonb
                    WHERE id = $10
                    """,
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
                )
        except Exception:  # noqa: BLE001
            pass


async def list_runs(
    *,
    user_id: int | None,
    thread_id: str | None = None,
    agent: str | None = None,
    limit: int = 100,
) -> list[dict[str, Any]]:
    """Most recent runs, optionally filtered. `user_id=None` means all users."""
    clauses: list[str] = []
    params: list[Any] = []
    if user_id is not None:
        clauses.append(f"user_id = ${len(params) + 1}")
        params.append(user_id)
    if thread_id:
        clauses.append(f"thread_id = ${len(params) + 1}")
        params.append(thread_id)
    if agent:
        clauses.append(f"agent = ${len(params) + 1}")
        params.append(agent)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)
    sql = (
        "SELECT id, thread_id, agent, user_message, started_at, ended_at, "
        "duration_ms, status, input_tokens, output_tokens, "
        "tool_calls, node_visits, error "
        f"FROM runs {where} ORDER BY started_at DESC LIMIT ${len(params)}"
    )
    async with acquire() as conn:
        rows = await conn.fetch(sql, *params)
    return [dict(r) for r in rows]


async def get_run(run_id: str, *, user_id: int | None) -> dict[str, Any] | None:
    """`user_id=None` means any user's run."""
    async with acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT id, thread_id, agent, user_message, started_at, ended_at,
                   duration_ms, status, input_tokens, output_tokens,
                   tool_calls, node_visits, error, events
            FROM runs WHERE id = $1 AND ($2::bigint IS NULL OR user_id = $2)
            """,
            run_id,
            user_id,
        )
    if not row:
        return None
    out = dict(row)
    # JSONB → Python list/dict 가 asyncpg 에서 자동 변환. str 인 경우 fallback.
    events = out.get("events")
    if isinstance(events, str):
        try:
            out["events"] = json.loads(events)
        except Exception:  # noqa: BLE001
            out["events"] = []
    elif events is None:
        out["events"] = []
    return out
