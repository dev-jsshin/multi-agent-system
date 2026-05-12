"""인증 + 사용자 관리 API.

엔드포인트:
    POST   /auth/login      — 이메일+비밀번호 → JWT 쿠키 발급
    POST   /auth/logout     — 쿠키 삭제
    GET    /auth/me         — 현재 로그인된 사용자
    POST   /auth/password   — 본인 비밀번호 변경 (현재 비밀번호 확인 필요)

관리자 전용 (require_admin):
    GET    /auth/users           — 사용자 목록
    POST   /auth/users           — 사용자 생성 (이메일/초기 비밀번호/role)
    PATCH  /auth/users/{id}      — role 변경 또는 비밀번호 재설정 (관리자가 강제)
    DELETE /auth/users/{id}      — 사용자 삭제

쿠키 정책:
    httpOnly + SameSite=Lax. Secure 는 운영 (HTTPS) 시에만 켜져야 — 환경변수
    AUTH_COOKIE_SECURE=1 로 명시적 활성화. 로컬 dev (HTTP) 에선 끔.
"""
from __future__ import annotations

import os
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, EmailStr, Field

from app.auth import (
    SESSION_COOKIE,
    current_user,
    require_admin,
)
from app.auth.security import (
    TOKEN_TTL_SECONDS,
    hash_password,
    issue_token,
    verify_password,
)
from app.persistence.users import (
    UserRow,
    create_user,
    delete_user,
    get_user_by_email,
    get_user_by_id,
    list_users,
    update_user,
)

router = APIRouter(prefix="/auth", tags=["auth"])


# ─────────── schemas ───────────


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class MeResponse(BaseModel):
    id: int
    email: str
    role: Literal["admin", "user"]
    created_at: float


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=8, max_length=200)


class AdminCreateUser(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=200)
    role: Literal["admin", "user"] = "user"


class AdminUpdateUser(BaseModel):
    password: str | None = Field(default=None, min_length=8, max_length=200)
    role: Literal["admin", "user"] | None = None


def _serialize(u: UserRow) -> MeResponse:
    return MeResponse(id=u.id, email=u.email, role=u.role, created_at=u.created_at)


def _cookie_secure() -> bool:
    return os.environ.get("AUTH_COOKIE_SECURE", "").strip() == "1"


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=TOKEN_TTL_SECONDS,
        httponly=True,
        secure=_cookie_secure(),
        samesite="lax",
        path="/",
    )


# ─────────── 일반 사용자 ───────────


@router.post("/login")
async def login(body: LoginRequest, response: Response) -> MeResponse:
    user = await get_user_by_email(body.email)
    if not user or not verify_password(body.password, user.password_hash):
        # 이메일 존재 여부 노출 안 함 — 동일 메시지.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="이메일 또는 비밀번호가 올바르지 않습니다.",
        )
    token = issue_token(user_id=user.id, role=user.role)
    _set_session_cookie(response, token)
    return _serialize(user)


@router.post("/logout")
async def logout(response: Response) -> dict[str, str]:
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"status": "logged_out"}


@router.get("/me")
async def me(user: UserRow = Depends(current_user)) -> MeResponse:
    return _serialize(user)


@router.post("/password")
async def change_my_password(
    body: PasswordChangeRequest,
    response: Response,
    user: UserRow = Depends(current_user),
) -> dict[str, str]:
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="현재 비밀번호가 일치하지 않습니다.",
        )
    await update_user(user.id, password_hash=hash_password(body.new_password))
    # 비밀번호 변경 후 새 토큰 발급 — 기존 세션은 그대로지만 깔끔하게 갱신.
    token = issue_token(user_id=user.id, role=user.role)
    _set_session_cookie(response, token)
    return {"status": "password_changed"}


# ─────────── 관리자 전용 ───────────


@router.get("/users", dependencies=[Depends(require_admin)])
async def admin_list_users() -> dict[str, list[MeResponse]]:
    users = await list_users()
    return {"users": [_serialize(u) for u in users]}


@router.post(
    "/users",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin)],
)
async def admin_create_user(body: AdminCreateUser) -> MeResponse:
    existing = await get_user_by_email(body.email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"이미 존재하는 이메일: {body.email}",
        )
    user = await create_user(
        email=body.email, password_hash=hash_password(body.password), role=body.role
    )
    return _serialize(user)


@router.patch("/users/{user_id}", dependencies=[Depends(require_admin)])
async def admin_update_user(user_id: int, body: AdminUpdateUser) -> MeResponse:
    target = await get_user_by_id(user_id)
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown user {user_id}"
        )
    password_hash = hash_password(body.password) if body.password else None
    updated = await update_user(user_id, password_hash=password_hash, role=body.role)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown user {user_id}"
        )
    return _serialize(updated)


@router.delete(
    "/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
async def admin_delete_user(
    user_id: int, actor: UserRow = Depends(require_admin)
) -> Response:
    if user_id == actor.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="본인 계정은 삭제할 수 없습니다.",
        )
    deleted = await delete_user(user_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown user {user_id}"
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
