"""사용자별 GWS 자격증명 — backend 의 /auth/gws/internal/token 에서 받아온다.

backend 가 spawn 한 환경에서만 동작:
    GWS_BACKEND_URL     기본 http://localhost:8000
    GWS_INTERNAL_TOKEN  backend 부여 (X-Internal-Token 헤더)
    GWS_SERVICE         "mail" | "drive" | "booking" — 각 MCP 서버의 식별자
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from typing import Sequence

from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build


class GWSTokenError(RuntimeError):
    """backend 에서 토큰을 받지 못했을 때. 사용자가 인증 센터에서 해당 service 를
    아직 연결하지 않은 경우가 가장 흔하다."""


def _config() -> tuple[str, str, str]:
    backend = os.environ.get("GWS_BACKEND_URL", "http://localhost:8000").rstrip("/")
    token = os.environ.get("GWS_INTERNAL_TOKEN", "")
    service = os.environ.get("GWS_SERVICE", "")
    if not service:
        raise GWSTokenError("GWS_SERVICE env not set — MCP server must be spawned by backend.")
    return backend, token, service


def _fetch_token(user_id: int) -> dict:
    backend, internal_token, service = _config()
    qs = urllib.parse.urlencode({"user_id": user_id, "service": service})
    url = f"{backend}/auth/gws/internal/token?{qs}"
    req = urllib.request.Request(
        url,
        headers={"X-Internal-Token": internal_token, "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace") if e.fp else ""
        if e.code == 404:
            raise GWSTokenError(
                f"사용자 {user_id} 는 아직 '{service}' 서비스를 인증 센터에서 "
                "연결하지 않았습니다. /auth-center 에서 먼저 진행하세요."
            ) from e
        raise GWSTokenError(
            f"backend 토큰 호출 실패: HTTP {e.code} — {body[:200]}"
        ) from e
    except urllib.error.URLError as e:
        raise GWSTokenError(
            f"backend ({backend}) 에 닿을 수 없습니다: {e.reason}"
        ) from e


def credentials_for(user_id: int, scopes: Sequence[str]) -> Credentials:
    data = _fetch_token(user_id)
    return Credentials(token=data["access_token"], scopes=list(scopes))


def google_service_for(
    user_id: int,
    *,
    api: str,
    version: str,
    scopes: Sequence[str],
):
    """`build(api, version, credentials=..., cache_discovery=False)` 의 helper."""
    return build(
        api,
        version,
        credentials=credentials_for(user_id, scopes),
        cache_discovery=False,
    )
