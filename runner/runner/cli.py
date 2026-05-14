"""rpa-runner CLI 진입점.

사용:
    rpa-runner script.rpa.json                 # 사용자가 진행 보게 (기본 headed)
    rpa-runner script.rpa.json --headless      # 백그라운드 (스케줄러용)
    rpa-runner script.rpa.json --slow 200      # 각 액션 후 200ms

브라우저는 **시스템 Chrome** (channel='chrome') 사용. 비개발자 PC 에 거의 항상
설치되어 있고, 사용자가 이미 로그인된 세션을 재사용할 수 있어 별도 인증 흐름이
필요 없음. PyInstaller 번들에 Chromium 을 포함하지 않아도 되어 배포 크기도 ↓.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

from runner.executor import StepError, run_steps


def _pick_script_via_dialog() -> Path | None:
    """비개발자가 .exe 더블클릭한 경우 — 인자 없으니 파일 picker GUI 띄우기.

    tkinter 는 stdlib 라 추가 의존성 없음. 사용자가 취소하면 None.
    """
    try:
        import tkinter as tk
        from tkinter import filedialog
    except ImportError:
        return None

    root = tk.Tk()
    root.withdraw()
    path = filedialog.askopenfilename(
        title="RPA 스크립트 선택",
        filetypes=[("RPA 스크립트", "*.rpa.json *.json"), ("모든 파일", "*.*")],
    )
    root.destroy()
    return Path(path) if path else None


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="rpa-runner",
        description="저장된 RPA 스크립트 (.rpa.json) 를 로컬 브라우저로 재생.",
    )
    p.add_argument(
        "script",
        type=Path,
        nargs="?",
        default=None,
        help="`.rpa.json` 파일 경로 (생략 시 파일 선택창 띄움)",
    )
    p.add_argument(
        "--headless",
        action="store_true",
        help="브라우저 창 숨김 (스케줄/CI 용). 기본은 사용자가 진행 보게 headed.",
    )
    p.add_argument(
        "--slow",
        type=int,
        default=0,
        metavar="MS",
        help="액션 사이 슬로우모션 (ms). 0 = 풀스피드 (기본)",
    )
    args = p.parse_args(argv)

    # 인자 없이 더블클릭한 경우 — 파일 선택창 띄우기.
    if args.script is None:
        picked = _pick_script_via_dialog()
        if picked is None:
            print("스크립트가 선택되지 않았습니다. 종료.", file=sys.stderr)
            return 0
        args.script = picked

    if not args.script.exists():
        print(f"❌ 파일 없음: {args.script}", file=sys.stderr)
        return 2

    try:
        payload = json.loads(args.script.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        print(f"❌ JSON 파싱 실패: {e}", file=sys.stderr)
        return 2

    schema = payload.get("schema_version")
    if schema != 1:
        print(
            f"❌ 지원하지 않는 schema_version={schema!r}. 러너를 업데이트해주세요.",
            file=sys.stderr,
        )
        return 2

    name = payload.get("name", "(이름 없음)")
    steps = payload.get("steps") or []
    if not steps:
        print(f"⚠️  '{name}' 에 실행할 step 이 없습니다.", file=sys.stderr)
        return 0

    print(f"▶ 자동화 '{name}' 시작 — {len(steps)} steps", flush=True)

    exit_code = 0
    with sync_playwright() as pw:
        # channel='chrome' → 시스템에 설치된 Chrome 사용 (Playwright 가 자동 위치 탐색).
        # Chrome 없으면 Edge 시도, 둘 다 없으면 안내 메시지 후 종료.
        try:
            browser = pw.chromium.launch(
                channel="chrome",
                headless=args.headless,
                slow_mo=args.slow if args.slow > 0 else 0,
            )
        except Exception as e:  # noqa: BLE001
            print(
                f"❌ Chrome 을 찾을 수 없습니다. Chrome 또는 Edge 를 설치한 뒤 다시 실행하세요.\n   ({e})",
                file=sys.stderr,
            )
            return 3
        context = browser.new_context(viewport={"width": 1280, "height": 720})
        page = context.new_page()
        try:
            run_steps(page, steps)
            print(f"✅ '{name}' 완료", flush=True)
        except StepError as e:
            print(f"❌ {e}", file=sys.stderr)
            exit_code = 1
        except KeyboardInterrupt:
            print("⏹  사용자 중단", file=sys.stderr)
            exit_code = 130
        finally:
            # headed 모드에서 결과 확인할 시간 — Ctrl+C 로 즉시 종료 가능.
            if not args.headless and exit_code == 0:
                try:
                    input("[Enter] 브라우저 닫기…")
                except (EOFError, KeyboardInterrupt):
                    pass
            try:
                context.close()
                browser.close()
            except Exception:  # noqa: BLE001
                pass

    return exit_code


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
