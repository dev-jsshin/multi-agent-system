"""Auth — 사용자 세션 + role-based 권한 (Phase 4 Stage 1).

ADMIN_TOKEN Bearer 게이트 (Phase 3A stopgap) 를 대체. 이제:
- 모든 요청은 `auth_token` httpOnly cookie 의 JWT 로 식별
- `require_auth` : 로그인 사용자만
- `require_admin` : role=admin 만
- 미인증 / 만료 → 401, role 부족 → 403

부트스트랩: 사용자가 0명일 때 환경변수 ADMIN_EMAIL + ADMIN_INITIAL_PASSWORD
로 admin 1명을 자동 생성 (lifespan 단계). 첫 로그인 후 즉시 비밀번호 변경 권장.
"""
from __future__ import annotations

import os
import sys

from fastapi import Cookie, Depends, HTTPException, status

from app.auth.security import InvalidToken, hash_password, verify_token
from app.persistence.users import (
    UserRow,
    count_users,
    create_user,
    get_user_by_id,
    init_users,
)

SESSION_COOKIE = "auth_token"


async def bootstrap_admin() -> None:
    """사용자 테이블 비어있으면 환경변수로 첫 admin 만들기.

    필요한 env:
        ADMIN_EMAIL              — 부트스트랩 어드민 이메일
        ADMIN_INITIAL_PASSWORD   — 초기 비밀번호 (첫 로그인 후 변경 권장)

    둘 다 비어있으면 부트스트랩 안 함 (= 사용자 0명 상태, 로그인 불가).
    """
    await init_users()
    if await count_users() > 0:
        return
    email = (os.environ.get("ADMIN_EMAIL") or "").strip().lower()
    pw = (os.environ.get("ADMIN_INITIAL_PASSWORD") or "").strip()
    if not email or not pw:
        print(
            "[auth] 사용자 테이블이 비어있고 ADMIN_EMAIL / ADMIN_INITIAL_PASSWORD "
            "둘 다 미설정 — 부트스트랩 어드민 생성 건너뜀. 직접 INSERT 또는 "
            ".env 설정 후 재기동 필요.",
            file=sys.stderr,
            flush=True,
        )
        return
    await create_user(email=email, password_hash=hash_password(pw), role="admin")
    print(
        f"[auth] 부트스트랩 어드민 생성: {email} (role=admin). 첫 로그인 후 "
        "비밀번호 변경 권장.",
        file=sys.stderr,
        flush=True,
    )


async def current_user(auth_token: str | None = Cookie(default=None)) -> UserRow:
    """로그인된 사용자. 없으면 401."""
    if not auth_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="로그인이 필요합니다.",
        )
    try:
        payload = verify_token(auth_token)
    except InvalidToken as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"세션 만료 또는 유효하지 않음 ({e}).",
        ) from e
    user_id_str = payload.get("sub")
    if not user_id_str:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="유효하지 않은 토큰."
        )
    user = await get_user_by_id(int(user_id_str))
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="사용자가 더 이상 존재하지 않습니다.",
        )
    return user


async def require_auth(user: UserRow = Depends(current_user)) -> UserRow:
    """별칭. 라우터 dependency 로 명시적 사용."""
    return user


async def require_admin(user: UserRow = Depends(current_user)) -> UserRow:
    """role=admin 만 통과. 일반 사용자는 403."""
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="관리자 권한이 필요합니다.",
        )
    return user


__all__ = [
    "SESSION_COOKIE",
    "bootstrap_admin",
    "current_user",
    "require_admin",
    "require_auth",
]
