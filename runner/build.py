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
import json
import platform
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).parent
DIST = ROOT / "dist"
BUILD = ROOT / "build"
MANIFEST = DIST / "manifest.json"


def _platform_key() -> tuple[str, str]:
    """현재 빌드 OS/arch → (manifest key, 파일명 suffix). backend 가 이 key 로 매칭."""
    sys_name = platform.system().lower()  # 'darwin' | 'windows' | 'linux'
    arch = platform.machine().lower()  # 'arm64' | 'x86_64' | 'amd64' ...
    os_label = {"darwin": "macos", "windows": "windows", "linux": "linux"}.get(
        sys_name, sys_name
    )
    arch_label = {"amd64": "x86_64", "x64": "x86_64"}.get(arch, arch)
    key = f"{os_label}-{arch_label}"
    ext = ".exe" if os_label == "windows" else ""
    return key, ext


def _read_version() -> str:
    pyproject = ROOT / "pyproject.toml"
    for line in pyproject.read_text(encoding="utf-8").splitlines():
        if line.startswith("version"):
            return line.split("=", 1)[1].strip().strip('"').strip("'")
    return "0.0.0"


def _update_manifest(binary: Path, archive: Path, key: str, version: str) -> None:
    """매 빌드마다 manifest.json 갱신 — 다른 OS 빌드들이 같은 dist/ 에 누적되도록 merge.

    `file` 은 다운로드용 archive (.zip), `binary` 는 압축 해제 후 실행할 파일명.
    프론트엔드가 사용자에게 "압축 풀면 X 가 나옵니다" 안내할 때 사용.
    """
    data: dict = {}
    if MANIFEST.exists():
        try:
            data = json.loads(MANIFEST.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            data = {}
    builds = data.setdefault("builds", {})
    builds[key] = {
        "file": archive.name,
        "binary": binary.name,
        "size": archive.stat().st_size,
        "raw_size": binary.stat().st_size,
        "built_at": int(time.time()),
        "version": version,
    }
    data["version"] = version
    data["updated_at"] = int(time.time())
    MANIFEST.write_text(json.dumps(data, indent=2), encoding="utf-8")


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument(
        "--onedir",
        action="store_true",
        help="폴더 모드 (기본은 onefile). 디버그 / 부팅 속도 비교용.",
    )
    p.add_argument("--clean", action="store_true", help="build/ 삭제 후 재빌드 (dist/ 의 다른 OS 산출물은 유지)")
    args = p.parse_args()

    if args.clean and BUILD.exists():
        shutil.rmtree(BUILD)

    key, ext = _platform_key()
    target_name = f"rpa-runner-{key}{ext}"

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        f"--name={target_name.rsplit('.', 1)[0] if ext else target_name}",
        "--onefile" if not args.onedir else "--onedir",
        "--console",
        "--collect-data=playwright",
        "--collect-binaries=playwright",
        str(ROOT / "runner" / "__main__.py"),
    ]
    print("→", " ".join(cmd), flush=True)
    rc = subprocess.call(cmd, cwd=ROOT)
    if rc != 0:
        return rc

    # PyInstaller 출력 파일명은 --name 그대로 (확장자 자동), dist/ 안에 위치.
    built = DIST / f"{target_name.rsplit('.', 1)[0]}{ext}" if ext else DIST / target_name
    if not built.exists():
        # Windows 의 경우 .exe 가 자동 붙거나, --name 에 .exe 가 이미 있을 수 있음.
        candidates = list(DIST.glob(f"rpa-runner-{key}*"))
        if candidates:
            built = candidates[0]
        else:
            print(f"⚠️  expected build at {built} not found", file=sys.stderr)
            return 1

    version = _read_version()

    # zip 으로 묶기 — 브라우저 다운로드 시 +x 비트가 보존되도록.
    # macOS Finder 가 .zip 더블클릭 → 자동 압축해제 → 권한 있는 바이너리 산출.
    # Windows 의 경우 .exe 가 권한 무관이라 굳이 필요 없지만 일관성 위해 동일.
    # 파일명은 OS-key 베이스로 깔끔하게 — built.suffix(.exe) 가 zip 이름에 안 끼게.
    zip_path = DIST / f"rpa-runner-{key}.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        # arcname = 파일 이름 그대로. zipinfo 의 external_attr 로 unix +x 설정.
        info = zipfile.ZipInfo(built.name)
        info.external_attr = (0o755 << 16)  # rwxr-xr-x
        info.compress_type = zipfile.ZIP_DEFLATED
        zf.writestr(info, built.read_bytes())

    _update_manifest(built, zip_path, key, version)
    print(
        f"\n✅ dist/{built.name}  ({built.stat().st_size / 1024 / 1024:.1f} MB)\n"
        f"   dist/{zip_path.name}  ({zip_path.stat().st_size / 1024 / 1024:.1f} MB, 배포용)\n"
        f"   key={key}  version={version}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
