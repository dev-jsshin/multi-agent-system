"""스크립트의 step 한 줄씩을 Playwright sync API 로 실행.

backend `app/rpa/browser_service.py` 의 async 매처와 동일한 정책 (role 우선,
공백 무시 정규식, :visible 폴백) 을 sync 로 재현. 매번 robust 함이 우선 —
사용자 PC 의 페이지가 backend 디자이너 시점과 미세하게 달라도 같은 step 이
가능한 그대로 재생되도록.
"""
from __future__ import annotations

import csv
import datetime as _dt
import json
import os
import re
import sys
import time
from getpass import getpass
from pathlib import Path
from typing import Any

from playwright.sync_api import Locator, Page, TimeoutError as PWTimeout

from runner.heal import try_heal

# password 필드의 placeholder 값 — backend 가 저장 시 평문 대신 박는다.
# 러너가 만나면 stdin 으로 사용자에게 묻기.
USER_INPUT_SENTINEL = "<<USER_INPUT>>"


class StepError(RuntimeError):
    """한 step 실행 실패. 호출자가 메시지 출력 + non-zero exit."""


def run_steps(
    page: Page,
    steps: list[dict[str, Any]],
    context: dict[str, Any] | None = None,
) -> None:
    """순서대로 모든 step 실행. 도중 실패 시 StepError 던지고 중단.

    `context` 는 동일 실행 내에서 step 간 값 공유용 dict (extract 의 `save_as`
    → append_row 의 columns). 호출자가 None 으로 주면 새 dict 를 생성해 분기/반복
    재귀 호출에도 같은 인스턴스를 전달 — 한 번 추출한 값을 분기/반복 안의
    append_row 가 그대로 볼 수 있게.
    """
    if context is None:
        context = {}
    for i, step in enumerate(steps, start=1):
        action = step.get("action", "?")
        label = _describe(step)
        print(f"[{i:02d}/{len(steps):02d}] {label}", flush=True)
        try:
            _dispatch(page, step, context)
        except PWTimeout as e:
            raise StepError(f"step {i} ({action}) timeout: {e}") from e
        except StepError:
            raise
        except Exception as e:  # noqa: BLE001
            raise StepError(f"step {i} ({action}) failed: {e}") from e


def _dispatch(page: Page, step: dict[str, Any], context: dict[str, Any]) -> None:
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
        _extract(page, step, context)
    elif action == "append_row":
        _append_row(step, context)
    elif action == "branch":
        _branch(page, step, context)
    elif action == "loop":
        _loop(page, step, context)
    else:
        raise StepError(f"unknown action: {action!r}")


def _extract(page: Page, step: dict[str, Any], context: dict[str, Any]) -> None:
    """선택자 매칭 → inner_text → stdout + (옵션) context 변수 저장.

    `save_as` 가 있으면 그 키로 context 에 저장 → 이후 append_row 가 columns
    참조 시 사용. 공백·개행은 collapsing (한 줄로) 해서 CSV 한 셀에 들어가도
    표시 깨지지 않게.
    """
    loc = page.locator(str(step["selector"])).first
    if loc.count() == 0:
        raise StepError(f"extract: '{step['selector']}' 매칭 없음")
    raw = loc.inner_text()
    cleaned = re.sub(r"\s+", " ", raw).strip()
    print(f"    ↳ extracted: {cleaned}", flush=True)
    save_as = step.get("save_as")
    if save_as:
        context[str(save_as)] = cleaned
        print(f"    ↳ saved as {save_as!r}", flush=True)


def _append_row(step: dict[str, Any], context: dict[str, Any]) -> None:
    """이전 extract 들에서 모은 값을 파일에 한 줄 append.

    schema:
        {
          "action": "append_row",
          "file": "~/rpa-data/weather.csv",   # ~ / 환경변수 expand
          "format": "csv" | "jsonl",          # 미설정 시 확장자로 추론
          "columns": ["timestamp", "temp", "humidity"],   # csv 컬럼 순서
          "auto_timestamp": true,             # timestamp 컬럼 자동 채움
        }

    - csv: 파일이 새로 만들어진 경우 (또는 비어있는 경우) 컬럼 헤더 먼저 기록.
    - jsonl: 한 줄 = 하나의 JSON 객체.
    - 누락된 columns 값은 빈 문자열로 채움 (extract 가 실패해도 row 는 남기게).
    - auto_timestamp 가 True 면 "timestamp" 키에 ISO 8601 (초 단위) 자동 주입.
      이미 columns 에 timestamp 가 있고 context 에도 값이 있으면 그대로 사용.
    """
    raw_path = str(step.get("file") or "").strip()
    if not raw_path:
        raise StepError("append_row: file 경로가 비어있음")
    path = Path(os.path.expandvars(os.path.expanduser(raw_path))).resolve()

    fmt = str(step.get("format") or "").strip().lower()
    if not fmt:
        fmt = "jsonl" if path.suffix.lower() in (".jsonl", ".ndjson") else "csv"

    columns_raw = step.get("columns") or []
    if not isinstance(columns_raw, list):
        raise StepError("append_row: columns 가 배열이 아님")
    columns = [str(c).strip() for c in columns_raw if str(c).strip()]
    if not columns:
        # columns 가 없으면 context 의 모든 키를 사용 (jsonl 호환)
        columns = list(context.keys())

    auto_ts = bool(step.get("auto_timestamp", True))
    row: dict[str, str] = {}
    for col in columns:
        if col == "timestamp" and auto_ts and not context.get("timestamp"):
            row[col] = _dt.datetime.now().isoformat(timespec="seconds")
        else:
            v = context.get(col)
            row[col] = "" if v is None else str(v)

    path.parent.mkdir(parents=True, exist_ok=True)

    if fmt == "csv":
        is_new = not path.exists() or path.stat().st_size == 0
        with path.open("a", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=columns)
            if is_new:
                writer.writeheader()
            writer.writerow(row)
    elif fmt == "jsonl":
        with path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    else:
        raise StepError(f"append_row: 알 수 없는 format {fmt!r} (csv | jsonl)")

    print(f"    ↳ appended → {path} ({fmt})", flush=True)


def _branch(page: Page, step: dict[str, Any], context: dict[str, Any]) -> None:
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
    # 중첩 재귀 호출 — 같은 context 인스턴스를 그대로 전달.
    run_steps(page, branch_steps, context)


def _loop(page: Page, step: dict[str, Any], context: dict[str, Any]) -> None:
    """반복 — while 조건이 참인 동안 do 의 step 들을 반복 실행.

    schema:
        {
          "action": "loop",
          "while": {"type": "visible"|"not_visible", "selector": "..."} | null,
          "max_iterations": 100,    # 안전장치 (무한루프 방지)
          "delay_ms": 1000,         # 매 반복 사이 sleep
          "do": [step, step, ...]
        }

    `while` 가 null/생략이면 count 루프 (max_iterations 만큼 무조건 실행).
    """
    cond = step.get("while") or None
    max_iter = int(step.get("max_iterations", 100))
    delay_ms = int(step.get("delay_ms", 1000))
    do_steps = step.get("do") or []
    if not isinstance(do_steps, list):
        raise StepError("loop.do 가 배열이 아님")

    label = "count" if cond is None else f"while {cond.get('type', '?')}({cond.get('selector', '')})"
    print(f"    ↳ loop 시작 — {label}, max_iter={max_iter}, delay={delay_ms}ms", flush=True)

    for i in range(max_iter):
        if cond is not None:
            matched = _eval_condition(page, cond)
            if not matched:
                print(f"    ↳ loop 종료 (iter {i}/{max_iter}, 조건 거짓)", flush=True)
                return
        print(f"    ↳ loop iter {i + 1}/{max_iter}", flush=True)
        run_steps(page, do_steps, context)
        if i + 1 < max_iter and delay_ms > 0:
            time.sleep(delay_ms / 1000.0)
    print(f"    ↳ loop max_iterations 도달 ({max_iter})", flush=True)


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
    """backend click_text 와 동일한 다단계 매처 (role → 공백 무시 regex → visible).

    매처 전부 실패 시 self-healing: backend `/api/rpa/heal` 에 페이지 상태 + 의도
    를 보내 LLM 이 대안 액션 (다른 텍스트 / 좌표) 을 제안 → 한 번 시도. 그래도
    실패면 StepError. heal 환경변수 미설정이면 skip.
    """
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

    # ───── self-healing 시도 ─────
    print(
        f"    ↳ click_text '{text}' 매칭 실패 — heal 시도",
        file=sys.stderr,
        flush=True,
    )
    suggestion = try_heal(
        page,
        intent=f"click_text:'{text}'",
        failed_action={"action": "click_text", "target": text, "nth": nth},
        error=f"'{text}' 매칭 실패 (모든 매처 0건)",
    )
    if suggestion is not None and _apply_heal(page, suggestion):
        return

    raise StepError(
        f"click_text: '{text}' 매칭 실패 — 페이지 구조가 바뀌었을 수 있음 "
        "(heal 도 복구 못 함)"
    )


def _apply_heal(page: Page, suggestion: dict[str, Any]) -> bool:
    """heal 응답의 액션을 시도. 성공하면 True. 실패해도 raise 안 함 (호출자가 원래
    에러로 fallback)."""
    action = suggestion.get("action")
    try:
        if action == "click_text":
            target = str(suggestion.get("target", ""))
            nth = int(suggestion.get("nth", 0))
            # 재귀 호출 안 함 (heal → click_text → heal 무한루프 방지).
            # role/text 기본 매칭만 한 번 더 시도.
            loc = page.get_by_text(target, exact=False).nth(nth)
            if loc.count() == 0:
                # role 폴백
                for r in ("button", "link"):
                    rl = page.get_by_role(r, name=target).nth(nth)
                    if rl.count() > 0:
                        loc = rl
                        break
                else:
                    return False
            loc.click(timeout=8000)
            _settle(page)
            return True
        if action == "click_at":
            x = int(suggestion.get("x", 0))
            y = int(suggestion.get("y", 0))
            page.mouse.click(x, y)
            _settle(page)
            return True
    except Exception as e:  # noqa: BLE001
        print(f"    ↳ heal 적용 실패: {e}", file=sys.stderr, flush=True)
    return False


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
        save = step.get("save_as")
        suffix = f" → ${save}" if save else ""
        return f"추출 [{step.get('selector')}]{suffix}"
    if a == "append_row":
        cols = step.get("columns") or []
        n = len(cols) if isinstance(cols, list) else 0
        return f"파일 추가 → {step.get('file')} ({n}컬럼)"
    if a == "branch":
        cond = step.get("if") or {}
        return f"분기 if {cond.get('type', '?')}({cond.get('selector', '')})"
    if a == "loop":
        cond = step.get("while") or {}
        n = len(step.get("do") or [])
        if not cond:
            return f"반복 ({step.get('max_iterations', 100)}회, {n}개 step)"
        return (
            f"반복 while {cond.get('type', '?')}({cond.get('selector', '')}) "
            f"({n}개 step)"
        )
    return a


__all__ = ["run_steps", "StepError"]


def _self_test() -> None:  # pragma: no cover — 도구
    """간단 정합성 — 의존성 (Playwright) 사용 안 함."""
    assert _describe({"action": "navigate", "url": "x"}) == "이동 → x"
    print("self-test ok", file=sys.stderr)


if __name__ == "__main__":  # pragma: no cover
    _self_test()
