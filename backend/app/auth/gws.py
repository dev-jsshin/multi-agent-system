"""사용자별 Google Workspace OAuth.

설계:
    - 한 사용자가 서비스 단위 (mail / calendar / drive / booking) 로 OAuth
      동의를 한다. 각 서비스는 자기 scope 를 가지며 토큰도 따로 저장.
    - OAuth 클라이언트 (client_id/secret) 는 모든 서비스가 공유 — 환경변수
      또는 `backend/config/gws_credentials.json` 에서 로드.
    - 인증 흐름:
        1) FE → GET /auth/gws/start?service=mail → backend 가 OAuth URL 생성,
           state=JWT({user_id, service, nonce}) 포함, 그 URL 을 반환.
        2) FE 가 사용자를 그 URL 로 redirect → Google 동의 화면.
        3) Google → GET /auth/gws/callback?code&state 로 redirect.
        4) backend 가 state 검증 → code 를 access/refresh 토큰으로 교환 →
           DB 저장 → "연결 완료" 페이지로 redirect.
    - 토큰 사용 측 (MCP) 은 /internal/gws/token 으로 가져가며, 만료 임박이면
      backend 가 refresh 한다 (`get_active_credentials`).

서비스 카탈로그:
    `app.auth.gws.SERVICES` 에 하드코딩. 새 서비스를 추가할 때만 여기 확장.
"""
from __future__ import annotations

import json
import os
import secrets
import string
import time
from dataclasses import dataclass
from pathlib import Path

# oauthlib 은 응답 scope 가 요청 scope 와 다르면 Warning 을 raise 하지만, Google 은
# `include_granted_scopes=true` 일 때 사용자가 과거에 동의한 다른 scope 까지 모두
# 반환한다 (incremental auth 의 정상 동작). RELAX flag 로 그 warning 을 끈다.
# 반드시 oauthlib/requests-oauthlib import 전에 설정해야 한다.
os.environ.setdefault("OAUTHLIB_RELAX_TOKEN_SCOPE", "1")

import jwt  # noqa: E402
from google.auth.transport.requests import Request as GoogleRequest  # noqa: E402
from google.oauth2.credentials import Credentials  # noqa: E402
from google_auth_oauthlib.flow import Flow  # noqa: E402

from app.auth.security import _secret as _JWT_SECRET  # 동일한 서명 키 재사용
from app.persistence.gws_tokens import (
    get_gws_token,
    update_access_token,
    upsert_gws_token,
)


@dataclass(frozen=True)
class GWSServiceSpec:
    """서비스 메타 — scope 목록 + 표시 이름."""

    key: str
    label: str
    scopes: tuple[str, ...]


# 핵심 카탈로그. 새 서비스 추가 시 여기에만 추가하면 OAuth/저장/만료 흐름
# 모두 같이 처리된다. MCP 폴더 이름이 gws_<key> 와 일치하도록 유지.
SERVICES: dict[str, GWSServiceSpec] = {
    "mail": GWSServiceSpec(
        key="mail",
        label="Gmail",
        scopes=("https://www.googleapis.com/auth/gmail.modify",),
    ),
    "calendar": GWSServiceSpec(
        key="calendar",
        label="Google Calendar",
        scopes=("https://www.googleapis.com/auth/calendar",),
    ),
    "drive": GWSServiceSpec(
        key="drive",
        label="Google Drive",
        scopes=("https://www.googleapis.com/auth/drive",),
    ),
    "booking": GWSServiceSpec(
        key="booking",
        label="Google Workspace (회의실 예약)",
        scopes=(
            "https://www.googleapis.com/auth/calendar",
            "https://www.googleapis.com/auth/admin.directory.resource.calendar.readonly",
        ),
    ),
}


# ───────── OAuth 클라이언트 시크릿 로딩 ─────────


def _load_client_secret() -> dict:
    """우선순위:
       1) GWS_OAUTH_CREDENTIALS_JSON   (인라인 JSON 문자열)
       2) GWS_OAUTH_CREDENTIALS_FILE   (파일 경로)
       3) backend/config/gws_credentials.json
       4) backend/credentials.json
       5) (편의) ../mcp_servers/gws_*/credentials.json — 기존 Desktop OAuth
          클라이언트 재사용. Desktop 타입은 loopback IP redirect 면 별도 등록 없이
          동작하므로 임시 인증 경로로 활용.
    """
    inline = os.environ.get("GWS_OAUTH_CREDENTIALS_JSON")
    if inline:
        return json.loads(inline)

    candidates: list[Path] = []
    if env_path := os.environ.get("GWS_OAUTH_CREDENTIALS_FILE"):
        candidates.append(Path(env_path))
    candidates.append(Path("config/gws_credentials.json"))
    candidates.append(Path("credentials.json"))
    for sub in ("gws_mail", "gws_calendar", "gws_drive", "gws_booking"):
        candidates.append(Path("..") / "mcp_servers" / sub / "credentials.json")

    for p in candidates:
        if p.exists():
            return json.loads(p.read_text())

    tried = "\n".join(f"  - {p.resolve()}" for p in candidates)
    raise RuntimeError(
        "GWS OAuth credentials not found. Set GWS_OAUTH_CREDENTIALS_JSON or "
        "GWS_OAUTH_CREDENTIALS_FILE, or place the file at one of:\n" + tried,
    )


def _is_desktop_client(raw: dict) -> bool:
    return "installed" in raw and "web" not in raw


def _redirect_uri() -> str:
    """Google 동의 후 돌아올 backend URL.

    Web 클라이언트: env GWS_OAUTH_REDIRECT_URI (Google Console 의 Authorized
        redirect URIs 와 정확히 일치해야 함). 기본 http://localhost:8000/...
    Desktop ('installed') 클라이언트: Google 정책상 loopback IP 면 Console 에
        등록 없이 자동으로 허용 → 자동 127.0.0.1 으로 픽. redirect URI 등록을
        못 하는 임시 상황의 우회 경로.
    """
    try:
        raw = _load_client_secret()
    except RuntimeError:
        raw = {}
    if _is_desktop_client(raw):
        return os.environ.get(
            "GWS_OAUTH_REDIRECT_URI",
            "http://127.0.0.1:8000/auth/gws/callback",
        )
    return os.environ.get(
        "GWS_OAUTH_REDIRECT_URI", "http://localhost:8000/auth/gws/callback"
    )


def _client_config() -> dict:
    """`Flow.from_client_config` 형식. Web 또는 Desktop ('installed') 둘 다 허용.

    Desktop 은 Google Console 에 redirect URI 를 사전 등록할 수 없는 임시 상황의
    우회 경로 — loopback IP (`http://127.0.0.1:<port>`) 면 Google 이 그 어떤 포트라도
    동의해주므로 등록 없이 동작한다.
    """
    raw = _load_client_secret()
    if "web" in raw or "installed" in raw:
        return raw
    raise RuntimeError(
        "Unrecognized OAuth client JSON shape (missing 'web' or 'installed')."
    )


def _client_info() -> tuple[str, str, str]:
    """저장용 client_id / client_secret / token_uri 를 뽑아낸다.
    Desktop/Web 양쪽 셰입 모두 처리 (installed 키 또는 web 키)."""
    cfg = _client_config()
    section = cfg.get("web") or cfg.get("installed") or {}
    return (
        section["client_id"],
        section["client_secret"],
        section.get("token_uri", "https://oauth2.googleapis.com/token"),
    )


# ───────── state JWT (CSRF 방지) ─────────

_STATE_TTL = 600  # 10 분

# PKCE verifier 길이/문자 — RFC 7636 권장 (43~128 chars, unreserved).
_PKCE_CHARS = string.ascii_letters + string.digits + "-._~"


def _new_code_verifier() -> str:
    return "".join(secrets.choice(_PKCE_CHARS) for _ in range(64))


def _issue_state(user_id: int, service: str, code_verifier: str) -> str:
    """state JWT 에 PKCE verifier 를 함께 봉입한다. authorization 단계와 token
    교환 단계가 서로 다른 Flow 인스턴스이므로 verifier 를 state 에 실어 round-trip.
    JWT 서명되어 있어 클라이언트가 위·변조 불가."""
    payload = {
        "uid": user_id,
        "svc": service,
        "cv": code_verifier,
        "iat": int(time.time()),
        "exp": int(time.time()) + _STATE_TTL,
        "scope": "gws_oauth_state",
    }
    return jwt.encode(payload, _JWT_SECRET, algorithm="HS256")


def _verify_state(state: str) -> tuple[int, str, str]:
    payload = jwt.decode(
        state, _JWT_SECRET, algorithms=["HS256"], options={"require": ["exp", "iat"]}
    )
    if payload.get("scope") != "gws_oauth_state":
        raise ValueError("Invalid state scope")
    return int(payload["uid"]), str(payload["svc"]), str(payload.get("cv") or "")


# ───────── OAuth 흐름 ─────────


def get_authorization_url(user_id: int, service: str) -> str:
    if service not in SERVICES:
        raise ValueError(f"Unknown service: {service}")
    spec = SERVICES[service]
    flow = Flow.from_client_config(
        _client_config(),
        scopes=list(spec.scopes),
        redirect_uri=_redirect_uri(),
    )
    # PKCE — Desktop 클라이언트는 Google 측이 강제. Web 도 보안상 권장.
    # `flow.code_verifier` 를 미리 세팅하면 `authorization_url()` 이 S256
    # code_challenge 를 자동으로 URL 에 포함시킨다 (google_auth_oauthlib 동작).
    verifier = _new_code_verifier()
    flow.code_verifier = verifier
    state = _issue_state(user_id, service, verifier)
    url, _ = flow.authorization_url(
        access_type="offline",
        include_granted_scopes="true",
        prompt="consent",  # refresh_token 을 매번 받기 위해.
        state=state,
    )
    return url


async def handle_callback(code: str, state: str) -> tuple[int, str]:
    """state 검증 → code 교환 → 토큰 저장. (user_id, service) 반환."""
    user_id, service, verifier = _verify_state(state)
    if service not in SERVICES:
        raise ValueError(f"Unknown service in state: {service}")
    spec = SERVICES[service]

    flow = Flow.from_client_config(
        _client_config(),
        scopes=list(spec.scopes),
        redirect_uri=_redirect_uri(),
        state=state,
    )
    # PKCE — auth 단계와 동일한 verifier 를 함께 보내야 Google 이 code 를 토큰으로
    # 교환해준다. Desktop 클라이언트에서 'Missing code verifier' 의 원인.
    if verifier:
        flow.code_verifier = verifier
    flow.fetch_token(code=code, code_verifier=verifier or None)

    creds: Credentials = flow.credentials
    expiry = creds.expiry.timestamp() if creds.expiry else time.time() + 3600
    # Google 이 실제로 발급한 scope 를 저장 (요청 scope 가 아니라). incremental
    # authorization 으로 과거 동의된 scope 들이 함께 내려올 수 있으므로 그대로 보존.
    granted_scopes = list(creds.scopes or spec.scopes)

    await upsert_gws_token(
        user_id=user_id,
        service=service,
        access_token=creds.token,
        refresh_token=creds.refresh_token,
        token_expiry=expiry,
        scopes=granted_scopes,
    )
    return user_id, service


async def get_active_credentials(user_id: int, service: str) -> Credentials | None:
    """저장된 토큰을 Credentials 로 복원. 만료 임박/만료면 refresh + DB 업데이트.
    None 이면 사용자가 아직 그 서비스 연결을 하지 않은 것 (또는 decrypt 실패).

    client_id / client_secret / token_uri 는 backend config 에서 매번 로드 —
    토큰 row 에는 사용자별 정보만 두고 공통 client 자격증명은 중복 저장하지 않는다.
    """
    row = await get_gws_token(user_id, service)
    if not row:
        return None

    client_id, client_secret, token_uri = _client_info()
    creds = Credentials(
        token=row.access_token,
        refresh_token=row.refresh_token,
        token_uri=token_uri,
        client_id=client_id,
        client_secret=client_secret,
        scopes=row.scopes,
    )

    # google-auth 의 `expired` 는 Credentials.expiry 가 set 되어야 동작 —
    # 우리는 timestamp 만 보관하므로 직접 비교.
    now = time.time()
    if row.token_expiry - now < 60:  # 1 분 이내면 미리 refresh.
        if not row.refresh_token:
            return None  # refresh 불가 — 재동의 필요.
        creds.refresh(GoogleRequest())
        new_expiry = creds.expiry.timestamp() if creds.expiry else now + 3600
        await update_access_token(
            user_id=user_id,
            service=service,
            access_token=creds.token,
            token_expiry=new_expiry,
        )
    return creds


# ───────── revoke ─────────


def required_gws_services_for(runnable_name: str) -> set[str]:
    """`runnable_name` (단일 에이전트 / 슈퍼바이저 / 오케스트레이터 / 워크플로우)
    가 도구를 호출하려면 사용자가 인증 센터에서 연결해야 하는 GWS 서비스 키
    집합을 반환. 예: `mail_handler` 라면 {'mail'}, `workspace_assistant` 가
    mail_handler + scheduler + drive_keeper 를 delegate 한다면 {'mail',
    'booking', 'drive'}.

    워크플로우 → 노드의 agent → 그 agent 의 mcp_servers 까지 재귀.
    """
    from app.agent_core import load_agents  # 지연 import — 순환 방지
    from app.workflow import load_workflows

    agents = load_agents()
    workflows = load_workflows()
    services: set[str] = set()
    visited: set[str] = set()

    def _visit_agent(name: str) -> None:
        if name in visited or name not in agents:
            return
        visited.add(name)
        cfg = agents[name].config
        for server in cfg.mcp_servers or []:
            if server.startswith("gws_"):
                services.add(server[len("gws_") :])
        for sub in cfg.delegates_to or []:
            _visit_agent(sub)

    if runnable_name in workflows:
        for node in workflows[runnable_name].nodes:
            _visit_agent(node.agent)
    else:
        _visit_agent(runnable_name)

    return services


# ───────── revoke ─────────


_REVOKE_URL = "https://oauth2.googleapis.com/revoke"


def revoke_token(token: str) -> bool:
    """Google 측에서 토큰을 즉시 무효화. 성공/이미 만료/이미 revoke 모두 True 로
    취급 — 호출자는 best-effort 로만 사용. 네트워크 실패 등은 False."""
    import urllib.error  # 지연 import — top-level 의존 늘리지 않음
    import urllib.parse
    import urllib.request

    data = urllib.parse.urlencode({"token": token}).encode()
    req = urllib.request.Request(
        _REVOKE_URL,
        data=data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status in (200, 204)
    except urllib.error.HTTPError as e:
        # 400 = invalid_token (이미 만료/revoke). 그 외 4xx 도 결과적으로 무효 상태.
        return e.code in (400, 401)
    except urllib.error.URLError:
        return False
