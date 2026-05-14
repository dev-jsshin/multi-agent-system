"""스크립트의 step 한 줄씩을 Playwright sync API 로 실행.

backend `app/rpa/browser_service.py` 의 async 매처와 동일한 정책 (role 우선,
공백 무시 정규식, :visible 폴백) 을 sync 로 재현. 매번 robust 함이 우선 —
사용자 PC 의 페이지가 backend 디자이너 시점과 미세하게 달라도 같은 step 이
가능한 그대로 재생되도록.
"""
from __future__ import annotations

import re
import sys
from getpass import getpass
from typing import Any

from playwright.sync_api import Locator, Page, TimeoutError as PWTimeout

# password 필드의 placeholder 값 — backend 가 저장 시 평문 대신 박는다.
# 러너가 만나면 stdin 으로 사용자에게 묻기.
USER_INPUT_SENTINEL = "<<USER_INPUT>>"


class StepError(RuntimeError):
    """한 step 실행 실패. 호출자가 메시지 출력 + non-zero exit."""


def run_steps(page: Page, steps: list[dict[str, Any]]) -> None:
    """순서대로 모든 step 실행. 도중 실패 시 StepError 던지고 중단."""
    for i, step in enumerate(steps, start=1):
        action = step.get("action", "?")
        label = _describe(step)
        print(f"[{i:02d}/{len(steps):02d}] {label}", flush=True)
        try:
            _dispatch(page, step)
        except PWTimeout as e:
            raise StepError(f"step {i} ({action}) timeout: {e}") from e
        except StepError:
            raise
        except Exception as e:  # noqa: BLE001
            raise StepError(f"step {i} ({action}) failed: {e}") from e


def _dispatch(page: Page, step: dict[str, Any]) -> None:
    action = step.get("action")
    if action == "navigate":
        page.goto(str(step["url"]), wait_until="domcontentloaded", timeout=20000)
    elif action == "click_text":
        _click_text(page, str(step["target"]), int(step.get("nth", 0)))
    elif action == "click_at":
        page.mouse.click(int(step["x"]), int(step["y"]))
        _settle(page)
    elif action == "type":
        _type(page, step)
    elif action == "wait_for":
        page.wait_for_selector(str(step["selector"]), timeout=int(step.get("timeout_ms", 5000)))
    elif action == "extract":
        loc = page.locator(str(step["selector"])).first
        if loc.count() == 0:
            raise StepError(f"extract: '{step['selector']}' 매칭 없음")
        text = loc.inner_text()
        # extract 결과는 stdout 으로 — 사용자가 grep / 파이프할 수 있게.
        print(f"    ↳ extracted: {text}", flush=True)
    elif action == "branch":
        _branch(page, step)
    else:
        raise StepError(f"unknown action: {action!r}")


def _branch(page: Page, step: dict[str, Any]) -> None:
    """조건부 분기 — if 평가 후 then 또는 else 의 step 들을 순차 실행.

    schema:
        {
          "action": "branch",
          "if":   {"type": "visible" | "not_visible", "selector": "..."},
          "then": [step, step, ...],
          "else": [step, step, ...]   # optional
        }
    """
    cond = step.get("if") or {}
    matched = _eval_condition(page, cond)
    branch_key = "then" if matched else "else"
    branch_steps = step.get(branch_key) or []
    print(
        f"    ↳ 조건 {cond.get('type', '?')}({cond.get('selector', '')}) "
        f"→ {'TRUE' if matched else 'FALSE'} → {branch_key} ({len(branch_steps)}개)",
        flush=True,
    )
    if not isinstance(branch_steps, list):
        raise StepError(f"branch.{branch_key} 가 배열이 아님")
    # 중첩 재귀 호출.
    run_steps(page, branch_steps)


def _eval_condition(page: Page, cond: dict[str, Any]) -> bool:
    """조건 평가 — visible / not_visible 만 1차 지원. 알 수 없으면 False (= else)."""
    t = cond.get("type")
    sel = cond.get("selector")
    if t in ("visible", "not_visible") and sel:
        try:
            visible = page.locator(str(sel)).first.is_visible()
        except Exception:  # noqa: BLE001
            visible = False
        return visible if t == "visible" else not visible
    return False


def _click_text(page: Page, text: str, nth: int) -> None:
    """backend click_text 와 동일한 다단계 매처 (role → 공백 무시 regex → visible)."""
    tokens = [t for t in re.split(r"\s+", text.strip()) if t]
    fuzzy_src = r"\s*".join(re.escape(t) for t in tokens) if tokens else re.escape(text)
    fuzzy = re.compile(fuzzy_src, re.IGNORECASE)

    roles = ("button", "link", "tab", "menuitem")
    candidates: list[Locator] = [
        *(page.get_by_role(r, name=text) for r in roles),
        *(page.get_by_role(r, name=fuzzy) for r in roles),
        page.get_by_text(text, exact=False).locator("visible=true"),
        page.get_by_text(fuzzy).locator("visible=true"),
    ]
    for cand in candidates:
        loc = cand.nth(nth)
        if loc.count() > 0:
            loc.click(timeout=8000)
            _settle(page)
            return
    raise StepError(
        f"click_text: '{text}' 매칭 실패 — 페이지 구조가 바뀌었을 수 있음"
    )


def _type(page: Page, step: dict[str, Any]) -> None:
    selector = str(step["selector"])
    raw = str(step.get("value", ""))
    is_pw = bool(step.get("is_password"))
    if raw == USER_INPUT_SENTINEL:
        label = step.get("prompt") or f"입력 필요 — {selector}"
        # password 면 echo off (getpass), 아니면 일반 input.
        value = getpass(f"    🔐 {label}: ") if is_pw else input(f"    ↳ {label}: ")
    else:
        value = raw
    # 디자이너에서 박힌 trailing newline 방어 — backend 도 동일하게 trim.
    value = value.rstrip("\r\n\t ")
    page.fill(selector, value, timeout=8000)


def _settle(page: Page) -> None:
    """클릭/이동 직후 페이지 안정화 대기 — 실패해도 무시."""
    try:
        page.wait_for_load_state("domcontentloaded", timeout=8000)
    except Exception:  # noqa: BLE001
        pass


def _describe(step: dict[str, Any]) -> str:
    a = step.get("action", "?")
    if a == "navigate":
        return f"이동 → {step.get('url')}"
    if a == "click_text":
        nth = int(step.get("nth", 0))
        suffix = f" (#{nth + 1})" if nth > 0 else ""
        return f"클릭 '{step.get('target')}'{suffix}"
    if a == "click_at":
        return f"좌표 클릭 ({step.get('x')}, {step.get('y')})"
    if a == "type":
        masked = "<password>" if step.get("is_password") else step.get("value", "")
        return f"입력 [{step.get('selector')}] ← {masked}"
    if a == "wait_for":
        return f"대기 [{step.get('selector')}] ≤ {step.get('timeout_ms', 5000)}ms"
    if a == "extract":
        return f"추출 [{step.get('selector')}]"
    if a == "branch":
        cond = step.get("if") or {}
        return f"분기 if {cond.get('type', '?')}({cond.get('selector', '')})"
    return a


__all__ = ["run_steps", "StepError"]


def _self_test() -> None:  # pragma: no cover — 도구
    """간단 정합성 — 의존성 (Playwright) 사용 안 함."""
    assert _describe({"action": "navigate", "url": "x"}) == "이동 → x"
    print("self-test ok", file=sys.stderr)


if __name__ == "__main__":  # pragma: no cover
    _self_test()
