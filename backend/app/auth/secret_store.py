"""저장 시점 암호화 — Fernet 으로 OAuth 토큰을 보호.

Threat model:
    SQLite 파일이 유출되었을 때 (백업 분실, 로그 leak, 호스트 침해) access_token /
    refresh_token 이 즉시 사용되는 것을 막는다. 메모리 안에서는 평문이지만,
    at-rest 단계에서는 application-level Fernet 으로 봉인.

Key:
    1) GWS_TOKEN_KEY (urlsafe base64, 32 bytes) — 명시 설정. 운영 권장.
    2) 미설정 시 JWT_SECRET 에서 HKDF-SHA256 으로 파생 (`info=b"gws-token-v1"`).
       JWT_SECRET 도 미설정이면 보안 보장 불가 → 경고 + 부팅마다 임시 키.

Migration:
    이전 버전 (Stage 2) 의 평문 토큰은 decrypt 가 실패 → 호출자에게 "재인증 필요"
    로 해석 가능한 신호 (None) 를 돌려 준다. 사용자는 인증 센터에서 다시 연결.
"""
from __future__ import annotations

import base64
import os
import sys

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF


def _derive_key(material: bytes) -> bytes:
    """material → 32바이트 → urlsafe base64 (Fernet 가 받는 형식)."""
    raw = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=None,
        info=b"gws-token-v1",
    ).derive(material)
    return base64.urlsafe_b64encode(raw)


def _resolve_key() -> bytes:
    explicit = os.environ.get("GWS_TOKEN_KEY", "").strip()
    if explicit:
        # 사용자가 직접 지정한 Fernet key. 잘못된 형식이면 Fernet() 가 ValueError.
        return explicit.encode()
    # JWT_SECRET 우회 — 같은 서버 인스턴스에서 JWT 가 살아있으면 토큰도 살아있는 게 자연스러움.
    from app.auth.security import _secret as jwt_secret  # 지연 import (순환 방지)
    if not jwt_secret:
        # security.py 가 임시 키를 생성하지만, 빈 문자열 경계 케이스 방어.
        print(
            "[gws] WARNING: 토큰 암호화 키를 파생할 JWT_SECRET 도 없음. "
            "임시 무작위 키로 동작 — 재시작 시 기존 토큰 사용 불가.",
            file=sys.stderr,
        )
        return Fernet.generate_key()
    return _derive_key(jwt_secret.encode())


_fernet: Fernet | None = None


def _get_fernet() -> Fernet:
    global _fernet
    if _fernet is None:
        _fernet = Fernet(_resolve_key())
    return _fernet


def encrypt_str(plain: str) -> str:
    """평문 → urlsafe base64 ciphertext (DB 에 그대로 TEXT 컬럼 저장)."""
    return _get_fernet().encrypt(plain.encode()).decode()


def decrypt_str(cipher: str) -> str | None:
    """ciphertext → 평문. 실패하면 None (legacy 평문 row, wrong key, tampered).
    호출자가 None 을 받으면 사용자에게 재인증을 요청하는 게 안전한 fallback."""
    try:
        return _get_fernet().decrypt(cipher.encode()).decode()
    except InvalidToken:
        return None
