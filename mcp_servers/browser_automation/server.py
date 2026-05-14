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
    user_id: int,
    session_id: str,
    selector: str,
    save_as: Optional[str] = None,
) -> dict[str, Any]:
    """선택자에 매칭되는 요소의 텍스트 추출.

    Args:
        selector: CSS 선택자.
        save_as: 변수명 (선택). 지정하면 러너 실행 시 추출값이 이 변수에
            저장되어 같은 스크립트의 후속 `append_row` 가 컬럼으로 사용 가능.
            예: extract(".temp", save_as="temp") → append_row(columns=["temp"])
            은 그 값을 한 줄로 기록.

    Returns:
        {text, saved_as}
    """
    return _backend_call(
        "/rpa/internal/browser/extract-text",
        {
            "user_id": user_id,
            "session_id": session_id,
            "selector": selector,
            "save_as": save_as,
        },
    )


@mcp.tool()
def append_row(
    user_id: int,
    session_id: str,
    file: str,
    columns: list[str],
    format: Optional[str] = None,
    auto_timestamp: bool = True,
) -> dict[str, Any]:
    """이전 extract 들에서 모은 값을 사용자 PC 의 CSV/JSONL 파일에 한 줄 append.

    데이터 누적용 액션 — 매일/매시간 cron 으로 같은 스크립트를 돌리면 한 파일에
    행이 계속 쌓임 (날씨 / 환율 / 가격 모니터 등).

    Args:
        file: 사용자 PC 경로. ~ 와 환경변수 expand 됨. 예: "~/rpa-data/weather.csv".
        columns: 컬럼 순서. extract 의 save_as 와 매칭. "timestamp" 컬럼은
            auto_timestamp=True 면 자동으로 ISO 8601 (초 단위) 채움.
        format: "csv" | "jsonl". 미지정 시 확장자로 추론 (.jsonl/.ndjson → jsonl, 나머지 csv).
        auto_timestamp: 기본 True.

    디자이너 세션에서는 실제 파일을 쓰지 않고 step 만 기록. 사용자가 RPA Runner
    로 재생할 때 비로소 사용자 PC 에 행이 추가됨.
    """
    return _backend_call(
        "/rpa/internal/browser/append-row",
        {
            "user_id": user_id,
            "session_id": session_id,
            "file": file,
            "columns": columns,
            "format": format,
            "auto_timestamp": auto_timestamp,
        },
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


if __name__ == "__main__":
    mcp.run()
