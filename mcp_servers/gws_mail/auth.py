"""OAuth 2.0 setup for Gmail.

scope:
    gmail.modify — 읽기 + 쓰기 + 발송 + 라벨 + 휴지통.
    (영구 삭제는 gmail.delete 가 추가로 필요하지만, 우리 도구는 trash 만 노출.)

Run once interactively:

    uv run python auth.py

→ 브라우저 동의 → `token.json` 생성. gws_booking / gws_drive 와 별도 토큰.
같은 credentials.json (OAuth client) 재사용 가능.
"""
from __future__ import annotations

from pathlib import Path

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build

HERE = Path(__file__).parent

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


SCOPES = [
    "https://www.googleapis.com/auth/gmail.modify",
]


def load_credentials() -> Credentials:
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
            "OAuth client ID → Desktop app 으로 받아서 둘 중 한 이름으로 저장."
        )

    flow = InstalledAppFlow.from_client_secrets_file(str(client_secret), SCOPES)
    creds = flow.run_local_server(port=0)
    TOKEN.write_text(creds.to_json())
    return creds


def gmail_service():
    return build("gmail", "v1", credentials=load_credentials(), cache_discovery=False)


if __name__ == "__main__":
    creds = load_credentials()
    print("OAuth 인증 성공.")
    print(f"  scopes: {creds.scopes}")
    print(f"  token saved at: {TOKEN}")
