"""사용자별 Gmail 자격증명 — backend 의 /auth/gws/internal/token 에서 받아온다.

Stage 1 (mcp_servers/gws_*/token.json 단일 토큰) 의 잔재는 모두 제거되었다.
이 모듈은 backend 에서 spawn 된 환경에서만 동작:
    - GWS_BACKEND_URL       backend 베이스 URL (기본 http://localhost:8000)
    - GWS_INTERNAL_TOKEN    backend 가 부여한 내부 토큰 (X-Internal-Token 헤더)
    - GWS_SERVICE           "mail"  (이 폴더 전용)

도구 호출 측은 user_id 만 알면 되고, 호출 시점마다 새 access_token 을 받아 사용.
backend 가 자체적으로 refresh 처리하므로 우리는 캐시하지 않는다 (만료 처리 단순화).
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request

from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

SCOPES = [
    "https://www.googleapis.com/auth/gmail.modify",
]

_BACKEND_URL = os.environ.get("GWS_BACKEND_URL", "http://localhost:8000").rstrip("/")
_INTERNAL_TOKEN = os.environ.get("GWS_INTERNAL_TOKEN", "")
_SERVICE = os.environ.get("GWS_SERVICE", "mail")


class GWSTokenError(RuntimeError):
    """backend 에서 토큰을 받지 못했을 때. 사용자가 인증 센터에서 mail 을 아직
    연결하지 않은 경우가 가장 흔함."""


def _fetch_token(user_id: int) -> dict:
    qs = urllib.parse.urlencode({"user_id": user_id, "service": _SERVICE})
    url = f"{_BACKEND_URL}/auth/gws/internal/token?{qs}"
    req = urllib.request.Request(
        url,
        headers={"X-Internal-Token": _INTERNAL_TOKEN, "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace") if e.fp else ""
        if e.code == 404:
            raise GWSTokenError(
                f"사용자 {user_id} 는 아직 '{_SERVICE}' 서비스를 인증 센터에서 "
                "연결하지 않았습니다. /auth-center 에서 Google → 메일 연결을 먼저 진행하세요."
            ) from e
        raise GWSTokenError(
            f"backend 토큰 호출 실패: HTTP {e.code} — {body[:200]}"
        ) from e
    except urllib.error.URLError as e:
        raise GWSTokenError(
            f"backend ({_BACKEND_URL}) 에 닿을 수 없습니다: {e.reason}"
        ) from e


def load_credentials_for_user(user_id: int) -> Credentials:
    """backend 의 최신 access_token 을 받아 google `Credentials` 객체로 포장.
    backend 측이 만료 임박이면 refresh 후 반환하므로 여기서는 그대로 사용."""
    data = _fetch_token(user_id)
    return Credentials(token=data["access_token"], scopes=SCOPES)


def gmail_service_for_user(user_id: int):
    return build(
        "gmail",
        "v1",
        credentials=load_credentials_for_user(user_id),
        cache_discovery=False,
    )
