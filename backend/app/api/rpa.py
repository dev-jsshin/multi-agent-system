"""RPA 스크립트 API.

- 사용자용 (require_auth):
    GET    /rpa-scripts          — 본인 소유 스크립트 list
    GET    /rpa-scripts/{id}     — 단일 상세 (steps 포함)
    DELETE /rpa-scripts/{id}     — 삭제

- MCP 서브프로세스용 (X-Internal-Token):
    POST   /rpa/internal/save    — browser_automation 의 save_rpa_script 가 호출

Phase 2 의 로컬 .exe 다운로드 endpoint 는 이 모듈에 후속 추가 예정.
"""
from __future__ import annotations

import functools
import logging
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel

from app.auth import current_user, require_auth
from app.api.gws import INTERNAL_GWS_TOKEN
from app.persistence import (
    delete_rpa_script,
    get_rpa_script,
    list_rpa_scripts,
    upsert_rpa_script,
)
from app.persistence.users import UserRow
from app.rpa import (
    BrowserSessionError,
    click_at,
    click_text,
    close_session,
    extract_text,
    fetch_screenshot,
    get_page_summary,
    get_session_steps,
    navigate,
    screenshot,
    start_session,
    type_text,
    wait_for,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# ───────── 사용자용 ─────────


user_router = APIRouter(dependencies=[Depends(require_auth)])


@user_router.get("/rpa-scripts")
async def list_my_scripts(me: UserRow = Depends(current_user)) -> dict[str, Any]:
    rows = await list_rpa_scripts(me.id)
    return {"scripts": rows}


@user_router.get("/rpa-scripts/{script_id}")
async def get_my_script(
    script_id: int, me: UserRow = Depends(current_user)
) -> dict[str, Any]:
    row = await get_rpa_script(script_id, me.id)
    if row is None:
        raise HTTPException(status_code=404, detail="스크립트를 찾을 수 없습니다.")
    return row


@user_router.delete("/rpa-scripts/{script_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_my_script(
    script_id: int, me: UserRow = Depends(current_user)
) -> None:
    ok = await delete_rpa_script(script_id, me.id)
    if not ok:
        raise HTTPException(status_code=404, detail="스크립트를 찾을 수 없습니다.")


@user_router.get("/rpa/screenshots/{token}")
async def get_screenshot(
    token: str, me: UserRow = Depends(current_user)
) -> Response:
    """RPA 디자이너가 채팅에 인라인 `![](/api/rpa/screenshots/<token>)` 로 박은
    이미지를 사용자 브라우저가 GET 으로 받음. token 은 사용자 본인 소유 세션의
    스크린샷일 때만 응답 (다른 사용자의 token 조회 → 404 동일하게)."""
    jpeg = fetch_screenshot(me.id, token)
    if jpeg is None:
        raise HTTPException(status_code=404, detail="스크린샷이 만료되었거나 존재하지 않습니다.")
    return Response(
        content=jpeg,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=600"},
    )


router.include_router(user_router)


# ───────── MCP 내부용 ─────────


class _InternalSavePayload(BaseModel):
    user_id: int
    name: str
    description: str | None = None
    steps: list[dict[str, Any]]


def _check_internal_token(token: str, action: str) -> None:
    if not secrets.compare_digest(token, INTERNAL_GWS_TOKEN):
        logger.warning("rpa.internal: bad token for %s", action)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED)


# ───── 브라우저 액션 endpoints — MCP subprocess 가 매 tool call 마다 호출 ─────
#
# browser_automation MCP 는 langchain-mcp-adapters 가 매 호출마다 fresh subprocess
# 로 spawn 하므로 거기 in-memory 세션을 유지할 수 없다. 그래서 Playwright 세션은
# backend 의 long-lived process (`app/rpa/browser_service.py`) 가 관리하고, MCP 는
# 이 endpoint 들로 위임만 한다. X-Internal-Token 으로 인증.


class _StartSessionPayload(BaseModel):
    user_id: int
    url: str
    headless: bool = True


class _SessionRef(BaseModel):
    user_id: int
    session_id: str


class _ClickTextPayload(_SessionRef):
    text: str
    nth: int = 0


class _ClickAtPayload(_SessionRef):
    x: int
    y: int


class _TypeTextPayload(_SessionRef):
    selector: str
    value: str
    is_password: bool = False


class _NavigatePayload(_SessionRef):
    url: str


class _WaitForPayload(_SessionRef):
    selector: str
    timeout_ms: int = 5000


class _ExtractPayload(_SessionRef):
    selector: str


class _SaveScriptPayload(_SessionRef):
    name: str
    description: str | None = None


def _wrap_browser_error(action: str):
    """공통 try/except — BrowserSessionError → 400, 그 외 → 500.

    functools.wraps 필수 — FastAPI 는 핸들러의 signature 를 inspect 해 path/body
    파라미터를 추론한다. wraps 가 없으면 `*args, **kwargs` 시그니처로 인식해
    query parameter 로 잘못 해석 (422 'args required' 에러).
    """

    def decorator(fn):
        @functools.wraps(fn)
        async def inner(*args, **kwargs):
            try:
                return await fn(*args, **kwargs)
            except BrowserSessionError as e:
                raise HTTPException(status_code=400, detail=str(e)) from e
            except HTTPException:
                raise
            except Exception as e:  # noqa: BLE001
                logger.exception("rpa.internal.%s failed", action)
                raise HTTPException(status_code=500, detail=str(e)) from e

        return inner

    return decorator


@router.post("/rpa/internal/browser/start-session", include_in_schema=False)
@_wrap_browser_error("start_session")
async def _b_start(
    payload: _StartSessionPayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "start_session")
    return await start_session(payload.user_id, payload.url, payload.headless)


@router.post("/rpa/internal/browser/screenshot", include_in_schema=False)
@_wrap_browser_error("screenshot")
async def _b_screenshot(
    payload: _SessionRef, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "screenshot")
    return await screenshot(payload.user_id, payload.session_id)


@router.post("/rpa/internal/browser/click-text", include_in_schema=False)
@_wrap_browser_error("click_text")
async def _b_click_text(
    payload: _ClickTextPayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "click_text")
    return await click_text(payload.user_id, payload.session_id, payload.text, payload.nth)


@router.post("/rpa/internal/browser/click-at", include_in_schema=False)
@_wrap_browser_error("click_at")
async def _b_click_at(
    payload: _ClickAtPayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "click_at")
    return await click_at(payload.user_id, payload.session_id, payload.x, payload.y)


@router.post("/rpa/internal/browser/type-text", include_in_schema=False)
@_wrap_browser_error("type_text")
async def _b_type(
    payload: _TypeTextPayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "type_text")
    return await type_text(
        payload.user_id,
        payload.session_id,
        payload.selector,
        payload.value,
        payload.is_password,
    )


@router.post("/rpa/internal/browser/navigate", include_in_schema=False)
@_wrap_browser_error("navigate")
async def _b_navigate(
    payload: _NavigatePayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "navigate")
    return await navigate(payload.user_id, payload.session_id, payload.url)


@router.post("/rpa/internal/browser/wait-for", include_in_schema=False)
@_wrap_browser_error("wait_for")
async def _b_wait(
    payload: _WaitForPayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "wait_for")
    return await wait_for(
        payload.user_id, payload.session_id, payload.selector, payload.timeout_ms
    )


@router.post("/rpa/internal/browser/extract-text", include_in_schema=False)
@_wrap_browser_error("extract_text")
async def _b_extract(
    payload: _ExtractPayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "extract_text")
    return await extract_text(payload.user_id, payload.session_id, payload.selector)


@router.post("/rpa/internal/browser/page-summary", include_in_schema=False)
@_wrap_browser_error("page_summary")
async def _b_summary(
    payload: _SessionRef, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "page_summary")
    return await get_page_summary(payload.user_id, payload.session_id)


@router.post("/rpa/internal/browser/close-session", include_in_schema=False)
@_wrap_browser_error("close_session")
async def _b_close(
    payload: _SessionRef, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    _check_internal_token(x_internal_token, "close_session")
    return await close_session(payload.user_id, payload.session_id)


@router.post("/rpa/internal/browser/save-script", include_in_schema=False)
@_wrap_browser_error("save_script")
async def _b_save_script(
    payload: _SaveScriptPayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    """기존 세션의 누적 steps 를 영속 저장. MCP 가 save_rpa_script 도구로 호출."""
    _check_internal_token(x_internal_token, "save_script")
    steps = get_session_steps(payload.user_id, payload.session_id)
    if not steps:
        raise HTTPException(status_code=400, detail="기록된 step 이 없습니다.")
    return await upsert_rpa_script(
        owner_id=payload.user_id,
        name=payload.name,
        description=payload.description,
        steps=steps,
    )
