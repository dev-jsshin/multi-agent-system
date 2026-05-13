"""사용자별 GWS OAuth API.

엔드포인트 (`/auth/gws` prefix):
    GET  /status                — 본인이 연결한 서비스 목록 (mail/calendar/drive/booking)
    GET  /start?service=mail    — 동의 페이지 URL 반환
    GET  /callback              — Google 이 호출하는 redirect endpoint
    DELETE /{service}           — 연결 끊기 (DB 토큰만 삭제, Google 측 revoke 는 별도)

`callback` 만 unauthenticated — state JWT 로 user_id 를 식별. 나머지는 require_auth.
"""
from __future__ import annotations

import logging
import os
import secrets
import sys
import time
from urllib.parse import quote_plus

from fastapi import APIRouter, Depends, Header, HTTPException, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from app.auth import require_auth
from app.auth.gws import (
    SERVICES,
    GWSServiceSpec,
    get_active_credentials,
    get_authorization_url,
    handle_callback,
    revoke_token,
)
from app.persistence.gws_tokens import (
    delete_gws_token,
    get_refresh_token_raw,
    list_user_services,
)
from app.persistence.users import UserRow

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth/gws", tags=["gws"])

# 내부 토큰 — MCP subprocess 가 /auth/gws/internal/token 을 호출할 때 사용.
# 미설정 시 부팅마다 새 랜덤 값 생성 (서버 재시작 시 동기화 필요).
INTERNAL_GWS_TOKEN = os.environ.get("INTERNAL_GWS_TOKEN", "").strip()
if not INTERNAL_GWS_TOKEN:
    INTERNAL_GWS_TOKEN = secrets.token_urlsafe(32)
    print(
        "[gws] INTERNAL_GWS_TOKEN 미설정 — 일회용 키 생성. MCP 서버는 같은 프로세스에서 "
        "subprocess 로 띄워지므로 환경변수 상속 OK. 별도 호스트로 분리 시에는 .env 에 명시 설정.",
        file=sys.stderr,
    )


class ServiceStatus(BaseModel):
    key: str
    label: str
    scopes: list[str]
    connected: bool
    expires_at: float | None = None


class StatusResponse(BaseModel):
    services: list[ServiceStatus]


class StartResponse(BaseModel):
    url: str


@router.get("/status", response_model=StatusResponse)
async def list_status(me: UserRow = Depends(require_auth)) -> StatusResponse:
    """본인이 연결한 / 안 한 서비스를 모두 노출. UI 가 연결 버튼/해제 버튼을 토글하는 데 사용."""
    connected = {row.service: row for row in await list_user_services(me.id)}
    services = [
        ServiceStatus(
            key=spec.key,
            label=spec.label,
            scopes=list(spec.scopes),
            connected=spec.key in connected,
            expires_at=connected[spec.key].token_expiry if spec.key in connected else None,
        )
        for spec in SERVICES.values()
    ]
    return StatusResponse(services=services)


@router.get("/start", response_model=StartResponse)
async def start_oauth(
    service: str, me: UserRow = Depends(require_auth)
) -> StartResponse:
    spec = _service_or_404(service)
    try:
        url = get_authorization_url(me.id, spec.key)
    except RuntimeError as e:
        # credentials.json 누락 등 운영 설정 문제.
        raise HTTPException(status_code=500, detail=str(e)) from e
    return StartResponse(url=url)


@router.get("/callback")
async def oauth_callback(
    code: str | None = None, state: str | None = None, error: str | None = None
):
    """Google 이 사용자를 여기로 돌려보낸다. user_id 는 state JWT 에서 복원."""
    redirect_after = os.environ.get(
        "GWS_OAUTH_POST_REDIRECT", "http://localhost:5173/auth-center"
    )
    if error:
        return RedirectResponse(f"{redirect_after}?error={error}", status_code=302)
    if not code or not state:
        return RedirectResponse(f"{redirect_after}?error=missing_params", status_code=302)
    try:
        _, service = await handle_callback(code=code, state=state)
    except Exception as e:  # noqa: BLE001
        # 사용자에게 type 만 보여주면 (예: InvalidGrantError) 원인 추적이 안 되므로
        # message 도 URL-encoded 로 함께 전달. FE 가 둘 다 표시한다.
        msg = quote_plus(str(e) or type(e).__name__)
        return RedirectResponse(
            f"{redirect_after}?error={type(e).__name__}&detail={msg}", status_code=302
        )
    return RedirectResponse(f"{redirect_after}?connected={service}", status_code=302)


class InternalTokenResponse(BaseModel):
    access_token: str
    token_expiry: float
    scopes: list[str]


@router.get(
    "/internal/token",
    response_model=InternalTokenResponse,
    include_in_schema=False,
)
async def internal_token(
    user_id: int,
    service: str,
    x_internal_token: str = Header(default=""),
) -> InternalTokenResponse:
    """MCP subprocess 전용. require_auth 가 아니라 자체 토큰 인증.

    cookie 가 흐를 수 없는 subprocess → backend 호출 경로용. 응답은 항상 신선한
    (refresh 처리된) access_token. 사용자가 그 service 를 연결한 적 없으면 404.
    """
    if not secrets.compare_digest(x_internal_token, INTERNAL_GWS_TOKEN):
        # 운영 추적: 잘못된 토큰 시도는 침해 가능성. WARNING.
        logger.warning(
            "gws.internal_token: bad internal token (user_id=%d, service=%s)",
            user_id,
            service,
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED)
    _service_or_404(service)
    creds = await get_active_credentials(user_id, service)
    if not creds or not creds.token:
        logger.info(
            "gws.internal_token: not connected (user_id=%d, service=%s)",
            user_id,
            service,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User {user_id} has not connected '{service}'.",
        )
    expiry = creds.expiry.timestamp() if creds.expiry else 0.0
    # 토큰 발급 audit — MCP 가 누구의 어떤 토큰을 언제 가져갔는지 추적.
    logger.info(
        "gws.internal_token: issued (user_id=%d, service=%s, expires_in=%ds)",
        user_id,
        service,
        int(max(0, expiry - time.time())),
    )
    return InternalTokenResponse(
        access_token=creds.token,
        token_expiry=expiry,
        scopes=list(creds.scopes or []),
    )


@router.delete("/{service}", status_code=status.HTTP_204_NO_CONTENT)
async def disconnect(service: str, me: UserRow = Depends(require_auth)) -> None:
    """연결 해제. Google 측에 revoke 까지 호출해 토큰을 완전 무효화한 뒤 DB 행
    제거. revoke 가 네트워크 등으로 실패해도 DB 삭제는 진행 — best-effort."""
    _service_or_404(service)
    rt = await get_refresh_token_raw(me.id, service)
    revoked = revoke_token(rt) if rt else False
    deleted = await delete_gws_token(me.id, service)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Not connected: {service}")
    logger.info(
        "gws.disconnect: (user_id=%d, service=%s, google_revoked=%s)",
        me.id,
        service,
        revoked,
    )


def _service_or_404(service: str) -> GWSServiceSpec:
    spec = SERVICES.get(service)
    if not spec:
        raise HTTPException(status_code=404, detail=f"Unknown service: {service}")
    return spec
