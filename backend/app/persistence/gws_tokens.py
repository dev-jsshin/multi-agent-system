"""GWS OAuth 토큰 저장소.

(user_id, service) 키로 access/refresh 토큰을 저장한다. 같은 사용자가
서비스마다 따로 동의 (mail / calendar / drive / booking) 할 수 있으므로
service 차원을 분리. refresh_token 은 첫 동의 때만 내려오는 경우가 많아
update 때 None 이면 기존 값을 유지한다 (`upsert_gws_token` 참고).
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import aiosqlite
from pydantic import BaseModel

DB_PATH = Path("var/state.db")

# 화면/엔드포인트에서 다루는 서비스 키 — 우리 MCP 폴더 이름과 같아 (gws_*) 매핑이 쉬움.
GWSService = str  # 'mail' | 'calendar' | 'drive' | 'booking'


class GWSTokenRow(BaseModel):
    user_id: int
    service: str
    access_token: str
    refresh_token: str | None
    token_expiry: float
    scopes: list[str]
    token_uri: str
    client_id: str
    client_secret: str
    updated_at: float


def _ensure_dir() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)


async def init_gws_tokens() -> None:
    """Idempotent. 부팅 시 한 번."""
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        await conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS user_gws_tokens (
                user_id        INTEGER NOT NULL,
                service        TEXT NOT NULL,
                access_token   TEXT NOT NULL,
                refresh_token  TEXT,
                token_expiry   REAL NOT NULL,
                scopes         TEXT NOT NULL,
                token_uri      TEXT NOT NULL,
                client_id      TEXT NOT NULL,
                client_secret  TEXT NOT NULL,
                updated_at     REAL NOT NULL,
                PRIMARY KEY (user_id, service),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_gws_user ON user_gws_tokens(user_id);
            """
        )
        await conn.commit()


def _row(r: aiosqlite.Row) -> GWSTokenRow:
    return GWSTokenRow(
        user_id=r["user_id"],
        service=r["service"],
        access_token=r["access_token"],
        refresh_token=r["refresh_token"],
        token_expiry=r["token_expiry"],
        scopes=json.loads(r["scopes"]) if r["scopes"] else [],
        token_uri=r["token_uri"],
        client_id=r["client_id"],
        client_secret=r["client_secret"],
        updated_at=r["updated_at"],
    )


async def get_gws_token(user_id: int, service: str) -> GWSTokenRow | None:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            "SELECT * FROM user_gws_tokens WHERE user_id = ? AND service = ?",
            (user_id, service),
        )
        row = await cur.fetchone()
    return _row(row) if row else None


async def list_user_services(user_id: int) -> list[GWSTokenRow]:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            "SELECT * FROM user_gws_tokens WHERE user_id = ? ORDER BY service",
            (user_id,),
        )
        rows = await cur.fetchall()
    return [_row(r) for r in rows]


async def upsert_gws_token(
    *,
    user_id: int,
    service: str,
    access_token: str,
    refresh_token: str | None,
    token_expiry: float,
    scopes: list[str],
    token_uri: str,
    client_id: str,
    client_secret: str,
) -> None:
    """업서트. refresh_token 이 None 이면 기존 값을 보존 — Google 은 두번째
    이후 동의에서 refresh_token 을 안 내려주는 경우가 흔하다."""
    _ensure_dir()
    now = time.time()
    async with aiosqlite.connect(DB_PATH) as conn:
        existing = await conn.execute(
            "SELECT refresh_token FROM user_gws_tokens WHERE user_id = ? AND service = ?",
            (user_id, service),
        )
        existing_row = await existing.fetchone()
        rt = refresh_token or (existing_row[0] if existing_row else None)

        await conn.execute(
            """
            INSERT INTO user_gws_tokens (
                user_id, service, access_token, refresh_token,
                token_expiry, scopes, token_uri, client_id, client_secret, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, service) DO UPDATE SET
                access_token = excluded.access_token,
                refresh_token = COALESCE(excluded.refresh_token, refresh_token),
                token_expiry = excluded.token_expiry,
                scopes = excluded.scopes,
                token_uri = excluded.token_uri,
                client_id = excluded.client_id,
                client_secret = excluded.client_secret,
                updated_at = excluded.updated_at
            """,
            (
                user_id,
                service,
                access_token,
                rt,
                token_expiry,
                json.dumps(scopes),
                token_uri,
                client_id,
                client_secret,
                now,
            ),
        )
        await conn.commit()


async def update_access_token(
    *, user_id: int, service: str, access_token: str, token_expiry: float
) -> None:
    """Refresh 흐름에서 새 access_token 만 갱신."""
    _ensure_dir()
    now = time.time()
    async with aiosqlite.connect(DB_PATH) as conn:
        await conn.execute(
            """
            UPDATE user_gws_tokens
               SET access_token = ?, token_expiry = ?, updated_at = ?
             WHERE user_id = ? AND service = ?
            """,
            (access_token, token_expiry, now, user_id, service),
        )
        await conn.commit()


async def delete_gws_token(user_id: int, service: str) -> bool:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        cur = await conn.execute(
            "DELETE FROM user_gws_tokens WHERE user_id = ? AND service = ?",
            (user_id, service),
        )
        await conn.commit()
        return cur.rowcount > 0
