"""browser_automation MCP — backend Playwright 매니저로의 thin HTTP 릴레이.

langchain-mcp-adapters 0.1+ 가 매 tool call 마다 fresh subprocess 를 spawn 하기
때문에, 브라우저 세션 같은 stateful 자원은 backend 의 long-lived process 가
관리해야 한다 (`backend/app/rpa/browser_service.py`). 이 MCP 서버는 도구
인터페이스만 제공하고 실제 작업은 backend internal endpoint 로 위임.

호출 흐름:
    LLM → tool(screenshot) → MCP subprocess →
        POST backend /rpa/internal/browser/screenshot (X-Internal-Token) →
        Playwright 매니저 → page.screenshot() → 짧은 URL (image_url) 응답
        → LLM 이 markdown `![](image_url)` 로 인라인 → 사용자 브라우저가
        같은 origin (/api/rpa/screenshots/<token>) 으로 fetch.

user_id 는 backend wrapper (`app/mcp/gws_token_injector.py`) 가 ContextVar 에서
자동 주입하므로 LLM 에게는 노출되지 않는다.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any, Optional

from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

load_dotenv()

mcp = FastMCP("browser-automation")


def _backend_call(path: str, body: dict[str, Any]) -> dict[str, Any]:
    """backend internal endpoint POST 호출. 응답 JSON 그대로 반환.

    HTTP error → 도구 응답 dict 에 error 필드로 surface (LLM 이 보고 사용자에게
    안내). 네트워크 자체 실패면 RuntimeError 로 raise.
    """
    backend = os.environ.get("GWS_BACKEND_URL", "http://localhost:8000").rstrip("/")
    token = os.environ.get("GWS_INTERNAL_TOKEN", "")
    req = urllib.request.Request(
        f"{backend}{path}",
        data=json.dumps(body, ensure_ascii=False).encode(),
        headers={"X-Internal-Token": token, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        body_bytes = e.read() if e.fp else b""
        try:
            detail = json.loads(body_bytes).get("detail", body_bytes.decode())
        except Exception:  # noqa: BLE001
            detail = body_bytes.decode("utf-8", errors="replace")
        msg = f"HTTP {e.code}: {detail[:300]}"
        print(f"[browser_automation] {path} → {msg}", file=sys.stderr)
        raise RuntimeError(msg) from e
    except urllib.error.URLError as e:
        raise RuntimeError(f"backend 호출 실패: {e.reason}") from e


# ───────── tools — backend 로 위임 ─────────


@mcp.tool()
def start_session(
    user_id: int, url: str, headless: bool = True
) -> dict[str, Any]:
    """새 브라우저 세션 시작 + 초기 URL 이동.

    Args:
        url: 시작 URL (필수). 사용자 발화에 없으면 LLM 이 먼저 묻기.
        headless: 기본 True. 디버그 시 False (backend 가 GUI 띄움).

    Returns:
        {session_id, title, url}
    """
    return _backend_call(
        "/rpa/internal/browser/start-session",
        {"user_id": user_id, "url": url, "headless": headless},
    )


@mcp.tool()
def screenshot(user_id: int, session_id: str) -> dict[str, Any]:
    """현재 페이지 URL / title 조회 (이미지 데이터 반환 X).

    Returns:
        {url, title, note}

    의도: 사용자 화면은 우측 패널의 CDP screencast 라이브 프리뷰가 보여주므로
    LLM 이 markdown 에 이미지 박을 필요 없음. 이 도구는 페이지 전환 감지 / 현재
    상태 확인용. 사용자가 명시적으로 "이미지 첨부" 요청한 경우에도 박지 말 것.
    """
    return _backend_call(
        "/rpa/internal/browser/screenshot",
        {"user_id": user_id, "session_id": session_id},
    )


@mcp.tool()
def click_text(
    user_id: int, session_id: str, text: str, nth: int = 0
) -> dict[str, Any]:
    """텍스트 매칭 클릭 (button / link / 일반 텍스트). 가장 robust."""
    return _backend_call(
        "/rpa/internal/browser/click-text",
        {
            "user_id": user_id,
            "session_id": session_id,
            "text": text,
            "nth": nth,
        },
    )


@mcp.tool()
def click_at(
    user_id: int, session_id: str, x: int, y: int
) -> dict[str, Any]:
    """좌표 클릭 (click_text 실패 시 fallback)."""
    return _backend_call(
        "/rpa/internal/browser/click-at",
        {"user_id": user_id, "session_id": session_id, "x": x, "y": y},
    )


@mcp.tool()
def type_text(
    user_id: int,
    session_id: str,
    selector: str,
    value: str,
    is_password: bool = False,
) -> dict[str, Any]:
    """input/textarea 입력. is_password=True 면 스크립트엔 placeholder 저장."""
    return _backend_call(
        "/rpa/internal/browser/type-text",
        {
            "user_id": user_id,
            "session_id": session_id,
            "selector": selector,
            "value": value,
            "is_password": is_password,
        },
    )


@mcp.tool()
def navigate(user_id: int, session_id: str, url: str) -> dict[str, Any]:
    return _backend_call(
        "/rpa/internal/browser/navigate",
        {"user_id": user_id, "session_id": session_id, "url": url},
    )


@mcp.tool()
def wait_for(
    user_id: int, session_id: str, selector: str, timeout_ms: int = 5000
) -> dict[str, Any]:
    return _backend_call(
        "/rpa/internal/browser/wait-for",
        {
            "user_id": user_id,
            "session_id": session_id,
            "selector": selector,
            "timeout_ms": timeout_ms,
        },
    )


@mcp.tool()
def extract_text(
    user_id: int, session_id: str, selector: str
) -> dict[str, Any]:
    return _backend_call(
        "/rpa/internal/browser/extract-text",
        {"user_id": user_id, "session_id": session_id, "selector": selector},
    )


@mcp.tool()
def get_page_summary(user_id: int, session_id: str) -> dict[str, Any]:
    """페이지의 클릭 가능 요소 80개 dump (selector / 좌표 추론용)."""
    return _backend_call(
        "/rpa/internal/browser/page-summary",
        {"user_id": user_id, "session_id": session_id},
    )


@mcp.tool()
def close_session(user_id: int, session_id: str) -> dict[str, Any]:
    """세션 닫기."""
    return _backend_call(
        "/rpa/internal/browser/close-session",
        {"user_id": user_id, "session_id": session_id},
    )


@mcp.tool()
def save_rpa_script(
    user_id: int,
    session_id: str,
    name: str,
    description: Optional[str] = None,
) -> dict[str, Any]:
    """누적된 step 을 사용자 RPA 스크립트로 영속 저장 + 세션 close."""
    return _backend_call(
        "/rpa/internal/browser/save-script",
        {
            "user_id": user_id,
            "session_id": session_id,
            "name": name,
            "description": description,
        },
    )


# ───────── conversational edit — 기존 스크립트 수정 ─────────


@mcp.tool()
def read_script(user_id: int, script_id: int) -> dict[str, Any]:
    """기존 RPA 자동화 한 건의 현재 내용 조회.

    Args:
        script_id: 사용자가 수정 요청한 자동화의 ID.

    Returns:
        {id, name, description, steps, created_at, updated_at, ...}

    사용 시점: 사용자가 "X 자동화 수정해줘" 요청 → 가장 먼저 호출해 현재
    step 목록을 파악. 이후 사용자와 변경 사항을 합의하고 update_script 로 저장.
    """
    return _backend_call(
        "/rpa/internal/script/read",
        {"user_id": user_id, "script_id": script_id},
    )


@mcp.tool()
def update_script(
    user_id: int,
    script_id: int,
    name: Optional[str] = None,
    description: Optional[str] = None,
    steps: Optional[list[dict[str, Any]]] = None,
) -> dict[str, Any]:
    """저장된 RPA 자동화의 부분 갱신. None 인 필드는 미변경.

    Args:
        script_id: 수정 대상 ID
        name: 새 이름 (선택)
        description: 새 설명 (선택)
        steps: 새 step 배열 — 전체 교체 (선택). branch / 중첩 모두 지원.

    Returns:
        갱신된 메타 {id, name, description, step_count, updated_at, ...}

    Step schema (러너 + 시각 에디터와 동일):
        navigate    {action, url}
        click_text  {action, target, nth}
        click_at    {action, x, y}
        type        {action, selector, value, is_password}
        wait_for    {action, selector, timeout_ms}
        extract     {action, selector}
        branch      {action, if: {type: "visible"|"not_visible", selector}, then: [...], else: [...]}

    사용 시점: read_script 후 사용자와 합의된 변경분을 영속화할 때. 변경 후
    "저장됐어요" 한 줄 안내.
    """
    return _backend_call(
        "/rpa/internal/script/update",
        {
            "user_id": user_id,
            "script_id": script_id,
            "name": name,
            "description": description,
            "steps": steps,
        },
    )


if __name__ == "__main__":
    mcp.run()
