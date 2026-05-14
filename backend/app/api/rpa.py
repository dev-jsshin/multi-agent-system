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

import asyncio
import functools
import logging
import os
import secrets
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

from app.api.gws import INTERNAL_GWS_TOKEN
from app.auth import current_user, require_auth
from app.persistence import (
    delete_rpa_script,
    get_rpa_script,
    list_rpa_scripts,
    update_rpa_script,
    upsert_rpa_script,
)
from app.persistence.users import UserRow
from app.rpa import (
    BrowserSessionError,
    click_at,
    click_text,
    close_session,
    extract_text,
    get_active_session,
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


@user_router.get("/rpa-scripts/{script_id}/export")
async def export_my_script(
    script_id: int, me: UserRow = Depends(current_user)
) -> Response:
    """RPA Runner 에 먹일 수 있는 단일 JSON 파일로 export.

    Content-Disposition 으로 다운로드 강제. 파일 포맷: 러너가 인식하는 schema
    버전 (`schema_version`) + 메타 + steps. owner_id 같은 backend-only 필드는
    제거 (다른 사용자 PC 로 옮겨도 무해).
    """
    row = await get_rpa_script(script_id, me.id)
    if row is None:
        raise HTTPException(status_code=404, detail="스크립트를 찾을 수 없습니다.")
    import json
    import re
    from urllib.parse import quote

    payload = {
        "schema_version": 1,
        "name": row["name"],
        "description": row["description"],
        "exported_at": row.get("updated_at"),
        "steps": row.get("steps", []),
    }
    # 파일명 정제 — 영숫자/한글/.-_ 만 남기고 나머지는 _ 로.
    safe_name = re.sub(r"[^\w가-힣\-.]+", "_", row["name"]).strip("_") or "script"
    filename = f"{safe_name}.rpa.json"
    # RFC 5987 filename* 는 한글을 반드시 percent-encode 해야 일부 브라우저 (Edge, 구
    # Safari) 가 fallback 안 거치고 정상 인식. plain filename= 은 ASCII fallback.
    ascii_fallback = re.sub(r"[^\x20-\x7e]+", "_", filename) or "script.rpa.json"
    encoded = quote(filename, safe="._-")
    body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
    return Response(
        content=body,
        # application/json 은 일부 브라우저가 inline preview 시도 — octet-stream 으로
        # 다운로드 강제. 사용자는 어차피 디스크에 저장 후 러너에 먹임.
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": (
                f"attachment; filename=\"{ascii_fallback}\"; "
                f"filename*=UTF-8''{encoded}"
            ),
        },
    )


class _UpdateScriptPayload(BaseModel):
    """PATCH /rpa-scripts/{id} 본문. 모든 필드 optional — None 인 건 미변경."""

    name: str | None = None
    description: str | None = None
    steps: list[dict[str, Any]] | None = None


@user_router.patch("/rpa-scripts/{script_id}")
async def update_my_script(
    script_id: int,
    payload: _UpdateScriptPayload,
    me: UserRow = Depends(current_user),
) -> dict[str, Any]:
    """인라인 편집용 — name / description / steps 중 보낸 필드만 갱신.

    중복 이름이면 23505 (asyncpg UniqueViolationError) — 409 로 변환해 안내.
    """
    try:
        row = await update_rpa_script(
            script_id=script_id,
            owner_id=me.id,
            name=payload.name,
            description=payload.description,
            steps=payload.steps,
        )
    except Exception as e:  # noqa: BLE001
        # asyncpg.UniqueViolationError 의 sqlstate 23505.
        if getattr(e, "sqlstate", None) == "23505":
            raise HTTPException(
                status_code=409, detail="같은 이름의 자동화가 이미 있습니다."
            ) from e
        raise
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


# ───────── 러너 바이너리 호스팅 ─────────
#
# `runner/build.py` 가 `runner/dist/` 에 OS/arch 별 산출물과 manifest.json 을
# 쓴다. 이 두 엔드포인트가 그걸 그대로 서빙. CI (Phase 2e) 가 windows-latest /
# macos-latest 양쪽에서 빌드해 같은 manifest 에 누적하면 모든 OS 한 곳에서 받음.
#
# 보안: require_auth 안에 있어 로그인한 사용자만 다운로드 가능. 바이너리는
# public 한 도구지만 무차별 다운로드 봇은 차단.

# 레포 루트 기준 runner/dist/ — 운영 배포 시엔 RUNNER_DIST_DIR env 로 오버라이드.
_RUNNER_DIST_DIR = os.environ.get("RUNNER_DIST_DIR") or str(
    Path(__file__).resolve().parents[3] / "runner" / "dist"
)


def _runner_dist() -> Path:
    return Path(_RUNNER_DIST_DIR)


@user_router.get("/rpa/runner/manifest")
async def runner_manifest(me: UserRow = Depends(current_user)) -> dict[str, Any]:
    """사용 가능한 OS/arch 빌드 목록 + 크기 + 버전.

    프론트엔드가 이걸 보고 사용자 OS 에 맞는 빌드만 활성화. 없으면 "곧" 표시.
    """
    manifest_path = _runner_dist() / "manifest.json"
    if not manifest_path.exists():
        return {"builds": {}, "version": None}
    try:
        import json

        return json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        logger.warning("runner manifest read failed: %s", e)
        return {"builds": {}, "version": None, "error": str(e)}


@user_router.get("/rpa/runner/download")
async def runner_download(
    os: str, me: UserRow = Depends(current_user)
) -> FileResponse:
    """OS/arch 키 (`macos-arm64`, `windows-x86_64` 등) 로 바이너리 다운로드.

    manifest 에 없거나 파일이 없으면 404 — 사용자가 "곧 / 지원 예정" 으로 보게.
    """
    manifest_path = _runner_dist() / "manifest.json"
    if not manifest_path.exists():
        raise HTTPException(status_code=404, detail="러너 빌드 산출물이 없습니다.")
    import json

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"manifest 읽기 실패: {e}") from e

    entry = manifest.get("builds", {}).get(os)
    if not entry:
        raise HTTPException(
            status_code=404, detail=f"'{os}' 빌드는 아직 준비되지 않았습니다."
        )
    file_path = _runner_dist() / entry["file"]
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="러너 파일이 누락되었습니다.")
    return FileResponse(
        path=str(file_path),
        media_type="application/octet-stream",
        filename=entry["file"],
    )


@user_router.get("/rpa/streams/current")
async def stream_current_session(
    request: Request, me: UserRow = Depends(current_user)
) -> StreamingResponse:
    """현재 사용자의 활성 RPA 세션을 CDP screencast 로 라이브 스트림 (SSE).

    이벤트:
        - `event: idle` : 활성 세션 없음 (한 번 전송 후 keep-alive)
        - `data: <base64 jpeg>` : 한 프레임 (JPEG, ~30KB)

    프론트엔드는 `EventSource` 로 구독, `<img src="data:image/jpeg;base64,..."/>`
    의 src 를 매 메시지마다 교체. LLM 토큰 비용 0 (이 stream 은 사용자 눈만 향함).
    """

    async def gen():
        """연결을 끊지 않음 — idle / streaming 사이를 자동 전환.

        세션 없을 때 응답을 닫으면 브라우저 EventSource 가 onerror 로 인식해
        "연결 실패" UX 가 되고, 자동 재연결로 backend 가 시끄러워짐. 대신 한
        연결 안에서 polling 으로 활성 세션을 기다리다가, 생기면 screencast 로
        전환, 끝나면 다시 idle 로 복귀. 클라이언트 명시적 disconnect 까지 유지.
        """

        cdp = None  # active screencast 가 있을 때만 set
        queue: asyncio.Queue[tuple[str, int]] | None = None
        attached_sid: str | None = None

        async def start_screencast(sess) -> None:
            nonlocal cdp, queue
            cdp = await sess.context.new_cdp_session(sess.page)
            queue = asyncio.Queue(maxsize=2)

            def on_frame(params: dict[str, object]) -> None:
                sid = int(params.get("sessionId", 0))  # type: ignore[arg-type]
                data = str(params.get("data", ""))
                try:
                    queue.put_nowait((data, sid))  # type: ignore[union-attr]
                except asyncio.QueueFull:
                    # 프레임 drop. 그래도 ack 는 무조건 보내야 Chrome 이 다음 발사.
                    pass
                if cdp is not None:
                    asyncio.create_task(
                        cdp.send("Page.screencastFrameAck", {"sessionId": sid})
                    )

            cdp.on("Page.screencastFrame", on_frame)
            await cdp.send(
                "Page.startScreencast",
                {
                    "format": "jpeg",
                    "quality": 60,
                    "maxWidth": 1024,
                    "maxHeight": 720,
                    "everyNthFrame": 2,
                },
            )

        async def stop_screencast() -> None:
            nonlocal cdp, queue
            if cdp is None:
                return
            try:
                await cdp.send("Page.stopScreencast")
            except Exception:  # noqa: BLE001
                pass
            try:
                await cdp.detach()
            except Exception:  # noqa: BLE001
                pass
            cdp = None
            queue = None

        try:
            while True:
                if await request.is_disconnected():
                    break

                active = get_active_session(me.id)
                # 세션 ID 가 바뀌면 (예: 사용자가 close 후 새 세션 시작) 재attach.
                current_sid = active[0] if active else None
                if current_sid != attached_sid:
                    await stop_screencast()
                    attached_sid = current_sid
                    if active is not None:
                        try:
                            await start_screencast(active[1])
                        except Exception as e:  # noqa: BLE001
                            logger.warning("startScreencast failed: %s", e)
                            attached_sid = None

                if cdp is None or queue is None:
                    # idle 상태 — 2초마다 활성 세션 polling, 그동안 keep-alive.
                    yield "event: idle\ndata: {}\n\n"
                    try:
                        await asyncio.sleep(2.0)
                    except asyncio.CancelledError:
                        break
                    continue

                # streaming 상태 — frame 기다림. 10초간 무프레임이면 keep-alive ping.
                try:
                    data, _sid = await asyncio.wait_for(queue.get(), timeout=10.0)
                    yield f"data: {data}\n\n"
                except TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            await stop_screencast()

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",  # nginx 등 reverse proxy 버퍼링 방지
        },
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


# ───── conversational edit — 기존 스크립트를 LLM 이 읽고 수정 ─────


class _ScriptReadPayload(BaseModel):
    user_id: int
    script_id: int


class _ScriptUpdatePayload(BaseModel):
    user_id: int
    script_id: int
    name: str | None = None
    description: str | None = None
    steps: list[dict[str, Any]] | None = None


@router.post("/rpa/internal/script/read", include_in_schema=False)
@_wrap_browser_error("script_read")
async def _b_script_read(
    payload: _ScriptReadPayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    """디자이너 LLM 이 기존 자동화의 step 목록을 읽어 수정 컨텍스트로 사용."""
    _check_internal_token(x_internal_token, "script_read")
    row = await get_rpa_script(payload.script_id, payload.user_id)
    if row is None:
        raise HTTPException(status_code=404, detail="스크립트를 찾을 수 없습니다.")
    return row


@router.post("/rpa/internal/script/update", include_in_schema=False)
@_wrap_browser_error("script_update")
async def _b_script_update(
    payload: _ScriptUpdatePayload, x_internal_token: str = Header(default="")
) -> dict[str, Any]:
    """디자이너 LLM 이 사용자와 합의된 수정을 영속화. 부분 업데이트 (None=미변경)."""
    _check_internal_token(x_internal_token, "script_update")
    row = await update_rpa_script(
        script_id=payload.script_id,
        owner_id=payload.user_id,
        name=payload.name,
        description=payload.description,
        steps=payload.steps,
    )
    if row is None:
        raise HTTPException(status_code=404, detail="스크립트를 찾을 수 없습니다.")
    return row
