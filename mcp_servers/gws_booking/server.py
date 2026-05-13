"""Google Calendar + Workspace 회의실 booking MCP 서버.

노출 도구:
    list_rooms                 — workspace 회의실 목록
    list_upcoming_meetings     — 캘린더의 다가오는 일정 (primary 또는 회의실)
    get_meeting                — 특정 일정 상세
    room_availability          — 윈도우 안 각 회의실 busy/free 일괄 조회 + summary 텍스트
    find_earliest_meeting_slot — 본인 + 추가 참석자 + 회의실 모두 비는 가장 빠른 슬롯
    create_meeting             — 일정 생성
    update_meeting             — 일정 수정
    cancel_meeting             — 일정 취소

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
from datetime import datetime, time, timedelta, timezone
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

# `userVisibleDescription` 에 이 키워드가 하나라도 포함되면 list_rooms 에서 제외.
# 회의실로 등록되어 있긴 하나 일반 회의 용도가 아닌 자원 (예: '타스크룸' = 작업
# 공간, '교육장' = 강의 전용) 을 후보에서 빼서 LLM 이 불필요한 옵션을 보지 않도록.
# 쉼표로 여러 키워드 나열 가능. 비워두면 필터 없음.
DEFAULT_EXCLUDE_DESC = [
    k.strip()
    for k in (os.environ.get("GWS_ROOM_EXCLUDE_KEYWORDS") or "").split(",")
    if k.strip()
]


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
        # Google Admin Resource 의 카테고리 라벨은 `resourceType` 에 있다
        # (예: "회의실_소회의실2", "타스크룸(8)"). `userVisibleDescription` 은
        # 비어있는 자원이 많아 안정적인 키가 아니다. 두 필드 모두 매칭 텍스트에
        # 합쳐 키워드를 검색.
        category_text = (
            str(r.get("resourceType") or "")
            + " "
            + str(r.get("userVisibleDescription") or "")
        )
        # 운영 환경변수로 정의된 키워드에 매칭되는 자원은 제외 — '타스크룸', '교육장'
        # 같이 회의 후보로는 부적합한 카테고리. 단, 사용자가 query 로 그 키워드를
        # 직접 검색했으면 통과 (예: query="타스크룸").
        if DEFAULT_EXCLUDE_DESC and not (query and query in category_text):
            if any(kw in category_text for kw in DEFAULT_EXCLUDE_DESC):
                continue
        haystack = " ".join(
            str(r.get(k, ""))
            for k in (
                "resourceName",
                "buildingId",
                "floorName",
                "resourceType",
                "userVisibleDescription",
            )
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
                # resourceType 이 카테고리 (e.g. "회의실_소회의실2", "타스크룸(8)") 를
                # 담고 있어 사용자 답변 작성 시 더 의미 있음. userVisibleDescription
                # 은 fallback.
                "description": r.get("resourceType")
                or r.get("userVisibleDescription"),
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


def _freebusy_bulk(
    user_id: int,
    emails: list[str],
    window_start: datetime,
    window_end: datetime,
) -> dict[str, list[tuple[datetime, datetime]]]:
    """freebusy.query 를 50개 단위로 chunk 호출. 캘린더별 busy intervals 반환.

    Google Calendar freebusy.query 는 한 호출당 items 최대 50개라 회의실이
    많을 때 chunk 가 필요. 응답이 없는 (= 권한 없거나 존재 X) 캘린더는
    빈 list 로 채워서 호출 측이 KeyError 안 보게 함.
    """
    if not emails:
        return {}
    svc = calendar_service_for_user(user_id)
    out: dict[str, list[tuple[datetime, datetime]]] = {e: [] for e in emails}
    for i in range(0, len(emails), 50):
        chunk = emails[i : i + 50]
        result = (
            svc.freebusy()
            .query(
                body={
                    "timeMin": window_start.isoformat(),
                    "timeMax": window_end.isoformat(),
                    "items": [{"id": e} for e in chunk],
                }
            )
            .execute()
        )
        for email, cal in (result.get("calendars") or {}).items():
            out[email] = [
                (_parse_time(b["start"]), _parse_time(b["end"]))
                for b in (cal.get("busy") or [])
            ]
    return out


@mcp.tool()
def room_availability(
    user_id: int,
    window_start: Optional[str] = None,
    window_end: Optional[str] = None,
    rooms: Optional[list[str]] = None,
    min_capacity: Optional[int] = None,
    query: Optional[str] = None,
) -> dict[str, Any]:
    """주어진 시간 창에서 각 회의실의 가용 여부를 일괄 반환.

    Args:
        window_start, window_end: ISO 8601 시간 창 (KST). **반드시 사용자
            발화의 시각을 ISO 로 변환해 전달.** 누락 시 즉시 에러로 반환되어
            LLM 이 재시도하도록 유도. 예: "오후 5시" →
            window_start="2026-05-13T17:00:00+09:00",
            window_end="2026-05-13T18:00:00+09:00".
        rooms: 회의실 이메일 list. None/빈 list 면 list_rooms 로 자동 후보.
        min_capacity, query: rooms 가 None 일 때 list_rooms 에 그대로 전달.

    Returns:
        {
          "window":      {"start": ISO, "end": ISO},
          "free_rooms":  ["Earth (정원 6명)", ...],   ← 윈도우 전체가 빈 방
          "busy_rooms":  ["Neptune (정원 6명)", ...], ← 윈도우 안에 일정 있는 방
          "rooms":       [원본 entry list — 필요 시 상세 참조용]
        }
    """
    # `mcp.tool()` 가 MCP wire schema 를 만들 때 required 파라미터가 있으면
    # 일부 LLM (특히 gemini) 이 인자를 kwargs dict 로 감싸 보내는 사고가 있어,
    # 시그니처는 all-optional 로 두고 본문에서 명시 검증. 사용자에게 친절한
    # 메시지로 fallback 없음을 알려 LLM 이 다시 채워 호출하도록.
    if not window_start or not window_end:
        raise ValueError(
            "room_availability 는 window_start 와 window_end 가 반드시 필요. "
            "사용자 발화의 시각을 ISO 8601 (+09:00) 으로 변환해 두 인자에 채워 호출. "
            'e.g. window_start="2026-05-13T17:00:00+09:00", '
            'window_end="2026-05-13T18:00:00+09:00".'
        )
    start = _parse_time(window_start)
    end = _parse_time(window_end)

    if rooms:
        rooms_meta = [
            {
                "id": r,
                "name": r,
                "capacity": None,
                "building": None,
                "floor": None,
                "description": None,
            }
            for r in rooms
        ]
    else:
        rooms_meta = list_rooms(
            user_id=user_id, min_capacity=min_capacity, query=query
        )
    if not rooms_meta:
        return {
            "window": {"start": start.isoformat(), "end": end.isoformat()},
            "free_rooms": [],
            "busy_rooms": [],
            "rooms": [],
        }

    emails = [r["id"] for r in rooms_meta if r.get("id")]
    by_email = _freebusy_bulk(user_id, emails, start, end)

    rooms_out: list[dict[str, Any]] = []
    free_names: list[str] = []
    busy_names: list[str] = []
    for r in rooms_meta:
        raw = by_email.get(r["id"], [])
        # 윈도우 밖 인접 이벤트 (Google freebusy 가 가끔 같이 돌려줌) 는 무시.
        has_overlap = any(
            not (b_e <= start or b_s >= end) for b_s, b_e in raw
        )
        name = r.get("name") or r["id"]
        cap = r.get("capacity")
        label = f"{name} (정원 {cap}명)" if cap else name
        rooms_out.append(
            {
                "room": r["id"],
                "name": name,
                "capacity": cap,
                "building": r.get("building"),
                "free": not has_overlap,
            }
        )
        (free_names if not has_overlap else busy_names).append(label)

    # 시간은 응답 필드로 노출하지 않는다. busy 방의 자세한 일정은 사용자가
    # 따로 물으면 list_upcoming_meetings 로. (시간 숫자를 LLM 응답에 두면
    # gemini 계열이 fabricate 하는 사고가 반복됨.)
    return {
        "window": {"start": start.isoformat(), "end": end.isoformat()},
        "free_rooms": free_names,
        "busy_rooms": busy_names,
        "rooms": rooms_out,
    }


def _earliest_slot_in_workdays(
    busy: list[tuple[datetime, datetime]],
    window_start: datetime,
    window_end: datetime,
    duration: timedelta,
    workday_start_hour: int,
    workday_end_hour: int,
    skip_weekends: bool,
) -> Optional[tuple[datetime, datetime]]:
    """정렬되지 않아도 되는 busy 목록과 윈도우, 근무시간 제약 안에서
    duration 짜리 **가장 빠른** 빈 슬롯 한 개 반환. 없으면 None.

    날짜 단위로 쪼개 각 날의 근무시간 [h_start:00, h_end:00] 안에서만 슬롯을
    찾습니다. 점심 시간 등의 미세 제약은 v1 에서 다루지 않음.
    """
    busy_sorted = sorted(busy)
    cur_day = window_start.astimezone(DEFAULT_TZ).date()
    end_day = window_end.astimezone(DEFAULT_TZ).date()
    while cur_day <= end_day:
        if skip_weekends and cur_day.weekday() >= 5:
            cur_day += timedelta(days=1)
            continue
        day_start = datetime.combine(
            cur_day, time(workday_start_hour, 0), tzinfo=DEFAULT_TZ
        )
        day_end = datetime.combine(
            cur_day, time(workday_end_hour, 0), tzinfo=DEFAULT_TZ
        )
        seg_start = max(day_start, window_start)
        seg_end = min(day_end, window_end)
        if seg_end - seg_start < duration:
            cur_day += timedelta(days=1)
            continue
        # 이 segment 와 겹치는 busy 만 clip 해서 sweep
        day_busy = sorted(
            (max(b_s, seg_start), min(b_e, seg_end))
            for b_s, b_e in busy_sorted
            if b_e > seg_start and b_s < seg_end
        )
        cursor = seg_start
        for b_s, b_e in day_busy:
            if b_s - cursor >= duration:
                return cursor, cursor + duration
            if b_e > cursor:
                cursor = b_e
        if seg_end - cursor >= duration:
            return cursor, cursor + duration
        cur_day += timedelta(days=1)
    return None


@mcp.tool()
def find_earliest_meeting_slot(
    user_id: int,
    duration_minutes: int = 60,
    attendees: Optional[list[str]] = None,
    include_my_calendar: bool = True,
    min_capacity: Optional[int] = None,
    query: Optional[str] = None,
    search_from: Optional[str] = None,
    search_until: Optional[str] = None,
    workday_start_hour: int = 9,
    workday_end_hour: int = 18,
    skip_weekends: bool = True,
    top_k: int = 10,
) -> list[dict[str, Any]]:
    """**지금 이후 가장 빨리** 회의 가능한 (회의실, 시간대) 후보를 반환.

    "지금부터 가능한 가장 빠른 시간/방" 질문에 답하는 도구. 후보 회의실
    각각에 대해 (사용자 본인 + 추가 참석자 + 회의실) 일정을 모두 합쳐 첫 빈
    슬롯을 계산하고, 시작 시각이 빠른 순으로 top_k 개를 돌려줍니다. 가능한
    슬롯이 없는 방은 결과에서 빠짐.

    Args:
        duration_minutes: 미팅 길이 (분). 사용자가 "1시간" 이라 했으면 60,
            "30분" 이면 30. 명시 없으면 60 (기본).
        attendees: **추가** 참석자 이메일 list (요청자 본인은 넣지 말 것 —
            include_my_calendar 로 자동 반영). 회의실 이메일도 넣지 말 것 —
            회의실은 min_capacity / query 로 후보를 정한 다음 자동 합쳐짐.
        include_my_calendar: True (기본) 면 요청자 본인 primary 캘린더의 일정도
            제약에 포함. 즉 "내가 들어갈 회의" 가정. 본인이 attendee 가 아닌
            예약 (대리 예약 등) 일 때만 False.
        min_capacity, query: 회의실 후보 필터 (list_rooms 와 동일 의미)
        search_from: 검색 시작 시각 (ISO). None 이면 지금.
        search_until: 검색 종료 시각 (ISO). None 이면 search_from + 7일.
        workday_start_hour, workday_end_hour: 근무 시간 (KST, 24h).
            기본 09:00–18:00. 슬롯 전체가 이 범위 안에 들어가야 함.
        skip_weekends: 주말 (토/일) 제외. 기본 True.
        top_k: 반환 개수 상한.

    Returns:
        [{"room": "<email>", "name": ..., "capacity": ...,
          "start": ISO, "end": ISO}, ...] — start 빠른 순.
    """
    duration = timedelta(minutes=duration_minutes)
    start_dt = (
        _parse_time(search_from) if search_from else datetime.now(DEFAULT_TZ)
    )
    end_dt = (
        _parse_time(search_until)
        if search_until
        else start_dt + timedelta(days=7)
    )

    rooms_meta = list_rooms(user_id=user_id, min_capacity=min_capacity, query=query)
    if not rooms_meta:
        return []

    attendee_emails = list(attendees or [])
    room_emails = [r["id"] for r in rooms_meta if r.get("id")]
    # "primary" 는 Google API 에서 "이 access_token 의 주인" 의 캘린더. 사용자
    # 본인 일정 자동 포함은 이 한 줄로 처리됨. by_email dict 의 key 도 "primary"
    # 그대로 들어옴 — chunk 호출 결과를 그대로 사용.
    fb_items: list[str] = []
    if include_my_calendar:
        fb_items.append("primary")
    fb_items.extend(attendee_emails)
    fb_items.extend(room_emails)
    by_email = _freebusy_bulk(user_id, fb_items, start_dt, end_dt)

    attendee_busy: list[tuple[datetime, datetime]] = []
    if include_my_calendar:
        attendee_busy.extend(by_email.get("primary", []))
    for e in attendee_emails:
        attendee_busy.extend(by_email.get(e, []))

    candidates: list[dict[str, Any]] = []
    for r in rooms_meta:
        room_busy = by_email.get(r["id"], [])
        slot = _earliest_slot_in_workdays(
            attendee_busy + room_busy,
            start_dt,
            end_dt,
            duration,
            workday_start_hour,
            workday_end_hour,
            skip_weekends,
        )
        if slot is None:
            continue
        s, e_ = slot
        candidates.append(
            {
                "room": r["id"],
                "name": r.get("name"),
                "capacity": r.get("capacity"),
                "building": r.get("building"),
                "start": s.isoformat(),
                "end": e_.isoformat(),
            }
        )

    # start 빠른 순 정렬. 같은 시각이면 capacity 큰 방 → 이름 순으로. capacity 가
    # None 인 (수동 등록) 방은 0 으로 취급해 뒤로 미룬다. 정렬 tie 가 흔한 패턴
    # (회의실 10여 개가 모두 동일 시각부터 비는 경우 — 평일 오후) 이라 안정적인
    # secondary key 가 없으면 사용자가 원하는 큰 방이 top_k 에서 잘려나간다.
    candidates.sort(
        key=lambda c: (
            c["start"],
            -(c.get("capacity") or 0),
            c.get("name") or "",
        )
    )
    return candidates[:top_k]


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
