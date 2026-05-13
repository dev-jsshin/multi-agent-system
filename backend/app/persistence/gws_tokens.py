"""GWS OAuth 토큰 저장소 (at-rest 암호화 + Postgres).

(user_id, service) 키. 같은 사용자가 서비스마다 따로 동의할 수 있으므로 service
차원을 분리. refresh_token 은 첫 동의 때만 내려오는 경우가 많아 update 때
None 이면 기존 값을 유지.

access_token / refresh_token 은 application-level Fernet 암호화 (text 컬럼에
ciphertext 저장). Stage 2 평문 row 가 남아 있다면 decrypt 실패 → None 반환 →
호출자가 "미연결" 로 자연 전환.
"""
from __future__ import annotations

import json
import time

from pydantic import BaseModel

from app.auth.secret_store import decrypt_str, encrypt_str
from app.db import acquire

GWSService = str  # 'mail' | 'calendar' | 'drive' | 'booking'


class GWSTokenRow(BaseModel):
    user_id: int
    service: str
    access_token: str
    refresh_token: str | None
    token_expiry: float
    scopes: list[str]
    updated_at: float


async def init_gws_tokens() -> None:
    """Idempotent. 부팅 시 한 번."""
    async with acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_gws_tokens (
                user_id        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                service        TEXT NOT NULL,
                access_token   TEXT NOT NULL,
                refresh_token  TEXT,
                token_expiry   DOUBLE PRECISION NOT NULL,
                scopes         TEXT NOT NULL,
                updated_at     DOUBLE PRECISION NOT NULL,
                PRIMARY KEY (user_id, service)
            )
            """
        )
        await conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gws_user ON user_gws_tokens(user_id)"
        )


def _row_to_model(r) -> GWSTokenRow | None:
    enc_access = r["access_token"]
    enc_refresh = r["refresh_token"]
    access = decrypt_str(enc_access) if enc_access else None
    if access is None:
        return None
    refresh: str | None = None
    if enc_refresh:
        refresh = decrypt_str(enc_refresh)
    return GWSTokenRow(
        user_id=r["user_id"],
        service=r["service"],
        access_token=access,
        refresh_token=refresh,
        token_expiry=r["token_expiry"],
        scopes=json.loads(r["scopes"]) if r["scopes"] else [],
        updated_at=r["updated_at"],
    )


async def get_gws_token(user_id: int, service: str) -> GWSTokenRow | None:
    async with acquire() as conn:
        row = await conn.fetchrow(
            "SELECT * FROM user_gws_tokens WHERE user_id = $1 AND service = $2",
            user_id,
            service,
        )
    return _row_to_model(row) if row else None


async def list_user_services(user_id: int) -> list[GWSTokenRow]:
    """평문화 가능한 행만 반환 (decrypt 실패는 silent skip — 미연결로 간주)."""
    async with acquire() as conn:
        rows = await conn.fetch(
            "SELECT * FROM user_gws_tokens WHERE user_id = $1 ORDER BY service",
            user_id,
        )
    out: list[GWSTokenRow] = []
    for r in rows:
        m = _row_to_model(r)
        if m:
            out.append(m)
    return out


async def upsert_gws_token(
    *,
    user_id: int,
    service: str,
    access_token: str,
    refresh_token: str | None,
    token_expiry: float,
    scopes: list[str],
) -> None:
    """업서트. refresh_token 이 None 이면 기존 (암호화된) 값을 보존."""
    now = time.time()
    enc_access = encrypt_str(access_token)
    enc_refresh = encrypt_str(refresh_token) if refresh_token else None
    async with acquire() as conn:
        await conn.execute(
            """
            INSERT INTO user_gws_tokens (
                user_id, service, access_token, refresh_token,
                token_expiry, scopes, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (user_id, service) DO UPDATE SET
                access_token = EXCLUDED.access_token,
                refresh_token = COALESCE(EXCLUDED.refresh_token, user_gws_tokens.refresh_token),
                token_expiry = EXCLUDED.token_expiry,
                scopes = EXCLUDED.scopes,
                updated_at = EXCLUDED.updated_at
            """,
            user_id,
            service,
            enc_access,
            enc_refresh,
            token_expiry,
            json.dumps(scopes),
            now,
        )


async def update_access_token(
    *, user_id: int, service: str, access_token: str, token_expiry: float
) -> None:
    """Refresh 흐름에서 새 access_token 만 갱신."""
    now = time.time()
    enc_access = encrypt_str(access_token)
    async with acquire() as conn:
        await conn.execute(
            """
            UPDATE user_gws_tokens
               SET access_token = $1, token_expiry = $2, updated_at = $3
             WHERE user_id = $4 AND service = $5
            """,
            enc_access,
            token_expiry,
            now,
            user_id,
            service,
        )


async def get_refresh_token_raw(user_id: int, service: str) -> str | None:
    """revoke 호출용 평문 refresh_token. 실패 시 None — revoke 는 best-effort."""
    async with acquire() as conn:
        row = await conn.fetchrow(
            "SELECT refresh_token FROM user_gws_tokens WHERE user_id = $1 AND service = $2",
            user_id,
            service,
        )
    if not row or not row["refresh_token"]:
        return None
    return decrypt_str(row["refresh_token"])


async def delete_gws_token(user_id: int, service: str) -> bool:
    async with acquire() as conn:
        result = await conn.execute(
            "DELETE FROM user_gws_tokens WHERE user_id = $1 AND service = $2",
            user_id,
            service,
        )
    return result.split()[-1] != "0"
