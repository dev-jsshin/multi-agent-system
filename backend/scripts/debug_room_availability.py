"""room_availability 진단 — backend creds 로 Google API 직접 호출.

scheduler 가 회의실 가용성 답을 이상하게 줄 때, 실제 Google freebusy 데이터와
우리 도구 로직 (clip + free/busy 분류) 결과를 backend 환경에서 한 번에 확인.

사용: cd backend && PYTHONPATH=$PWD uv run python scripts/debug_room_availability.py
"""
from __future__ import annotations

import asyncio
import json
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

load_dotenv(dotenv_path=Path(__file__).resolve().parents[1] / ".env")

from app.auth.gws import get_active_credentials  # noqa: E402
from app.db import close_pool, init_pool  # noqa: E402

KST = ZoneInfo("Asia/Seoul")


def gget(url, tok):
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {tok}"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


def gpost(url, tok, body):
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


def parse(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


async def main():
    await init_pool()
    creds = await get_active_credentials(user_id=1, service="booking")
    tok = creds.token

    rooms = gget(
        "https://admin.googleapis.com/admin/directory/v1/customer/my_customer/resources/calendars?maxResults=500",
        tok,
    )
    items = [r for r in rooms.get("items", []) if (r.get("buildingId") or "").lower() == "hist_06"]
    print(f"hist_06 rooms: {len(items)}")

    win_s = parse("2026-05-13T17:00:00+09:00")
    win_e = parse("2026-05-13T18:00:00+09:00")

    emails = [r["resourceEmail"] for r in items]
    fb = gpost(
        "https://www.googleapis.com/calendar/v3/freeBusy",
        tok,
        {
            "timeMin": win_s.isoformat(),
            "timeMax": win_e.isoformat(),
            "items": [{"id": e} for e in emails],
        },
    )
    fb_by = {
        k: [(parse(b["start"]), parse(b["end"])) for b in (v.get("busy") or [])]
        for k, v in (fb.get("calendars") or {}).items()
    }

    # room_availability 의 새 clipping 로직 동일 흉내
    print("\n=== room_availability 결과 (clipping 적용) ===")
    for r in items:
        email = r["resourceEmail"]
        name = r["resourceName"]
        raw = fb_by.get(email, [])
        clipped = []
        for b_s, b_e in raw:
            if b_e <= win_s or b_s >= win_e:
                continue
            clipped.append((max(b_s, win_s), min(b_e, win_e)))
        free = len(clipped) == 0
        marker = "🟢" if free else "🔴"
        if clipped:
            busy_str = ", ".join(
                f"{s.astimezone(KST).strftime('%H:%M')}-{e.astimezone(KST).strftime('%H:%M')}"
                for s, e in clipped
            )
            print(f"  {marker} {name:20s}  free={free}  busy=[{busy_str}]")
        else:
            print(f"  {marker} {name:20s}  free={free}")

    await close_pool()


asyncio.run(main())
