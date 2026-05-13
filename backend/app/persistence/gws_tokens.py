"""GWS OAuth 토큰 저장소 (at-rest 암호화 포함).

(user_id, service) 키. 같은 사용자가 서비스마다 따로 동의 (mail / calendar /
drive / booking) 할 수 있으므로 service 차원을 분리. refresh_token 은 첫 동의
때만 내려오는 경우가 많아 update 때 None 이면 기존 값을 유지한다.

Stage 3 변경:
    - access_token / refresh_token 은 Fernet 으로 application-level 암호화.
      DB 파일이 유출돼도 키 없이 사용 불가.
    - client_id / client_secret / token_uri 컬럼 제거 — 사용자별로 같은 값을
      매번 복제할 이유 없음. backend config (`app.auth.gws._client_info`) 에서
      한 번만 읽어 사용.
    - 기존 (Stage 2) 평문 row 는 decrypt 실패 → 그 사용자는 "재인증 필요"
      상태로 자연 전환 (`get_gws_token` 이 None 반환).
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import aiosqlite
from pydantic import BaseModel

from app.auth.secret_store import decrypt_str, encrypt_str

DB_PATH = Path("var/state.db")

GWSService = str  # 'mail' | 'calendar' | 'drive' | 'booking'


class GWSTokenRow(BaseModel):
    user_id: int
    service: str
    access_token: str
    refresh_token: str | None
    token_expiry: float
    scopes: list[str]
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
                updated_at     REAL NOT NULL,
                PRIMARY KEY (user_id, service),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_gws_user ON user_gws_tokens(user_id);
            """
        )
        # Stage 3 마이그레이션 — Stage 2 의 client_id/client_secret/token_uri 컬럼이
        # 있으면 그대로 둬도 INSERT 시 사용 안 되므로 정적 schema 와 호환된다.
        # SQLite 는 DROP COLUMN 이 3.35+ 라 강제 제거는 안 함. 사용자 데이터 보존.
        await conn.commit()


def _row_to_model(r: aiosqlite.Row) -> GWSTokenRow | None:
    """평문화 후 모델 변환. decrypt 실패 (Stage 2 평문 / 키 mismatch) 면 None
    — 호출자는 "이 사용자는 미연결" 로 해석하고 재인증을 유도."""
    enc_access = r["access_token"]
    enc_refresh = r["refresh_token"]
    access = decrypt_str(enc_access) if enc_access else None
    if access is None:
        return None
    refresh: str | None = None
    if enc_refresh:
        refresh = decrypt_str(enc_refresh)
        # refresh decrypt 실패라도 access 가 살아있으면 일단 통과 (잠시는 동작,
        # 만료 시 자연스럽게 재인증 유도됨). access decrypt 실패와 구분.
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
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            "SELECT * FROM user_gws_tokens WHERE user_id = ? AND service = ?",
            (user_id, service),
        )
        row = await cur.fetchone()
    return _row_to_model(row) if row else None


async def list_user_services(user_id: int) -> list[GWSTokenRow]:
    """평문화 가능한 행만 반환. decrypt 실패 row 는 미연결로 간주 (조용히 skip)."""
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            "SELECT * FROM user_gws_tokens WHERE user_id = ? ORDER BY service",
            (user_id,),
        )
        rows = await cur.fetchall()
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
    """업서트. refresh_token 이 None 이면 기존 (암호화된) 값을 보존 — Google 은
    두번째 이후 동의에서 refresh_token 을 안 내려주는 경우가 흔하다."""
    _ensure_dir()
    now = time.time()
    enc_access = encrypt_str(access_token)
    enc_refresh = encrypt_str(refresh_token) if refresh_token else None
    async with aiosqlite.connect(DB_PATH) as conn:
        existing = await conn.execute(
            "SELECT refresh_token FROM user_gws_tokens WHERE user_id = ? AND service = ?",
            (user_id, service),
        )
        existing_row = await existing.fetchone()
        # 기존 ciphertext 그대로 보존.
        rt_to_store = enc_refresh or (existing_row[0] if existing_row else None)

        await conn.execute(
            """
            INSERT INTO user_gws_tokens (
                user_id, service, access_token, refresh_token,
                token_expiry, scopes, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, service) DO UPDATE SET
                access_token = excluded.access_token,
                refresh_token = COALESCE(excluded.refresh_token, refresh_token),
                token_expiry = excluded.token_expiry,
                scopes = excluded.scopes,
                updated_at = excluded.updated_at
            """,
            (
                user_id,
                service,
                enc_access,
                rt_to_store,
                token_expiry,
                json.dumps(scopes),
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
    enc_access = encrypt_str(access_token)
    async with aiosqlite.connect(DB_PATH) as conn:
        await conn.execute(
            """
            UPDATE user_gws_tokens
               SET access_token = ?, token_expiry = ?, updated_at = ?
             WHERE user_id = ? AND service = ?
            """,
            (enc_access, token_expiry, now, user_id, service),
        )
        await conn.commit()


async def get_refresh_token_raw(user_id: int, service: str) -> str | None:
    """revoke 호출에 필요한 평문 refresh_token. revoke 후 즉시 삭제 흐름.
    실패 시 None — revoke 는 best-effort 이므로 호출자가 무시해도 됨."""
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        conn.row_factory = aiosqlite.Row
        cur = await conn.execute(
            "SELECT refresh_token FROM user_gws_tokens WHERE user_id = ? AND service = ?",
            (user_id, service),
        )
        row = await cur.fetchone()
    if not row or not row["refresh_token"]:
        return None
    return decrypt_str(row["refresh_token"])


async def delete_gws_token(user_id: int, service: str) -> bool:
    _ensure_dir()
    async with aiosqlite.connect(DB_PATH) as conn:
        cur = await conn.execute(
            "DELETE FROM user_gws_tokens WHERE user_id = ? AND service = ?",
            (user_id, service),
        )
        await conn.commit()
        return cur.rowcount > 0
