"""Password hashing + JWT session token.

설계:
- 비밀번호: bcrypt (cost factor 12, 기본). slow-by-design — 1 응답에 ~100ms 정도.
- 세션: 서명된 JWT 를 httpOnly cookie 로 저장. 서버 측 세션 테이블 안 둠 —
  단순함 우선. 토큰 만료 시간 7일. 리프레시 메커니즘은 Stage 2 에서 추가 가능.
- JWT 비밀: 환경변수 JWT_SECRET. 미설정이면 일회용 (= 서버 재시작 시 모든
  세션 무효) 자동 생성 + 경고 로그. 운영 시엔 반드시 설정해야 함.
"""
from __future__ import annotations

import os
import secrets
import sys
import time
from typing import Literal

import bcrypt
import jwt

ALGO = "HS256"
TOKEN_TTL_SECONDS = 7 * 24 * 3600  # 7일

# 환경변수에서 비밀 키 한 번 읽어서 모듈 레벨에 캐시.
# JWT_SECRET 미설정 → 임시 키 생성 + 경고. 재시작 시 모든 세션 invalid 됨.
_secret = os.environ.get("JWT_SECRET", "").strip()
if not _secret:
    _secret = secrets.token_urlsafe(48)
    print(
        "[auth] WARNING: JWT_SECRET 미설정 — 일회용 키 생성. 서버 재시작 시 "
        "모든 사용자 재로그인 필요. 운영 환경에선 .env 에 JWT_SECRET 설정.",
        file=sys.stderr,
        flush=True,
    )


# ─────────── password ───────────


def hash_password(plain: str) -> str:
    """bcrypt 해시. utf-8 인코딩 + base64 결과."""
    if not plain:
        raise ValueError("비밀번호는 비어있을 수 없습니다.")
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(plain.encode("utf-8"), salt).decode("ascii")


def verify_password(plain: str, hashed: str) -> bool:
    """constant-time 비교."""
    if not plain or not hashed:
        return False
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("ascii"))
    except Exception:  # noqa: BLE001 — invalid hash format 등
        return False


# ─────────── JWT ───────────


def issue_token(*, user_id: int, role: Literal["admin", "user"]) -> str:
    """로그인 성공 시 발급. cookie 값으로 사용."""
    now = int(time.time())
    payload = {
        "sub": str(user_id),
        "role": role,
        "iat": now,
        "exp": now + TOKEN_TTL_SECONDS,
    }
    return jwt.encode(payload, _secret, algorithm=ALGO)


class InvalidToken(Exception):
    pass


def verify_token(token: str) -> dict:
    """서명 + 만료 검증. dict {sub, role, iat, exp} 반환. 실패 시 InvalidToken."""
    try:
        return jwt.decode(token, _secret, algorithms=[ALGO])
    except jwt.ExpiredSignatureError as e:
        raise InvalidToken("token expired") from e
    except jwt.InvalidTokenError as e:
        raise InvalidToken(f"invalid token: {e}") from e
