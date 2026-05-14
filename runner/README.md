# RPA 러너

multi-agent-system 의 RPA 디자이너로 만든 자동화 스크립트 (`.rpa.json`) 를
사용자 PC 에서 재생하는 CLI.

## 비개발자용 (배포된 단일 실행파일)

1. 웹 UI 의 자동화 상세 페이지에서 **"러너 다운로드"** 로 `rpa-runner.exe`
   (Windows) 또는 `rpa-runner` (macOS) 받기 — 1회만.
2. **"스크립트 다운로드"** 로 `자동화이름.rpa.json` 받기.
3. `.rpa.json` 을 러너 아이콘 위로 끌어다 놓거나, 러너 더블클릭 → 파일 선택창에서 `.rpa.json` 선택.
4. Chrome 창이 떠서 step 을 순서대로 진행. `<<USER_INPUT>>` 입력 필요한
   비밀번호는 콘솔에서 직접 입력.

전제: **Chrome 또는 Edge 설치되어 있어야 함** (대부분 PC 에 이미 설치됨).
번들에 Chromium 을 포함하지 않아 다운로드 크기 ~50MB.

## 개발자용 (소스 실행)

```bash
cd runner
uv sync
uv run playwright install chromium  # 선택 — channel='chrome' 안 쓸 때만 필요
```

```bash
uv run rpa-runner path/to/script.rpa.json              # 기본 headed
uv run rpa-runner path/to/script.rpa.json --headless   # 백그라운드
uv run rpa-runner path/to/script.rpa.json --slow 200   # 슬로우모션 200ms
```

`<<USER_INPUT>>` 으로 저장된 비밀번호 필드는 실행 시 stdin 으로 입력 받습니다
(`getpass`).

## 빌드 (단일 실행파일)

```bash
uv sync --extra build
uv run python build.py             # 현재 OS 용 — dist/rpa-runner-<os-arch>.zip
uv run python build.py --clean     # build/ 캐시 비우고 재빌드 (dist/ 의 다른 OS 산출물 유지)
```

빌드 산출물:
- `dist/rpa-runner-<os>-<arch>` (실행파일 본체)
- `dist/rpa-runner-<os>-<arch>.zip` (배포용 — 브라우저 다운로드 시 +x 보존)
- `dist/manifest.json` (backend 가 OS/arch 별 빌드 lookup 에 사용)

cross-compile 불가 — Windows .exe 는 Windows 머신에서, macOS 빌드는 macOS 머신에서
각각 build.py 실행. 산출물을 backend 의 `runner/dist/` (또는 `RUNNER_DIST_DIR`)
에 모아 두면 `/api/rpa/runner/download?os=...` 로 즉시 서빙됨. 러너 코드가 자주
바뀌지 않으니 1회성 수동 빌드로 충분.

## 스크립트 포맷

웹 UI 의 "스크립트 다운로드" 버튼이 만드는 파일:

```json
{
  "schema_version": 1,
  "name": "네이버 면목동 날씨 검색",
  "description": "...",
  "exported_at": 1747...,
  "steps": [
    {"action": "navigate", "url": "https://..."},
    {"action": "click_text", "target": "검색", "nth": 0},
    {"action": "type", "selector": "#user", "value": "alice", "is_password": false},
    {"action": "type", "selector": "#pw", "value": "<<USER_INPUT>>", "is_password": true}
  ]
}
```

지원 액션: `navigate` / `click_text` / `click_at` / `type` / `wait_for` /
`extract` / `append_row` / `branch` / `loop` — backend
`app/rpa/browser_service.py` 와 동일 매처/타임아웃.

## 데이터 누적 (extract + append_row + cron)

매일 / 매시간 같은 페이지에서 값을 뽑아 한 파일에 행으로 쌓는 패턴 — 날씨, 환율,
주가, 가격 모니터링 등에 유용. 두 액션을 같이 쓰면 됩니다:

```json
{"action": "navigate", "url": "https://weather.naver.com/today/09680103"},
{"action": "extract", "selector": ".temperature_text strong", "save_as": "temp"},
{"action": "extract", "selector": ".weather", "save_as": "sky"},
{"action": "append_row",
 "file": "~/rpa-data/weather.csv",
 "columns": ["timestamp", "temp", "sky"],
 "auto_timestamp": true}
```

- `extract.save_as` 로 값을 변수에 저장
- `append_row` 가 그 변수들을 한 줄로 파일에 append
- `auto_timestamp=true` + columns 에 `"timestamp"` 있으면 ISO 8601 현재 시각 자동
- `format` 미지정 시 확장자로 추론 (`.csv` / `.jsonl`)
- 폴더가 없으면 자동 생성

**스케줄링:**

macOS — `~/Library/LaunchAgents/local.rpa.weather.plist`:
```xml
<plist><dict>
  <key>Label</key><string>local.rpa.weather</string>
  <key>ProgramArguments</key>
  <array>
    <string>/Users/you/rpa-runner</string>
    <string>/Users/you/scripts/weather.rpa.json</string>
    <string>--headless</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict>
</dict></plist>
```
→ `launchctl load ~/Library/LaunchAgents/local.rpa.weather.plist`

Windows — 작업 스케줄러에 "매일 09:00 → rpa-runner.exe weather.rpa.json --headless"
등록.

## Self-healing (선택)

`click_text` 가 페이지 구조 변경 등으로 매칭 실패 시, backend LLM 이 현재
페이지 상태를 보고 대안 액션 (다른 텍스트 / 좌표 클릭) 을 제안 → 러너가 한
번 시도. 환경변수 둘 다 설정해야 활성:

```
export RPA_BACKEND_URL=https://your-backend.example.com
export RPA_HEAL_TOKEN=<당신의 auth_token 쿠키 값>
```

`RPA_HEAL_TOKEN` 은 웹에 로그인한 상태에서 브라우저 devtools → Application →
Cookies → auth_token 값. JWT 만료 시 (보통 며칠 후) 다시 발급.

미설정 시 healing 비활성 — 매칭 실패하면 평소처럼 즉시 에러로 종료.

## Phase 2 로드맵

- [x] 2a. 스크립트 export JSON 다운로드
- [x] 2b. 러너 CLI (Python 설치 환경)
- [x] 2c. PyInstaller 빌드 설정 (`build.py`) — 각 OS 에서 빌드
- [x] 2f. backend 에 빌드 산출물 호스팅 (`/api/rpa/runner/{manifest,download}`) + 웹 UI 활성화
- [x] Self-healing — click_text 실패 시 backend LLM 으로 복구 시도
- [ ] 2d. 코드 서명 (macOS Apple Developer, Windows Authenticode)
- [ ] Windows 빌드 — Windows 머신에서 수동 빌드 후 산출물 서버에 업로드
