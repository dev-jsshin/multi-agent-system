"""Google Calendar + Workspace 회의실 booking MCP 서버.

노출 도구:
    list_rooms             — workspace 회의실 목록 (capacity / 필터)
    list_upcoming_meetings — 다가오는 일정
    get_meeting            — 특정 일정 상세
    find_free_slot         — 참석자/회의실 모두 비어있는 슬롯
    create_meeting         — 일정 생성 (참석자 + 회의실)
    update_meeting         — 일정 수정 (참석자 추가/제거, 시간/회의실 변경)
    cancel_meeting         — 일정 취소

실행:
    uv sync
    # 처음 한 번 — 브라우저로 OAuth
    uv run python auth.py
    # 검증 — MCP Inspector
    uv run mcp dev server.py
    # 플랫폼이 spawn 하는 stdio 모드 (직접 실행할 일은 없음)
    uv run python server.py
"""
from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

from auth import calendar_service_for_user, directory_service_for_user

load_dotenv()

mcp = FastMCP("gws-booking")

DEFAULT_TZ = ZoneInfo(os.environ.get("CALENDAR_TIMEZONE", "Asia/Seoul"))

# 사용자가 일정 요청에 사무실/건물 명시를 자주 빠뜨려서, 다른 지점 회의실이
# 잡히는 사고가 잦음. 운영 시 GWS_BUILDING 을 사내 기본 건물 ID 로 박아두면
# list_rooms 가 항상 그 건물만 반환하고, LLM 은 "잘못된 사무실" 옵션 자체를
# 보지 않음. 다른 사무실까지 봐야 할 때는 query 인자로 명시 우회.
DEFAULT_BUILDING = (os.environ.get("GWS_BUILDING") or "").strip() or None


def _log(msg: str) -> None:
    print(f"[gws_booking] {msg}", file=sys.stderr, flush=True)


def _parse_time(s: str) -> datetime:
    """RFC3339 / ISO-8601 timestamp → tz-aware datetime.

    Naive 시각이 들어오면 DEFAULT_TZ 를 가정. "Z" 접미사도 처리.
    """
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=DEFAULT_TZ)
    return dt


def _event_to_dict(e: dict[str, Any]) -> dict[str, Any]:
    """Google Calendar Event → LLM 이 다루기 쉬운 평탄한 dict."""
    return {
        "id": e.get("id"),
        "summary": e.get("summary"),
        "description": e.get("description"),
        "start": (e.get("start") or {}).get("dateTime") or (e.get("start") or {}).get("date"),
        "end": (e.get("end") or {}).get("dateTime") or (e.get("end") or {}).get("date"),
        "location": e.get("location"),
        "attendees": [
            {
                "email": a.get("email"),
                "response": a.get("responseStatus"),
                "resource": a.get("resource", False),
            }
            for a in (e.get("attendees") or [])
        ],
        "organizer": (e.get("organizer") or {}).get("email"),
        "html_link": e.get("htmlLink"),
        "status": e.get("status"),
    }


def _rooms_from_env() -> list[dict[str, Any]]:
    """ROOM_CALENDARS env (수동 fallback) 을 파싱."""
    raw = os.environ.get("ROOM_CALENDARS", "").strip()
    if not raw:
        return []
    out = []
    for line in raw.split(","):
        line = line.strip()
        if not line:
            continue
        if "<" in line and ">" in line:
            name = line.split("<", 1)[0].strip()
            email = line.split("<", 1)[1].rstrip(">").strip()
        else:
            name = email = line
        out.append(
            {
                "resourceEmail": email,
                "resourceName": name,
                "capacity": None,
                "buildingId": None,
                "floorName": None,
                "userVisibleDescription": "manual entry via ROOM_CALENDARS",
            }
        )
    return out


# ─────────── tools ───────────


@mcp.tool()
def list_rooms(
    user_id: int,
    min_capacity: Optional[int] = None,
    query: Optional[str] = None,
    include_other_buildings: bool = False,
) -> list[dict[str, Any]]:
    """Workspace 의 회의실 (= Calendar Resources) 목록.

    Args:
        min_capacity: 정원 N 명 이상만 (None = 전체)
        query: 이름/건물/층/설명에 대소문자 무시 부분일치 (None = 전체)
        include_other_buildings: 기본 False. False 면 GWS_BUILDING env 가 지정한
            건물의 회의실만 반환 (env 미설정 시 전체). 다른 사무실까지 봐야 하는
            드문 경우에만 True — 평소엔 다른 지점 방이 검색에 섞이지 않도록.

    Returns:
        [{"id": "room-a@...", "name": "A동 4F-1", "capacity": 8, "building": "A",
          "floor": "4", "description": ...}, ...]

    동작:
        1) Admin SDK Directory API 로 시도 (workspace admin 권한 필요)
        2) 실패 시 ROOM_CALENDARS env 로 fallback
        3) 둘 다 없으면 명확한 에러
    """
    rooms_raw: list[dict[str, Any]]
    try:
        svc = directory_service_for_user(user_id)
        result = (
            svc.resources()
            .calendars()
            .list(customer="my_customer", maxResults=500)
            .execute()
        )
        rooms_raw = result.get("items", []) or []
        _log(f"list_rooms: Admin SDK 로 {len(rooms_raw)}개 발견")
    except Exception as e:  # noqa: BLE001
        rooms_raw = _rooms_from_env()
        if not rooms_raw:
            raise RuntimeError(
                f"회의실 목록 조회 실패 — Admin SDK 접근 불가 (에러: {e}).\n"
                "해결책 두 가지:\n"
                "  1) Workspace admin 이면 Admin SDK API 활성화 + OAuth scope 동의\n"
                "  2) admin 이 아니면 ROOM_CALENDARS env 에 회의실 이메일 수동 등록"
            ) from e
        _log(f"list_rooms: ROOM_CALENDARS fallback 로 {len(rooms_raw)}개")

    out: list[dict[str, Any]] = []
    for r in rooms_raw:
        cap = r.get("capacity")
        if min_capacity is not None and (cap or 0) < min_capacity:
            continue
        if (
            DEFAULT_BUILDING
            and not include_other_buildings
            and DEFAULT_BUILDING.lower() != str(r.get("buildingId") or "").lower()
        ):
            continue
        haystack = " ".join(
            str(r.get(k, ""))
            for k in ("resourceName", "buildingId", "floorName", "userVisibleDescription")
        ).lower()
        if query and query.lower() not in haystack:
            continue
        out.append(
            {
                "id": r.get("resourceEmail") or r.get("resourceId"),
                "name": r.get("resourceName"),
                "capacity": cap,
                "building": r.get("buildingId"),
                "floor": r.get("floorName"),
                "description": r.get("userVisibleDescription"),
            }
        )
    return out


@mcp.tool()
def list_upcoming_meetings(
    user_id: int,
    days: int = 7,
    calendar_id: str = "primary",
    max_results: int = 50,
) -> list[dict[str, Any]]:
    """다가오는 일정 N 일치 조회.

    Args:
        days: 지금부터 며칠치 (기본 7)
        calendar_id: 어느 캘린더 (기본 "primary" = 본인). 회의실 이메일을 넣으면 그 방의 일정.
        max_results: 최대 반환 건수 (기본 50, 최대 2500)
    """
    svc = calendar_service_for_user(user_id)
    now = datetime.now(timezone.utc)
    end = now + timedelta(days=days)
    events = (
        svc.events()
        .list(
            calendarId=calendar_id,
            timeMin=now.isoformat(),
            timeMax=end.isoformat(),
            singleEvents=True,
            orderBy="startTime",
            maxResults=max_results,
        )
        .execute()
    )
    return [_event_to_dict(e) for e in events.get("items", [])]


@mcp.tool()
def get_meeting(user_id: int, event_id: str, calendar_id: str = "primary") -> dict[str, Any]:
    """특정 일정의 상세 정보."""
    svc = calendar_service_for_user(user_id)
    e = svc.events().get(calendarId=calendar_id, eventId=event_id).execute()
    return _event_to_dict(e)


@mcp.tool()
def find_free_slot(
    user_id: int,
    attendees: list[str],
    duration_minutes: int,
    window_start: str,
    window_end: str,
) -> list[dict[str, str]]:
    """주어진 시간 창에서 참석자/회의실 모두 비어있는 슬롯을 찾습니다.

    Args:
        attendees: 참석자 + 회의실 이메일 (회의실도 attendee 로 취급)
        duration_minutes: 미팅 길이 (분)
        window_start: ISO 8601 시작 시각 (e.g., "2026-05-12T09:00:00+09:00")
        window_end: ISO 8601 끝 시각

    Returns:
        [{"start": ISO, "end": ISO}, ...] — 가용 슬롯 최대 10개, 빠른 순.
    """
    svc = calendar_service_for_user(user_id)
    start = _parse_time(window_start)
    end = _parse_time(window_end)
    result = (
        svc.freebusy()
        .query(
            body={
                "timeMin": start.isoformat(),
                "timeMax": end.isoformat(),
                "items": [{"id": a} for a in attendees],
            }
        )
        .execute()
    )

    # Merge all busy intervals from every attendee into one timeline.
    busy: list[tuple[datetime, datetime]] = []
    for cal in result.get("calendars", {}).values():
        for b in cal.get("busy", []):
            busy.append((_parse_time(b["start"]), _parse_time(b["end"])))
    busy.sort()

    # Sweep cursor forward, emit slots whenever the gap is >= duration.
    duration = timedelta(minutes=duration_minutes)
    free: list[dict[str, str]] = []
    cursor = start
    for b_start, b_end in busy:
        if b_start - cursor >= duration:
            free.append(
                {"start": cursor.isoformat(), "end": (cursor + duration).isoformat()}
            )
            if len(free) >= 10:
                return free
        cursor = max(cursor, b_end)
    if len(free) < 10 and end - cursor >= duration:
        free.append({"start": cursor.isoformat(), "end": (cursor + duration).isoformat()})
    return free


@mcp.tool()
def create_meeting(
    user_id: int,
    title: str,
    start_time: str,
    end_time: str,
    attendees: list[str],
    room: Optional[str] = None,
    description: Optional[str] = None,
    calendar_id: str = "primary",
    send_updates: str = "all",
) -> dict[str, Any]:
    """일정 생성. 회의실을 지정하면 자동으로 attendee 에 추가됩니다.

    Args:
        title: 미팅 제목
        start_time, end_time: ISO 8601 (timezone 생략 시 CALENDAR_TIMEZONE 가정)
        attendees: 참석자 이메일 목록
        room: 회의실 이메일 (선택)
        description: 본문 (선택)
        calendar_id: 어느 캘린더에 (기본 본인)
        send_updates: "all" (모두 알림) | "externalOnly" | "none"

    Returns:
        생성된 이벤트 상세 + html_link (Google Calendar 웹 링크)
    """
    svc = calendar_service_for_user(user_id)
    body: dict[str, Any] = {
        "summary": title,
        "start": {"dateTime": _parse_time(start_time).isoformat()},
        "end": {"dateTime": _parse_time(end_time).isoformat()},
        "attendees": [{"email": a} for a in attendees],
    }
    if room:
        body["attendees"].append({"email": room, "resource": True})
        body["location"] = room
    if description:
        body["description"] = description

    e = (
        svc.events()
        .insert(calendarId=calendar_id, body=body, sendUpdates=send_updates)
        .execute()
    )
    _log(f"created event {e['id']} — {title}")
    return _event_to_dict(e)


@mcp.tool()
def update_meeting(
    user_id: int,
    event_id: str,
    title: Optional[str] = None,
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    add_attendees: Optional[list[str]] = None,
    remove_attendees: Optional[list[str]] = None,
    set_room: Optional[str] = None,
    description: Optional[str] = None,
    calendar_id: str = "primary",
    send_updates: str = "all",
) -> dict[str, Any]:
    """기존 일정 수정. 전달된 필드만 변경 (나머지는 보존).

    set_room:
        - 이메일 문자열 → 그 회의실로 교체
        - 빈 문자열 ""    → 회의실 제거 (참석자만 유지)
        - None            → 회의실 그대로
    """
    svc = calendar_service_for_user(user_id)
    existing = svc.events().get(calendarId=calendar_id, eventId=event_id).execute()

    patch: dict[str, Any] = {}
    if title is not None:
        patch["summary"] = title
    if start_time is not None:
        patch["start"] = {"dateTime": _parse_time(start_time).isoformat()}
    if end_time is not None:
        patch["end"] = {"dateTime": _parse_time(end_time).isoformat()}
    if description is not None:
        patch["description"] = description

    if add_attendees or remove_attendees or set_room is not None:
        current = list(existing.get("attendees", []) or [])

        if remove_attendees:
            remove_set = {e.lower() for e in remove_attendees}
            current = [a for a in current if (a.get("email") or "").lower() not in remove_set]

        if add_attendees:
            existing_emails = {(a.get("email") or "").lower() for a in current}
            for email in add_attendees:
                if email.lower() not in existing_emails:
                    current.append({"email": email})

        if set_room is not None:
            # Drop any existing resource attendee, then optionally add new one.
            current = [a for a in current if not a.get("resource")]
            if set_room:
                current.append({"email": set_room, "resource": True})
                patch["location"] = set_room
            else:
                patch["location"] = None

        patch["attendees"] = current

    e = (
        svc.events()
        .patch(
            calendarId=calendar_id,
            eventId=event_id,
            body=patch,
            sendUpdates=send_updates,
        )
        .execute()
    )
    _log(f"updated event {event_id}")
    return _event_to_dict(e)


@mcp.tool()
def cancel_meeting(
    user_id: int,
    event_id: str,
    calendar_id: str = "primary",
    send_updates: str = "all",
) -> dict[str, str]:
    """일정 취소 (실제로는 Google Calendar 의 delete). 참석자에게 send_updates 정책대로 알림."""
    svc = calendar_service_for_user(user_id)
    svc.events().delete(
        calendarId=calendar_id, eventId=event_id, sendUpdates=send_updates
    ).execute()
    _log(f"cancelled event {event_id}")
    return {"status": "cancelled", "event_id": event_id}


if __name__ == "__main__":
    mcp.run()
