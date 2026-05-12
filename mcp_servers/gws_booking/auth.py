"""OAuth 2.0 setup for Google Calendar + Workspace Admin SDK.

Run once interactively:

    uv run python auth.py

→ 브라우저가 열려서 권한 동의를 받고 `token.json` 을 저장합니다.

이후 서버가 spawn 될 때마다 토큰을 자동 로드하고, access token 만료 시
refresh_token 으로 갱신합니다 (refresh_token 은 만료 없음, revoke 까지 유효).

파일:
    client_secret.json / credentials.json  — Google Cloud Console 에서 받은
        OAuth client. 둘 중 어느 이름이든 OK (둘 다 gitignored). Google quickstart
        문서는 credentials.json 을 쓰고, console 기본 다운로드는
        client_secret_<id>.json 이라 둘 다 지원.
    token.json  — 첫 인증 후 저장되는 access/refresh token (gitignored)
"""
from __future__ import annotations

from pathlib import Path

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build

HERE = Path(__file__).parent

# Look for both common names. credentials.json takes precedence if both exist.
_CLIENT_SECRET_CANDIDATES = [
    HERE / "credentials.json",
    HERE / "client_secret.json",
]
TOKEN = HERE / "token.json"


def _resolve_client_secret() -> Path | None:
    for p in _CLIENT_SECRET_CANDIDATES:
        if p.exists():
            return p
    return None

# Scopes:
#   - calendar          : 본인 캘린더의 이벤트 + freebusy 전체 권한
#   - admin.directory.* : 회의실(resources) 목록 조회 (workspace admin 권한 필요)
#
# Admin 권한이 없으면 두 번째 scope 의 consent 가 거부되거나 호출 시 403.
# 그때는 `ROOM_CALENDARS` env 로 회의실 목록을 수동 등록해 fallback.
SCOPES = [
    "https://www.googleapis.com/auth/calendar",
    "https://www.googleapis.com/auth/admin.directory.resource.calendar.readonly",
]


def load_credentials() -> Credentials:
    """기존 token.json 을 로드하거나, 없으면 OAuth flow 를 실행해 새로 발급.

    flow 의 종류는 자동으로 결정:
      - token.json 있고 valid 면 즉시 반환
      - token.json 있고 만료됐지만 refresh_token 있으면 갱신
      - 둘 다 없으면 InstalledAppFlow 로 브라우저 띄움 (최초 1회만)
    """
    creds: Credentials | None = None

    if TOKEN.exists():
        creds = Credentials.from_authorized_user_file(str(TOKEN), SCOPES)

    if creds and creds.valid:
        return creds

    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
        TOKEN.write_text(creds.to_json())
        return creds

    client_secret = _resolve_client_secret()
    if client_secret is None:
        raise RuntimeError(
            f"OAuth client 자격증명이 없습니다 — 다음 중 한 위치에 파일이 있어야 합니다:\n"
            + "\n".join(f"  - {p}" for p in _CLIENT_SECRET_CANDIDATES)
            + "\nGoogle Cloud Console → APIs & Services → Credentials → "
            "OAuth client ID → Desktop app 으로 받아서 둘 중 한 이름으로 저장하세요. "
            "자세한 단계는 README 참고."
        )

    flow = InstalledAppFlow.from_client_secrets_file(str(client_secret), SCOPES)
    creds = flow.run_local_server(port=0)
    TOKEN.write_text(creds.to_json())
    return creds


def calendar_service():
    """Lazy-init Calendar v3 client. 호출될 때까지 토큰 검사 안 함."""
    return build("calendar", "v3", credentials=load_credentials(), cache_discovery=False)


def directory_service():
    """Lazy-init Admin SDK Directory client (회의실 목록 조회용)."""
    return build("admin", "directory_v1", credentials=load_credentials(), cache_discovery=False)


if __name__ == "__main__":
    creds = load_credentials()
    print("OAuth 인증 성공.")
    print(f"  scopes: {creds.scopes}")
    print(f"  token saved at: {TOKEN}")
