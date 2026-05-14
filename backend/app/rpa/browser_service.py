"""Backend-resident Playwright 세션 매니저.

배경:
    langchain-mcp-adapters 0.1+ 는 매 tool call 마다 MCP subprocess 를 fresh 로
    spawn 한다. 그래서 MCP 서버 안의 in-memory 세션 dict 는 매 호출마다 리셋
    되어 "세션을 찾을 수 없음" 에러. 브라우저 자동화 같은 stateful 도구는
    backend 의 long-lived process 안에서 세션을 관리해야 한다.

설계:
    - 단일 Playwright 인스턴스 (`_playwright`) 가 lazy 초기화, lifespan 동안 유지.
    - `_sessions: dict[(user_id, sid) → BrowserSession]` 으로 격리.
    - 모든 함수는 `(user_id, session_id)` 검증 후 동작.
    - idle 30분 초과 세션은 어느 함수 호출 시점에든 lazy GC.
    - 사용자가 명시 close 또는 backend shutdown 시 정리.

MCP 서버 (`mcp_servers/browser_automation`) 는 이 모듈의 함수를 직접 호출
하지 않고 backend 의 HTTP internal endpoint 를 호출. 그 핸들러
(`backend/app/api/rpa.py`) 가 이 모듈에 위임.
"""
from __future__ import annotations

import asyncio
import os
import re
import secrets
import time
from typing import Any

from playwright.async_api import (
    Browser,
    BrowserContext,
    Page,
    Playwright,
    async_playwright,
)

_IDLE_TIMEOUT = float(os.environ.get("RPA_SESSION_IDLE_TIMEOUT", "1800"))


class BrowserSessionError(RuntimeError):
    """세션을 찾을 수 없거나 (만료, 잘못된 owner) 액션 실패. 호출자가 404/400 으로 변환."""


class BrowserSession:
    __slots__ = ("browser", "context", "page", "steps", "created_at", "last_used")

    def __init__(self, browser: Browser, context: BrowserContext, page: Page):
        self.browser = browser
        self.context = context
        self.page = page
        self.steps: list[dict[str, Any]] = []
        self.created_at = time.time()
        self.last_used = self.created_at

    def touch(self) -> None:
        self.last_used = time.time()

    def record(self, **payload: Any) -> None:
        payload.setdefault("ts", time.time())
        self.steps.append(payload)
        self.touch()


_playwright: Playwright | None = None
_pw_lock = asyncio.Lock()
_sessions: dict[tuple[int, str], BrowserSession] = {}


async def startup_playwright() -> None:
    """Backend lifespan startup 에서 호출. Playwright 단일 인스턴스 가동."""
    global _playwright
    async with _pw_lock:
        if _playwright is None:
            _playwright = await async_playwright().start()


async def shutdown_playwright() -> None:
    """Backend lifespan shutdown 에서 호출. 모든 세션 + Playwright 종료."""
    global _playwright
    for key in list(_sessions.keys()):
        s = _sessions.pop(key, None)
        if s is None:
            continue
        try:
            await s.context.close()
            await s.browser.close()
        except Exception:  # noqa: BLE001
            pass
    if _playwright is not None:
        try:
            await _playwright.stop()
        except Exception:  # noqa: BLE001
            pass
        _playwright = None


async def _ensure_playwright() -> Playwright:
    """lazy 초기화. lifespan startup 이 호출했더라도 안전 (멱등)."""
    global _playwright
    async with _pw_lock:
        if _playwright is None:
            _playwright = await async_playwright().start()
    return _playwright


async def _gc_idle() -> None:
    now = time.time()
    stale = [key for key, s in _sessions.items() if now - s.last_used > _IDLE_TIMEOUT]
    for key in stale:
        s = _sessions.pop(key, None)
        if s is None:
            continue
        try:
            await s.context.close()
            await s.browser.close()
        except Exception:  # noqa: BLE001
            pass


def _get(user_id: int, session_id: str) -> BrowserSession:
    s = _sessions.get((user_id, session_id))
    if s is None:
        raise BrowserSessionError(
            f"세션 {session_id!r} 을 찾을 수 없습니다 (만료됐거나 잘못된 소유자)."
        )
    s.touch()
    return s


# ───────── 액션 ─────────


async def start_session(user_id: int, url: str, headless: bool = True) -> dict[str, Any]:
    await _gc_idle()
    pw = await _ensure_playwright()
    browser = await pw.chromium.launch(headless=headless)
    # viewport 를 1280x720 으로 잡아 스크린샷 크기를 풀 HD (1920x1080) 대비 ~60% 축소.
    # 다음 단계의 JPEG 70 quality 와 합쳐 PNG full-HD 대비 token 비용 ~10x ↓.
    context = await browser.new_context(viewport={"width": 1280, "height": 720})
    page = await context.new_page()
    await page.goto(url, wait_until="domcontentloaded", timeout=20000)
    sid = secrets.token_urlsafe(12)
    s = BrowserSession(browser, context, page)
    s.record(action="navigate", url=url)
    _sessions[(user_id, sid)] = s
    return {"session_id": sid, "title": await page.title(), "url": page.url}


async def screenshot(user_id: int, session_id: str) -> dict[str, Any]:
    """현재 페이지 상태 조회 — URL / title 만 반환.

    의도적으로 image URL/data 를 LLM 에게 돌려주지 않는다. 사용자 화면은 우측
    패널의 CDP screencast 라이브 프리뷰가 담당 (`/api/rpa/streams/current`).
    예전엔 `image_url` 을 돌려줬는데 LLM 이 매 액션마다 markdown 에 박아
    토큰을 낭비 + 채팅 히스토리 깨짐 + 라이브 스트림과 중복 → 필드 자체를
    제거해 LLM 이 박을 수단을 원천 차단.

    그래도 도구를 남겨두는 이유: LLM 이 "현재 페이지 확인" 의미로 호출할 수
    있고, url/title 변화로 페이지 전환 감지에 사용 가능.
    """
    await _gc_idle()
    s = _get(user_id, session_id)
    return {
        "url": s.page.url,
        "title": await s.page.title(),
        "note": "스크린샷은 사용자 라이브 프리뷰에서 실시간으로 보이므로 별도 첨부 불필요.",
    }


async def click_text(
    user_id: int, session_id: str, text: str, nth: int = 0
) -> dict[str, Any]:
    """텍스트 매칭 클릭 — 여러 전략을 순차로 시도해 강건성 확보.

    실수 두 가지 회피:
        (a) 공백·구두점에 엄격해서 1바이트 차이로 매칭 실패
        (b) 시각적으로 숨겨진 a11y 요소 (e.g. `<legend class="blind">`) 를 잡아서
            클릭 시 viewport 스크롤 불가 → timeout

    시도 순서:
        1. ARIA role + accessible name (button / link / tab / menuitem) — 가장 정확,
           숨겨진 `<legend>` 같은 비-interactive 요소 자동 배제
        2. 공백 무시 정규식 (\\s* 허용) 으로 role 재시도
        3. 가시 (visible) 텍스트 substring — hidden 매치 제거
        4. 같은 정규식으로 가시 텍스트 재시도

    각 후보에서 visible filter 통과한 첫 요소를 클릭. 모두 실패해야 에러.
    """
    await _gc_idle()
    s = _get(user_id, session_id)

    # 공백 무시 정규식 — "A B  C" → /A\s*B\s*C/i
    tokens = [t for t in re.split(r"\s+", text.strip()) if t]
    fuzzy_src = r"\s*".join(re.escape(t) for t in tokens) if tokens else re.escape(text)
    fuzzy = re.compile(fuzzy_src, re.IGNORECASE)

    roles = ("button", "link", "tab", "menuitem")
    # role 기반은 ARIA semantic 이라 `:visible` 없이도 일반적으로 안전.
    # 텍스트 기반은 `.locator(":visible")` 필터로 hidden 요소 (display:none /
    # visibility:hidden / 0 크기) 를 제거.
    candidates = [
        *(s.page.get_by_role(r, name=text) for r in roles),
        *(s.page.get_by_role(r, name=fuzzy) for r in roles),
        s.page.get_by_text(text, exact=False).locator("visible=true"),
        s.page.get_by_text(fuzzy).locator("visible=true"),
    ]

    chosen = None
    for cand in candidates:
        loc = cand.nth(nth)
        if await loc.count() > 0:
            chosen = loc
            break

    if chosen is None:
        raise BrowserSessionError(
            f"'{text}' 텍스트를 페이지에서 찾을 수 없습니다 "
            "(공백·구두점 차이 또는 숨겨진 요소). get_page_summary 로 후보 확인 후 "
            "click_at 으로 좌표 시도하세요."
        )

    await chosen.click(timeout=8000)
    try:
        await s.page.wait_for_load_state("domcontentloaded", timeout=8000)
    except Exception:  # noqa: BLE001
        pass
    s.record(action="click_text", target=text, nth=nth)
    return {"ok": True, "url": s.page.url, "title": await s.page.title()}


async def click_at(
    user_id: int, session_id: str, x: int, y: int
) -> dict[str, Any]:
    await _gc_idle()
    s = _get(user_id, session_id)
    await s.page.mouse.click(x, y)
    try:
        await s.page.wait_for_load_state("domcontentloaded", timeout=8000)
    except Exception:  # noqa: BLE001
        pass
    s.record(action="click_at", x=x, y=y)
    return {"ok": True, "url": s.page.url}


async def type_text(
    user_id: int,
    session_id: str,
    selector: str,
    value: str,
    is_password: bool = False,
) -> dict[str, Any]:
    """input 에 텍스트 채우기. trailing newline 은 자동 trim.

    LLM 이 검색을 한 번에 끝내려고 `"면목동 날씨\\n"` 식으로 endline 을 끼워넣는
    경우가 있는데, Playwright `fill()` 은 그대로 채워넣어 literal newline 이 박힘
    (검색어가 "면목동 날씨↵" 처럼 보이거나 검증 실패). 검색 완료는 별도 액션
    (click_text 등) 으로 분리하라는 의미로 trailing whitespace + newline 만 제거.
    내부 newline (multi-line textarea 입력) 은 보존.
    """
    await _gc_idle()
    s = _get(user_id, session_id)
    cleaned = value.rstrip("\r\n\t ")
    await s.page.fill(selector, cleaned, timeout=8000)
    stored = "<<USER_INPUT>>" if is_password else cleaned
    s.record(action="type", selector=selector, value=stored, is_password=is_password)
    return {"ok": True}


async def navigate(user_id: int, session_id: str, url: str) -> dict[str, Any]:
    await _gc_idle()
    s = _get(user_id, session_id)
    await s.page.goto(url, wait_until="domcontentloaded", timeout=20000)
    s.record(action="navigate", url=url)
    return {"ok": True, "url": s.page.url, "title": await s.page.title()}


async def wait_for(
    user_id: int, session_id: str, selector: str, timeout_ms: int = 5000
) -> dict[str, Any]:
    await _gc_idle()
    s = _get(user_id, session_id)
    await s.page.wait_for_selector(selector, timeout=timeout_ms)
    s.record(action="wait_for", selector=selector, timeout_ms=timeout_ms)
    return {"ok": True}


async def extract_text(
    user_id: int,
    session_id: str,
    selector: str,
    save_as: str | None = None,
) -> dict[str, Any]:
    """선택자 매칭 → inner_text 반환. `save_as` 가 있으면 step record 에 변수명
    저장 → 같은 스크립트의 후속 `append_row` 가 그 키로 값을 참조.

    디자이너 시점에서는 변수 dict 가 아직 의미 없음 (1회성 추출). 러너 실행 시
    runner/executor.py 가 context dict 에 추출값을 저장 → append_row 가 사용.
    """
    await _gc_idle()
    s = _get(user_id, session_id)
    locator = s.page.locator(selector).first
    if await locator.count() == 0:
        raise BrowserSessionError(f"'{selector}' 선택자 매칭 X")
    text = await locator.inner_text()
    record: dict[str, Any] = {"action": "extract", "selector": selector}
    if save_as:
        record["save_as"] = save_as
    s.record(**record)
    return {"text": text, "saved_as": save_as}


async def append_row(
    user_id: int,
    session_id: str,
    file: str,
    columns: list[str],
    format: str | None = None,
    auto_timestamp: bool = True,
) -> dict[str, Any]:
    """누적 extract 값을 CSV/JSONL 한 줄로 append 하는 step 을 기록.

    이 도구는 디자이너 세션에서 실제로 파일을 쓰지 않는다 (사용자 PC 가 아니라
    backend 라 파일 위치도 다름). 단지 step 을 누적 → 사용자가 RPA Runner 로
    재생할 때 runner/executor.py 의 _append_row 가 사용자 PC 에 기록.

    Args:
        file: 절대 또는 ~ 시작 경로 (e.g. "~/rpa-data/weather.csv").
        columns: 행에 들어갈 컬럼 이름 (extract 의 save_as 와 매칭).
        format: "csv" | "jsonl". 미지정 시 확장자로 추론.
        auto_timestamp: True 면 columns 에 "timestamp" 가 있을 때 자동으로 ISO
            8601 현재 시각 채움 (별도 extract 불필요).
    """
    await _gc_idle()
    s = _get(user_id, session_id)
    if not file.strip():
        raise BrowserSessionError("append_row: file 경로가 비어있음")
    if not isinstance(columns, list) or not columns:
        raise BrowserSessionError("append_row: columns 배열이 비어있음")
    record: dict[str, Any] = {
        "action": "append_row",
        "file": file,
        "columns": [str(c) for c in columns],
        "auto_timestamp": bool(auto_timestamp),
    }
    if format:
        record["format"] = format
    s.record(**record)
    return {
        "ok": True,
        "note": (
            f"러너가 실행될 때마다 {file} 에 한 줄씩 append 됩니다. "
            f"컬럼: {', '.join(record['columns'])}"
        ),
    }


async def get_page_summary(
    user_id: int, session_id: str
) -> dict[str, Any]:
    await _gc_idle()
    s = _get(user_id, session_id)
    elements = await s.page.evaluate(
        """() => {
            const out = [];
            const els = document.querySelectorAll(
                'a, button, input, textarea, select, [role="button"], [role="link"]'
            );
            for (let i = 0; i < Math.min(els.length, 80); i++) {
                const e = els[i];
                const rect = e.getBoundingClientRect();
                out.push({
                    tag: e.tagName.toLowerCase(),
                    text: (e.innerText || e.value || e.placeholder || '').slice(0, 80),
                    type: e.type || null,
                    href: e.href || null,
                    id: e.id || null,
                    name: e.name || null,
                    x: Math.round(rect.left + rect.width / 2),
                    y: Math.round(rect.top + rect.height / 2),
                });
            }
            return out;
        }"""
    )
    return {
        "url": s.page.url,
        "title": await s.page.title(),
        "elements": elements,
    }


async def close_session(user_id: int, session_id: str) -> dict[str, Any]:
    s = _sessions.pop((user_id, session_id), None)
    if s is None:
        return {"ok": False, "reason": "세션 이미 닫혔거나 존재 X"}
    try:
        await s.context.close()
        await s.browser.close()
    except Exception:  # noqa: BLE001
        pass
    return {"ok": True, "steps_recorded": len(s.steps)}


def get_session_steps(user_id: int, session_id: str) -> list[dict[str, Any]]:
    """save_rpa_script 가 사용. 세션 동작 안 건드림 (touch 만)."""
    s = _get(user_id, session_id)
    return list(s.steps)


def get_active_session(user_id: int) -> tuple[str, BrowserSession] | None:
    """해당 사용자의 가장 최근 활성 세션을 (session_id, BrowserSession) 으로 반환.

    라이브 스트림 endpoint 가 "현재 진행 중" 세션을 찾을 때 사용. RPA 디자이너가
    동시에 여러 세션을 띄우지 않는다는 전제 — 그래도 `last_used` 기준 가장 최근.
    """
    latest_key: tuple[int, str] | None = None
    latest_ts = -1.0
    for key, s in _sessions.items():
        uid, _ = key
        if uid != user_id:
            continue
        if s.last_used > latest_ts:
            latest_ts = s.last_used
            latest_key = key
    if latest_key is None:
        return None
    return latest_key[1], _sessions[latest_key]
