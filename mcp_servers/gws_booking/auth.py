"""Calendar + Workspace Directory 자격증명 — backend 토큰 클라이언트 위에
service-specific scope 만 얹는다."""
from __future__ import annotations

from gws_common import GWSTokenError, credentials_for, google_service_for

SCOPES = [
    "https://www.googleapis.com/auth/calendar",
    "https://www.googleapis.com/auth/admin.directory.resource.calendar.readonly",
]

__all__ = [
    "GWSTokenError",
    "SCOPES",
    "calendar_service_for_user",
    "directory_service_for_user",
    "load_credentials_for_user",
]


def load_credentials_for_user(user_id: int):
    return credentials_for(user_id, SCOPES)


def calendar_service_for_user(user_id: int):
    return google_service_for(user_id, api="calendar", version="v3", scopes=SCOPES)


def directory_service_for_user(user_id: int):
    return google_service_for(user_id, api="admin", version="directory_v1", scopes=SCOPES)
