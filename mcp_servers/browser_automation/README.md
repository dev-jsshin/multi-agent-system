# browser_automation MCP

Playwright 기반 브라우저 자동화 MCP. RPA 디자이너 에이전트가 인터랙티브 세션
중에 사용 — 사용자에게 매 step 스크린샷 + 확인 받으며 자동화를 기록.

기록된 step 은 `save_rpa_script` 로 backend 에 저장되고, Phase 2 (로컬 runner.exe)
에서 사용자 PC 의 브라우저로 재실행된다.

## 셋업 (개발)

```bash
cd mcp_servers/browser_automation
uv sync
uv run playwright install chromium   # 첫 1회만 — 크로미움 다운로드 (~280MB)
```

## 직접 검증 (MCP Inspector)

```bash
uv run mcp dev server.py
```

## 운영 시 spawn

`backend/config/mcp.yaml` 의 `browser_automation` 엔트리가 stdio 로 띄움.
backend 부팅 시 자동 시작 + 환경변수 (`GWS_INTERNAL_TOKEN` 등) 상속.

## 도구 요약

- 세션 시작/종료: `start_session`, `close_session`
- 시각 정보: `screenshot`, `get_page_summary`
- 액션: `click_text`, `click_at`, `type_text`, `navigate`, `wait_for`
- 데이터: `extract_text`
- 저장: `save_rpa_script` (backend internal 호출)

세션은 사용자별로 격리되어 있어 다른 사용자의 session_id 추측해도 접근 불가.
idle 30분 초과 시 자동 close.
