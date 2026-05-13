"""Gmail 자격증명 — backend 토큰 클라이언트 위에 service-specific scope 만 얹는다."""
from __future__ import annotations

from gws_common import GWSTokenError, credentials_for, google_service_for

SCOPES = [
    "https://www.googleapis.com/auth/gmail.modify",
]

__all__ = ["GWSTokenError", "SCOPES", "gmail_service_for_user", "load_credentials_for_user"]


def load_credentials_for_user(user_id: int):
    return credentials_for(user_id, SCOPES)


def gmail_service_for_user(user_id: int):
    return google_service_for(user_id, api="gmail", version="v1", scopes=SCOPES)
