"""Build a single executable (.exe on Windows, binary on macOS/Linux) via PyInstaller.

전제:
    cd runner && uv sync --extra build

사용:
    uv run python build.py             # 현재 OS 용 빌드
    uv run python build.py --onedir    # 폴더 모드 (디버그용, 더 빠른 부팅)

산출물:
    dist/rpa-runner            (macOS / Linux)
    dist/rpa-runner.exe        (Windows)

브라우저는 번들 안 함 — 사용자 PC 의 Chrome / Edge 를 channel='chrome' 으로
사용. 그래서 binary 크기 ~50MB (Chromium 포함 시 ~250MB).

cross-compile 불가:
    Windows 빌드는 Windows 머신에서, macOS 빌드는 macOS 머신에서. CI 가 필요하면
    GitHub Actions matrix (windows-latest + macos-latest).
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).parent
DIST = ROOT / "dist"
BUILD = ROOT / "build"


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument(
        "--onedir",
        action="store_true",
        help="폴더 모드 (기본은 onefile). 디버그 / 부팅 속도 비교용.",
    )
    p.add_argument("--clean", action="store_true", help="dist/ build/ 삭제 후 재빌드")
    args = p.parse_args()

    if args.clean:
        for d in (DIST, BUILD):
            if d.exists():
                shutil.rmtree(d)

    # PyInstaller 호출 — playwright 의 driver 폴더가 자동 collect 되도록
    # `--collect-data playwright` + `--collect-binaries playwright` 사용.
    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--name=rpa-runner",
        "--onefile" if not args.onedir else "--onedir",
        # console 모드 — stdout/stderr 보이게 (비밀번호 입력 prompt 등).
        "--console",
        # Playwright 의 _impl/driver 폴더와 node 바이너리를 함께 포함.
        "--collect-data=playwright",
        "--collect-binaries=playwright",
        # entry point.
        str(ROOT / "runner" / "__main__.py"),
    ]
    print("→", " ".join(cmd), flush=True)
    return subprocess.call(cmd, cwd=ROOT)


if __name__ == "__main__":
    raise SystemExit(main())
