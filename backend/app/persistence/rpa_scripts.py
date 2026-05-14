"""RPA 스크립트 영속 저장 — rpa_designer 가 디자인한 자동화 step 목록 보관.

각 사용자 별로 스크립트 보유 (user_id FK + UNIQUE (owner_id, name)). 추후
Phase 2 에서 로컬 runner.exe 가 이 step JSON 을 받아 사용자 PC 에서 재실행.

steps 의 element 한 줄 예:
    {"action": "navigate", "url": "https://example.com", "ts": 1747...}
    {"action": "click_text", "target": "로그인", "nth": 0, "ts": 1747...}
    {"action": "type", "selector": "#user", "value": "alice", "is_password": false}
    {"action": "type", "selector": "#pw", "value": "<<USER_INPUT>>", "is_password": true}
"""
from __future__ import annotations

import json
import time
from typing import Any

from app.db import acquire


async def init_rpa_scripts() -> None:
    async with acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS rpa_scripts (
              id          BIGSERIAL PRIMARY KEY,
              owner_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              name        TEXT NOT NULL,
              description TEXT,
              steps       JSONB NOT NULL DEFAULT '[]'::jsonb,
              created_at  DOUBLE PRECISION NOT NULL,
              updated_at  DOUBLE PRECISION NOT NULL,
              UNIQUE (owner_id, name)
            )
            """
        )
        await conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_rpa_scripts_owner ON rpa_scripts(owner_id)"
        )


async def upsert_rpa_script(
    *,
    owner_id: int,
    name: str,
    description: str | None,
    steps: list[dict[str, Any]],
) -> dict[str, Any]:
    """같은 (owner, name) 이면 update, 아니면 insert. id + 메타 반환."""
    now = time.time()
    async with acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO rpa_scripts (owner_id, name, description, steps, created_at, updated_at)
            VALUES ($1, $2, $3, $4::jsonb, $5, $6)
            ON CONFLICT (owner_id, name) DO UPDATE SET
              description = EXCLUDED.description,
              steps       = EXCLUDED.steps,
              updated_at  = EXCLUDED.updated_at
            RETURNING id, created_at, updated_at
            """,
            owner_id,
            name,
            description,
            json.dumps(steps),
            now,
            now,
        )
    return {
        "id": row["id"],
        "owner_id": owner_id,
        "name": name,
        "description": description,
        "step_count": len(steps),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


async def list_rpa_scripts(owner_id: int) -> list[dict[str, Any]]:
    async with acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT id, name, description,
                   jsonb_array_length(steps) AS step_count,
                   created_at, updated_at
            FROM rpa_scripts
            WHERE owner_id = $1
            ORDER BY updated_at DESC
            """,
            owner_id,
        )
    return [dict(r) for r in rows]


async def get_rpa_script(script_id: int, owner_id: int) -> dict[str, Any] | None:
    """owner 검증 포함 단일 조회. 다른 사용자 스크립트면 None."""
    async with acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT id, owner_id, name, description, steps, created_at, updated_at
            FROM rpa_scripts
            WHERE id = $1 AND owner_id = $2
            """,
            script_id,
            owner_id,
        )
    if row is None:
        return None
    d = dict(row)
    raw = d.get("steps")
    if isinstance(raw, str):
        try:
            d["steps"] = json.loads(raw)
        except Exception:  # noqa: BLE001
            d["steps"] = []
    return d


async def update_rpa_script(
    *,
    script_id: int,
    owner_id: int,
    name: str | None = None,
    description: str | None = None,
    steps: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    """부분 업데이트 — None 인 필드는 건드리지 않음.

    인라인 편집 (사용자가 step 일부 수정 / 순서변경 / 삭제) 용. owner 검증
    포함, 다른 사용자 스크립트엔 영향 0. (owner_id, name) UNIQUE 제약은
    upsert 와 동일하게 적용 — 중복 이름이면 23505 raise.
    """
    sets: list[str] = []
    args: list[Any] = []
    idx = 1

    if name is not None:
        sets.append(f"name = ${idx}")
        args.append(name)
        idx += 1
    if description is not None:
        sets.append(f"description = ${idx}")
        args.append(description)
        idx += 1
    if steps is not None:
        sets.append(f"steps = ${idx}::jsonb")
        args.append(json.dumps(steps))
        idx += 1

    if not sets:
        # 변경 사항 없으면 그냥 현재 row 조회 후 반환.
        async with acquire() as conn:
            row = await conn.fetchrow(
                """
                SELECT id, name, description,
                       jsonb_array_length(steps) AS step_count,
                       created_at, updated_at
                FROM rpa_scripts WHERE id = $1 AND owner_id = $2
                """,
                script_id,
                owner_id,
            )
        return dict(row) if row else None

    sets.append(f"updated_at = ${idx}")
    args.append(time.time())
    idx += 1
    args.extend([script_id, owner_id])

    sql = (
        f"UPDATE rpa_scripts SET {', '.join(sets)} "
        f"WHERE id = ${idx} AND owner_id = ${idx + 1} "
        "RETURNING id, name, description, "
        "jsonb_array_length(steps) AS step_count, created_at, updated_at"
    )
    async with acquire() as conn:
        row = await conn.fetchrow(sql, *args)
    return dict(row) if row else None


async def delete_rpa_script(script_id: int, owner_id: int) -> bool:
    async with acquire() as conn:
        result = await conn.execute(
            "DELETE FROM rpa_scripts WHERE id = $1 AND owner_id = $2",
            script_id,
            owner_id,
        )
    return result.split()[-1] != "0"
