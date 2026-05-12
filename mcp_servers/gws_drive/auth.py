"""OAuth 2.0 setup for Google Drive (read + write + delete).

Run once interactively:

    uv run python auth.py

→ 브라우저가 열려서 권한 동의를 받고 `token.json` 을 저장합니다.

이후 서버가 spawn 될 때마다 토큰을 자동 로드하고, access token 만료 시
refresh_token 으로 갱신합니다 (refresh_token 은 만료 없음, revoke 까지 유효).

gws_booking 과 같은 OAuth client (credentials.json) 를 재사용해도 무방하지만
token.json 은 서비스별로 분리해 둡니다 (scope 가 다르고, 한 쪽이 revoke 되어도
다른 쪽이 계속 살아있어야 함).

파일:
    client_secret.json / credentials.json  — Google Cloud Console 에서 받은
        OAuth client. 둘 중 어느 이름이든 OK (둘 다 gitignored).
    token.json  — 첫 인증 후 저장되는 access/refresh token (gitignored)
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


# Drive 풀 스코프 — 파일 메타데이터 조회 + 휴지통 이동 + 영구 삭제까지 모두 필요.
# 더 좁은 scope (drive.file, drive.readonly) 로는 user 가 가진 임의의 파일을
# 삭제할 수 없음. 위험 행위이므로 agent prompt 측에서 명시적 동의를 강제.
SCOPES = [
    "https://www.googleapis.com/auth/drive",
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
            "OAuth client ID → Desktop app 으로 받아서 둘 중 한 이름으로 저장하세요. "
            "자세한 단계는 README 참고."
        )

    flow = InstalledAppFlow.from_client_secrets_file(str(client_secret), SCOPES)
    creds = flow.run_local_server(port=0)
    TOKEN.write_text(creds.to_json())
    return creds


def drive_service():
    """Lazy-init Drive v3 client. 호출될 때까지 토큰 검사 안 함."""
    return build("drive", "v3", credentials=load_credentials(), cache_discovery=False)


if __name__ == "__main__":
    creds = load_credentials()
    print("OAuth 인증 성공.")
    print(f"  scopes: {creds.scopes}")
    print(f"  token saved at: {TOKEN}")
