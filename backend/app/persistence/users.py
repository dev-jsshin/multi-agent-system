"""Users table — login identities + role.

`role` is a single string for now (`admin` | `user`). 추가 권한 모델이 필요해지면
별도 roles/permissions 테이블로 확장하면 됨 — 지금은 두 단계로 충분.

비밀번호는 bcrypt 로 해시. 검증·해시 헬퍼는 `app.auth.security` 가 가지고,
이 모듈은 순수 storage 만 다룬다.
"""
from __future__ import annotations

import time
from pathlib import Path
from typing import Literal

import aiosqlite
from pydantic import BaseModel

DB_PATH = Path("var/state.db")

UserRole = Literal["admin", "user"]


class UserRow(BaseModel):
    id: int
    email: str
    password_hash: str
    role: UserRole
    created_at: float
    updated_at: float


def _ensure_dir() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)


async def init_users() -> None:
    """Idempotent — 부팅 시 한 번 호출."""
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        await conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                role          TEXT NOT NULL DEFAULT 'user',
                created_at    REAL NOT NULL,
                updated_at    REAL NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_users_email ON users(email COLLATE NOCASE);
            """
        )
        await conn.commit()


async def get_user_by_email(email: str) -> UserRow | None:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            "SELECT * FROM users WHERE email = ? COLLATE NOCASE", (email,)
        )
        row = await cur.fetchone()
    return UserRow(**dict(row)) if row else None


async def get_user_by_id(user_id: int) -> UserRow | None:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute("SELECT * FROM users WHERE id = ?", (user_id,))
        row = await cur.fetchone()
    return UserRow(**dict(row)) if row else None


async def list_users(*, limit: int = 200) -> list[UserRow]:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            "SELECT * FROM users ORDER BY created_at ASC LIMIT ?", (limit,)
        )
        rows = await cur.fetchall()
    return [UserRow(**dict(r)) for r in rows]


async def create_user(
    *, email: str, password_hash: str, role: UserRole = "user"
) -> UserRow:
    _ensure_dir()
    now = time.time()
    async with aiosqlite.connect(DB_PATH) as conn:
        cur = await conn.execute(
            """
            INSERT INTO users (email, password_hash, role, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (email.strip().lower(), password_hash, role, now, now),
        )
        await conn.commit()
        user_id = cur.lastrowid
    result = await get_user_by_id(user_id)  # type: ignore[arg-type]
    assert result is not None
    return result


async def update_user(
    user_id: int,
    *,
    password_hash: str | None = None,
    role: UserRole | None = None,
) -> UserRow | None:
    """전달된 필드만 업데이트. updated_at 자동 갱신."""
    _ensure_dir()
    fields: list[str] = []
    values: list[object] = []
    if password_hash is not None:
        fields.append("password_hash = ?")
        values.append(password_hash)
    if role is not None:
        fields.append("role = ?")
        values.append(role)
    if not fields:
        return await get_user_by_id(user_id)
    fields.append("updated_at = ?")
    values.append(time.time())
    values.append(user_id)
    async with aiosqlite.connect(DB_PATH) as conn:
        cur = await conn.execute(
            f"UPDATE users SET {', '.join(fields)} WHERE id = ?", values
        )
        await conn.commit()
        if cur.rowcount == 0:
            return None
    return await get_user_by_id(user_id)


async def delete_user(user_id: int) -> bool:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        cur = await conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        await conn.commit()
        return cur.rowcount > 0


async def count_users() -> int:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        cur = await conn.execute("SELECT COUNT(*) FROM users")
        row = await cur.fetchone()
    return int(row[0]) if row else 0
