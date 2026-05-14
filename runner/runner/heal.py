"""Self-healing — 액션이 실패했을 때 backend LLM 에게 대안을 묻는 클라이언트.

흐름:
    runner 의 click_text 가 매칭 실패
        → _capture_page_summary(page)
        → POST <backend>/api/rpa/heal  with cookie auth_token=<RPA_HEAL_TOKEN>
        → 응답의 suggested_action 시도 (click_text / click_at)

환경변수:
    RPA_BACKEND_URL   backend 주소 (예: http://localhost:8000). 미설정 시 healing 비활성.
    RPA_HEAL_TOKEN    사용자의 auth_token 쿠키 값 (require_auth 통과용). 미설정 시 비활성.

미설정 / 호출 실패 / 응답 무효 시 None 반환 → 호출자가 원래 에러로 진행.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any

from playwright.sync_api import Page

# backend `app/api/rpa.py::get_page_summary` 의 JS 와 같은 selectors + 출력.
_PAGE_SUMMARY_JS = """
() => {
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
}
"""


def _capture_page_summary(page: Page) -> dict[str, Any]:
    try:
        elements = page.evaluate(_PAGE_SUMMARY_JS)
    except Exception:  # noqa: BLE001
        elements = []
    return {
        "url": page.url,
        "title": _safe_title(page),
        "elements": elements,
    }


def _safe_title(page: Page) -> str:
    try:
        return page.title()
    except Exception:  # noqa: BLE001
        return ""


def try_heal(
    page: Page,
    intent: str,
    failed_action: dict[str, Any],
    error: str | None = None,
    timeout: float = 15.0,
) -> dict[str, Any] | None:
    """heal endpoint 호출. 미설정 / 실패 시 None.

    Args:
        page: 현재 Playwright Page — summary 캡처용
        intent: "click_text:'로그인'" 같이 의미 요약 (LLM 가독성용)
        failed_action: 실패한 step 원본 ({action, ...})
        error: Playwright 에러 메시지 (선택)
    """
    backend = os.environ.get("RPA_BACKEND_URL", "").rstrip("/")
    token = os.environ.get("RPA_HEAL_TOKEN", "")
    if not backend or not token:
        return None

    body = {
        "intent": intent,
        "failed_action": failed_action,
        "error": error,
        "page_summary": _capture_page_summary(page),
    }
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        f"{backend}/api/rpa/heal",
        data=data,
        headers={
            "Content-Type": "application/json",
            "Cookie": f"auth_token={token}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read())
    except urllib.error.HTTPError as e:
        print(
            f"    ↳ heal HTTP {e.code} ({_short_err(e)})",
            file=sys.stderr,
            flush=True,
        )
        return None
    except urllib.error.URLError as e:
        print(f"    ↳ heal 연결 실패 ({e.reason})", file=sys.stderr, flush=True)
        return None
    except Exception as e:  # noqa: BLE001
        print(f"    ↳ heal 예외 ({e})", file=sys.stderr, flush=True)
        return None

    suggested = payload.get("suggested_action") if isinstance(payload, dict) else None
    rationale = payload.get("rationale", "") if isinstance(payload, dict) else ""
    if not isinstance(suggested, dict):
        return None
    print(f"    ↳ heal 제안: {suggested} ({rationale})", flush=True)
    return suggested


def _short_err(e: urllib.error.HTTPError) -> str:
    try:
        body = e.read().decode("utf-8", errors="replace")[:160]
    except Exception:  # noqa: BLE001
        body = ""
    return body or str(e)
