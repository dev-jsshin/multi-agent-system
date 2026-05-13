"""Users table — login identities + role.

`role` 는 단일 문자열 (`admin` | `user`). 더 세분화된 권한이 필요해지면 별도
roles/permissions 테이블로 확장. 비밀번호는 bcrypt 해시이고, 해싱/검증 헬퍼는
`app.auth.security` — 이 모듈은 순수 storage.

email 은 CITEXT (대소문자 무시 비교 + UNIQUE) 로 저장 — Postgres 의 표준 패턴.
"""
from __future__ import annotations

import time
from typing import Literal

from pydantic import BaseModel

from app.db import acquire

UserRole = Literal["admin", "user"]


class UserRow(BaseModel):
    id: int
    email: str
    password_hash: str
    role: UserRole
    created_at: float
    updated_at: float


async def init_users() -> None:
    """Idempotent — 부팅 시 한 번."""
    async with acquire() as conn:
        await conn.execute("CREATE EXTENSION IF NOT EXISTS citext")
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id            BIGSERIAL PRIMARY KEY,
                email         CITEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role          TEXT NOT NULL DEFAULT 'user',
                created_at    DOUBLE PRECISION NOT NULL,
                updated_at    DOUBLE PRECISION NOT NULL
            )
            """
        )
        await conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)"
        )


def _row(r) -> UserRow:
    return UserRow(
        id=r["id"],
        email=r["email"],
        password_hash=r["password_hash"],
        role=r["role"],
        created_at=r["created_at"],
        updated_at=r["updated_at"],
    )


async def get_user_by_email(email: str) -> UserRow | None:
    async with acquire() as conn:
        row = await conn.fetchrow(
            "SELECT * FROM users WHERE email = $1", email
        )
    return _row(row) if row else None


async def get_user_by_id(user_id: int) -> UserRow | None:
    async with acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM users WHERE id = $1", user_id)
    return _row(row) if row else None


async def list_users(*, limit: int = 200) -> list[UserRow]:
    async with acquire() as conn:
        rows = await conn.fetch(
            "SELECT * FROM users ORDER BY created_at ASC LIMIT $1", limit
        )
    return [_row(r) for r in rows]


async def create_user(
    *, email: str, password_hash: str, role: UserRole = "user"
) -> UserRow:
    now = time.time()
    async with acquire() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO users (email, password_hash, role, created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
            """,
            email.strip(),
            password_hash,
            role,
            now,
            now,
        )
    return _row(row)


async def update_user(
    user_id: int,
    *,
    password_hash: str | None = None,
    role: UserRole | None = None,
) -> UserRow | None:
    """전달된 필드만 업데이트. updated_at 자동 갱신."""
    sets: list[str] = []
    values: list[object] = []
    if password_hash is not None:
        sets.append(f"password_hash = ${len(values) + 1}")
        values.append(password_hash)
    if role is not None:
        sets.append(f"role = ${len(values) + 1}")
        values.append(role)
    if not sets:
        return await get_user_by_id(user_id)
    sets.append(f"updated_at = ${len(values) + 1}")
    values.append(time.time())
    values.append(user_id)
    async with acquire() as conn:
        row = await conn.fetchrow(
            f"UPDATE users SET {', '.join(sets)} WHERE id = ${len(values)} RETURNING *",
            *values,
        )
    return _row(row) if row else None


async def delete_user(user_id: int) -> bool:
    async with acquire() as conn:
        result = await conn.execute("DELETE FROM users WHERE id = $1", user_id)
    # asyncpg execute returns 'DELETE <n>' string
    return result.split()[-1] != "0"


async def count_users() -> int:
    async with acquire() as conn:
        return await conn.fetchval("SELECT COUNT(*) FROM users")
