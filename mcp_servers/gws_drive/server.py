"""Google Drive 정리/검색 MCP 서버.

노출 도구:
    list_shared_drives    — 접근 가능한 공유 드라이브 목록 (ID 조회)
    list_files            — 다양한 필터 (이름/타입/수정시각/소유자/공유드라이브) 로 검색
    list_inactive_files   — N 일 이상 수정되지 않은 파일 (정리 후보)
    get_file              — 파일 메타데이터 상세
    trash_file            — 휴지통으로 이동 (복구 가능)
    restore_file          — 휴지통에서 꺼내기
    list_trashed          — 휴지통 안 파일 목록 (마이드라이브 or 특정 공유드라이브)
    delete_file           — 영구 삭제 (복구 불가, confirm=True 강제)
    empty_trash           — 휴지통 비우기 (영구, confirm=True 강제)

실행:
    uv sync
    # 처음 한 번 — 브라우저로 OAuth (Drive 풀 scope)
    uv run python auth.py
    # 검증 — MCP Inspector
    uv run mcp dev server.py
    # 플랫폼이 spawn 하는 stdio 모드 (직접 실행할 일은 없음)
    uv run python server.py

설계 노트:
    - 위험도 분리: trash_file / restore_file / list_trashed 는 안전 (휴지통은
      Drive 가 30 일 보관). delete_file / empty_trash 는 영구 — confirm=True
      를 도구 인자로 강제하고, agent prompt 에서도 사용자가 "영구 삭제 / 완전
      삭제" 같은 명시적 키워드를 쓸 때만 부르도록 가이드.
    - corpora / driveId 는 환경변수로 한 곳 (DRIVE_CORPORA / DRIVE_ID) 만
      바꾸면 공유 드라이브로 전환되도록 — 도구 인자에 일일이 안 받음.
"""
from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta
from typing import Any, Optional
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

from auth import drive_service_for_user

load_dotenv()

mcp = FastMCP("gws-drive")

DEFAULT_TZ = ZoneInfo(os.environ.get("DRIVE_TIMEZONE", "Asia/Seoul"))

# 검색 대상. "user" (기본, 본인이 owner/editor 인 항목) / "drive" (특정 공유
# 드라이브, DRIVE_ID 필요) / "allDrives" (전부) — 운영 시 한 번 박아두는 값.
_CORPORA = (os.environ.get("DRIVE_CORPORA") or "user").strip()
_DRIVE_ID = (os.environ.get("DRIVE_ID") or "").strip() or None

# Drive API 가 list 결과로 채워줬으면 하는 필드 — 한 번에 박아두면 LLM 이
# 받는 payload 가 작고 일관됨.
_LIST_FIELDS = (
    "nextPageToken, "
    "files(id, name, mimeType, modifiedTime, createdTime, size, owners(emailAddress), "
    "webViewLink, trashed, parents, shared)"
)
_GET_FIELDS = (
    "id, name, mimeType, modifiedTime, createdTime, size, owners(emailAddress), "
    "webViewLink, trashed, parents, shared, description"
)


def _log(msg: str) -> None:
    print(f"[gws_drive] {msg}", file=sys.stderr, flush=True)


def _now() -> datetime:
    return datetime.now(DEFAULT_TZ)


def _format_file(f: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": f.get("id"),
        "name": f.get("name"),
        "mime_type": f.get("mimeType"),
        "modified_time": f.get("modifiedTime"),
        "created_time": f.get("createdTime"),
        "size_bytes": int(f["size"]) if f.get("size") is not None else None,
        "owners": [o.get("emailAddress") for o in (f.get("owners") or [])],
        "web_link": f.get("webViewLink"),
        "trashed": f.get("trashed", False),
        "shared": f.get("shared", False),
        "parents": f.get("parents") or [],
        "description": f.get("description"),
    }


def _list_params(
    q_clauses: list[str],
    page_size: int,
    order_by: str,
    drive_id_override: Optional[str] = None,
) -> dict[str, Any]:
    """공통 list() 파라미터 — corpora / driveId 분기를 한 곳에.

    drive_id_override 가 들어오면 환경변수 DRIVE_CORPORA/DRIVE_ID 보다 우선.
    "이번 호출만 이 공유 드라이브" 같은 ad-hoc 요청을 위함.
    """
    use_all = drive_id_override or _CORPORA in ("drive", "allDrives")
    params: dict[str, Any] = {
        "q": " and ".join(q_clauses) if q_clauses else None,
        "pageSize": max(1, min(page_size, 1000)),
        "fields": _LIST_FIELDS,
        "orderBy": order_by,
        "supportsAllDrives": True,
        "includeItemsFromAllDrives": use_all,
    }
    if drive_id_override:
        params["corpora"] = "drive"
        params["driveId"] = drive_id_override
    elif _CORPORA == "drive" and _DRIVE_ID:
        params["corpora"] = "drive"
        params["driveId"] = _DRIVE_ID
    elif _CORPORA == "allDrives":
        params["corpora"] = "allDrives"
    # corpora=user (기본) 은 명시 안 해도 됨
    return {k: v for k, v in params.items() if v is not None}


# ─────────── tools ───────────


@mcp.tool()
def list_files(
    user_id: int,
    name_query: Optional[str] = None,
    mime_type: Optional[str] = None,
    modified_before: Optional[str] = None,
    modified_after: Optional[str] = None,
    owner_email: Optional[str] = None,
    drive_id: Optional[str] = None,
    include_trashed: bool = False,
    page_size: int = 50,
    order_by: str = "modifiedTime desc",
) -> list[dict[str, Any]]:
    """Drive 파일 목록 (다양한 필터).

    Args:
        name_query: 파일명 부분 일치 (case-insensitive). 예: "회의록"
        mime_type: 정확 일치. 예시:
            - "application/vnd.google-apps.document"     (Google Docs)
            - "application/vnd.google-apps.spreadsheet"  (Google Sheets)
            - "application/vnd.google-apps.folder"       (폴더)
            - "application/pdf"
        modified_before: ISO 8601 — 이 시각 이전 수정된 것만. 예: "2025-01-01T00:00:00+09:00"
        modified_after:  ISO 8601 — 이 시각 이후 수정된 것만.
        owner_email: 소유자 필터. 마이드라이브에서만 의미 있음 (공유 드라이브 파일은 owner 가 없음).
            - None (기본): 필터 없음 — 본인이 공유받은 파일까지 전부
            - "me": 본인이 소유한 파일만 (= 진짜 "내 파일")
            - "<email>": 특정 사람이 소유한 파일만 (예: 퇴사자 정리)
        drive_id: 공유 드라이브 ID. 지정하면 그 공유 드라이브 안에서만 검색.
            list_shared_drives() 로 ID 먼저 조회 → 여기 전달. 미지정 시 환경변수
            DRIVE_CORPORA 의 기본값 (= "user", 마이드라이브) 적용.
        include_trashed: True 면 휴지통도 포함 (기본 False)
        page_size: 최대 반환 건수 (기본 50, 최대 1000)
        order_by: 정렬 (기본 "modifiedTime desc". "name", "createdTime", "quotaBytesUsed" 등)
    """
    q: list[str] = []
    if not include_trashed:
        q.append("trashed = false")
    if name_query:
        # 특수문자 escape — Drive 의 q 문법은 single quote 만 이스케이프 필요
        escaped = name_query.replace("\\", "\\\\").replace("'", "\\'")
        q.append(f"name contains '{escaped}'")
    if mime_type:
        escaped = mime_type.replace("'", "\\'")
        q.append(f"mimeType = '{escaped}'")
    if modified_before:
        q.append(f"modifiedTime < '{modified_before}'")
    if modified_after:
        q.append(f"modifiedTime > '{modified_after}'")
    if owner_email:
        escaped = owner_email.replace("'", "\\'")
        q.append(f"'{escaped}' in owners")

    svc = drive_service_for_user(user_id)
    res = (
        svc.files()
        .list(**_list_params(q, page_size, order_by, drive_id_override=drive_id))
        .execute()
    )
    return [_format_file(f) for f in res.get("files", [])]


@mcp.tool()
def list_inactive_files(
    user_id: int,
    days: int,
    mime_type: Optional[str] = None,
    name_query: Optional[str] = None,
    owner_email: Optional[str] = None,
    drive_id: Optional[str] = None,
    page_size: int = 100,
) -> list[dict[str, Any]]:
    """N 일 동안 수정 안 된 파일 (= 정리 후보).

    list_files 의 편의 wrapper. modified_before 를 자동으로 (now - days) 로
    계산해 넣고, 오래된 순으로 정렬.

    Args:
        days: 며칠 동안 수정 없는 것 (예: 90 → 3 개월 전 이후 수정 없는 것)
        mime_type: 선택. 특정 타입만 (폴더 정리하려면
            "application/vnd.google-apps.folder")
        name_query: 선택. 이름 부분 일치
        owner_email: 선택. 소유자 필터. "me" = 본인 소유, "<email>" = 그 사람 소유.
            "내 파일 중에서 오래된 거" 라는 의도면 "me" 로.
        drive_id: 선택. 공유 드라이브 ID — 그 공유 드라이브 안에서만.
        page_size: 기본 100 (최대 1000)
    """
    if days < 1:
        raise ValueError("days 는 1 이상이어야 합니다.")
    cutoff = (_now() - timedelta(days=days)).isoformat()
    return list_files(
        user_id=user_id,
        name_query=name_query,
        mime_type=mime_type,
        modified_before=cutoff,
        owner_email=owner_email,
        drive_id=drive_id,
        include_trashed=False,
        page_size=page_size,
        order_by="modifiedTime asc",
    )


@mcp.tool()
def get_file(user_id: int, file_id: str) -> dict[str, Any]:
    """특정 파일의 메타데이터 상세."""
    svc = drive_service_for_user(user_id)
    f = (
        svc.files()
        .get(fileId=file_id, fields=_GET_FIELDS, supportsAllDrives=True)
        .execute()
    )
    return _format_file(f)


@mcp.tool()
def trash_file(user_id: int, file_id: str) -> dict[str, Any]:
    """파일을 휴지통으로 이동 (= 안전한 삭제). Drive 는 휴지통 항목을 30일 보관,
    그 사이 restore_file 로 복구 가능. 영구 삭제는 별도 delete_file 사용."""
    svc = drive_service_for_user(user_id)
    f = (
        svc.files()
        .update(
            fileId=file_id,
            body={"trashed": True},
            fields=_GET_FIELDS,
            supportsAllDrives=True,
        )
        .execute()
    )
    _log(f"trashed {file_id} — {f.get('name')}")
    return _format_file(f)


@mcp.tool()
def restore_file(user_id: int, file_id: str) -> dict[str, Any]:
    """휴지통에 있는 파일을 복구 (trashed=False)."""
    svc = drive_service_for_user(user_id)
    f = (
        svc.files()
        .update(
            fileId=file_id,
            body={"trashed": False},
            fields=_GET_FIELDS,
            supportsAllDrives=True,
        )
        .execute()
    )
    _log(f"restored {file_id} — {f.get('name')}")
    return _format_file(f)


@mcp.tool()
def list_trashed(
    user_id: int,
    drive_id: Optional[str] = None,
    page_size: int = 100,
) -> list[dict[str, Any]]:
    """휴지통 안의 파일 목록 (영구 삭제 / 일괄 복구 후보).

    Args:
        drive_id: 선택. 공유 드라이브 ID — 그 드라이브의 휴지통만. 미지정 시 마이드라이브.
        page_size: 기본 100
    """
    svc = drive_service_for_user(user_id)
    res = (
        svc.files()
        .list(
            **_list_params(
                ["trashed = true"], page_size, "modifiedTime desc",
                drive_id_override=drive_id,
            )
        )
        .execute()
    )
    return [_format_file(f) for f in res.get("files", [])]


@mcp.tool()
def list_shared_drives(user_id: int, page_size: int = 100) -> list[dict[str, Any]]:
    """본인이 접근 가능한 공유 드라이브 목록.

    공유 드라이브에서 작업하기 전에 먼저 이걸로 ID 를 조회하고,
    list_files / list_inactive_files / list_trashed 의 drive_id 인자에 전달.

    Returns:
        [{"id": "0AB...", "name": "팀 드라이브", "created_time": ISO, "hidden": bool}]
    """
    svc = drive_service_for_user(user_id)
    res = (
        svc.drives()
        .list(
            pageSize=max(1, min(page_size, 100)),
            fields="drives(id,name,createdTime,hidden)",
        )
        .execute()
    )
    return [
        {
            "id": d.get("id"),
            "name": d.get("name"),
            "created_time": d.get("createdTime"),
            "hidden": d.get("hidden", False),
        }
        for d in res.get("drives", [])
    ]


@mcp.tool()
def delete_file(user_id: int, file_id: str, confirm: bool = False) -> dict[str, str]:
    """파일을 **영구** 삭제 — 복구 불가. confirm=True 필수.

    사용자가 명시적으로 "영구 삭제 / 완전 삭제" 라고 했을 때만 호출하세요.
    그 외엔 항상 trash_file 우선.

    Args:
        file_id: Drive file id
        confirm: 영구 삭제 의도 확인. False 면 safety error.
    """
    if not confirm:
        raise ValueError(
            "delete_file 은 영구 삭제입니다. 사용자가 명시적으로 영구 삭제를 "
            "원할 때만 confirm=True 로 호출하세요. 평소엔 trash_file 사용."
        )
    svc = drive_service_for_user(user_id)
    svc.files().delete(fileId=file_id, supportsAllDrives=True).execute()
    _log(f"permanently deleted {file_id}")
    return {"status": "deleted_permanently", "file_id": file_id}


@mcp.tool()
def empty_trash(user_id: int, confirm: bool = False) -> dict[str, str]:
    """휴지통을 비웁니다 — 안에 있는 모든 파일이 **영구** 삭제됩니다.

    Args:
        confirm: 영구 삭제 의도 확인. False 면 safety error.
    """
    if not confirm:
        raise ValueError(
            "empty_trash 는 휴지통의 모든 파일을 영구 삭제합니다. "
            "사용자가 명시적으로 동의했을 때만 confirm=True 로 호출하세요."
        )
    svc = drive_service_for_user(user_id)
    svc.files().emptyTrash().execute()
    _log("emptied trash")
    return {"status": "trash_emptied"}


if __name__ == "__main__":
    mcp.run()
