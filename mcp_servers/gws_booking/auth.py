"""사용자별 Calendar/Directory 자격증명 — backend 의
/auth/gws/internal/token 에서 받아온다.

Stage 1 (mcp_servers/gws_*/token.json 단일 토큰) 의 잔재는 모두 제거되었다.
backend 가 spawn 한 환경 (env: GWS_BACKEND_URL / GWS_INTERNAL_TOKEN / GWS_SERVICE)
에서만 동작.

booking 서비스의 scope:
    - calendar         일정 CRUD
    - admin.directory.resource.calendar.readonly   회의실 리소스 카탈로그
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
    "https://www.googleapis.com/auth/calendar",
    "https://www.googleapis.com/auth/admin.directory.resource.calendar.readonly",
]

_BACKEND_URL = os.environ.get("GWS_BACKEND_URL", "http://localhost:8000").rstrip("/")
_INTERNAL_TOKEN = os.environ.get("GWS_INTERNAL_TOKEN", "")
_SERVICE = os.environ.get("GWS_SERVICE", "booking")


class GWSTokenError(RuntimeError):
    pass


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
                "연결하지 않았습니다. /auth-center 에서 먼저 진행하세요."
            ) from e
        raise GWSTokenError(
            f"backend 토큰 호출 실패: HTTP {e.code} — {body[:200]}"
        ) from e
    except urllib.error.URLError as e:
        raise GWSTokenError(
            f"backend ({_BACKEND_URL}) 에 닿을 수 없습니다: {e.reason}"
        ) from e


def load_credentials_for_user(user_id: int) -> Credentials:
    data = _fetch_token(user_id)
    return Credentials(token=data["access_token"], scopes=SCOPES)


def calendar_service_for_user(user_id: int):
    return build(
        "calendar",
        "v3",
        credentials=load_credentials_for_user(user_id),
        cache_discovery=False,
    )


def directory_service_for_user(user_id: int):
    return build(
        "admin",
        "directory_v1",
        credentials=load_credentials_for_user(user_id),
        cache_discovery=False,
    )
