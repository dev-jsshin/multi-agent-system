# Calendar Agent — Google Calendar + Workspace 회의실 booking

플랫폼에 붙여 자연어로 회의실 조회·예약·수정·취소를 수행하는 MCP 서버. Google Calendar API + Workspace Admin SDK Directory API (회의실 목록) 를 wrap 합니다.

## 노출 도구

| Tool | 용도 |
|---|---|
| `list_rooms` | 회의실 목록 (capacity / 키워드 필터) |
| `list_upcoming_meetings` | 다가오는 일정 N 일치 |
| `get_meeting` | 특정 일정 상세 |
| `find_free_slot` | 참석자+회의실 모두 비어있는 슬롯 검색 |
| `create_meeting` | 일정 생성 (참석자 + 회의실) |
| `update_meeting` | 일정 수정 (참석자 추가/제거, 시간/회의실 변경) |
| `cancel_meeting` | 일정 취소 (참석자에게 알림) |

플랫폼 prompt 에이전트 (e.g., `scheduler`) 가 이 도구들을 조합해 "내일 2시에 5명이랑 30분 회의실 잡아줘" 같은 자연어를 처리합니다.

## 설치 + 인증

### 1. 의존성 설치

```bash
cd mcp_servers/gws_booking
uv sync
```

### 2. Google Cloud OAuth 자격증명

https://console.cloud.google.com/ 에서:

1. **새 프로젝트** 생성 (예: `mas-calendar`)
2. **APIs & Services → Library** 에서 두 API 활성화:
   - `Google Calendar API`
   - `Admin SDK API` ← 회의실 자동 목록용 (workspace admin 만 의미 있음)
3. **APIs & Services → OAuth consent screen**:
   - User Type: **Internal** (workspace 안에서만 사용)
   - 앱 이름·지원 이메일·개발자 연락처 입력 → 저장
   - Scopes / Test users 는 패스
4. **APIs & Services → Credentials → + CREATE CREDENTIALS → OAuth client ID**:
   - Application type: **Desktop app**
   - 이름: `mas-calendar-desktop`
   - Create → **Download JSON**
5. 다운로드된 JSON 을 이 디렉토리에 **`client_secret.json`** 으로 저장:
   ```bash
   mv ~/Downloads/client_secret_*.json \
      mcp_servers/gws_booking/client_secret.json
   ```
   (`.gitignore` 에 등록돼 있어 절대 commit 안 됨)

### 3. 첫 OAuth 인증 (한 번만)

```bash
uv run python auth.py
```

브라우저가 열려서 두 권한을 요청합니다:
- Google Calendar 보기 / 관리
- Google Workspace 회의실 보기 (admin scope — admin 이 아니면 거절될 수 있음)

승인 누르면 `token.json` 이 저장되고, 이후 토큰 만료 시 자동 갱신됩니다. 

**admin 이 아니라서 두 번째 권한이 거절되거나 호출 시 403 이 나면**: 회의실 자동 목록 대신 환경변수로 fallback:

```bash
cp .env.example .env
# .env 의 ROOM_CALENDARS 줄에 회의실 이메일 채우기
```

회의실 이메일은 회사 IT 팀에 문의하거나, 구글 캘린더 웹에서 회의실 추가해 본 다음 그 이메일 복사하면 됩니다.

### 4. 단독 검증 — MCP Inspector

```bash
uv run mcp dev server.py
```

브라우저 열림 → Connect → Tools 탭 → 7개 도구 보임 → `list_upcoming_meetings` 부터 호출해 본인 캘린더 잘 읽는지 확인.

### 5. 플랫폼에 등록

플랫폼 콘솔 → 도구 → **+ 새 MCP 서버**:

| 필드 | 값 |
|---|---|
| name | `calendar` |
| transport | `stdio` |
| command | `uv` |
| args | `["run", "--directory", "<repo-root>/mcp_servers/gws_booking", "python", "server.py"]` (실제 등록 시 `<repo-root>` 를 본인 머신의 절대 경로로 치환) |
| description | Google Calendar + Workspace 회의실 booking |

저장 후 **백엔드 재시작**.

## 다음 단계 — 플랫폼 prompt 에이전트 `scheduler` 추가

(이미 `backend/agents/scheduler/` 로 추가됨 — `mcp_servers: [gws_booking]` whitelist). system prompt 핵심:

> "사용자가 회의를 잡거나 수정·취소하려 할 때:
> 1. 모호한 정보 (시간대 / 길이 / 인원) 는 한 번에 명확히 묻기
> 2. 회의실이 필요한 경우 `list_rooms` 로 후보 → `find_free_slot` 으로 가용 확인 → `create_meeting`
> 3. 기존 미팅 수정·취소는 먼저 `list_upcoming_meetings` 로 event_id 찾기
> 4. 최종 답변에는 항상 html_link 포함"

## 한계

- **인증 모델**: 단일 사용자 OAuth. 본인 캘린더만 접근. 멀티유저 가능하게 하려면 per-user OAuth 흐름 필요 (Phase 4 인증 트랙).
- **회의실 자동 목록**: workspace admin scope 필요. 본인이 admin 아니면 수동 fallback 사용.
- **타임존**: 기본 `Asia/Seoul`. 다른 곳이면 `.env` 의 `CALENDAR_TIMEZONE` 수정.
- **사무실/건물 필터**: 여러 지점이 있는 조직에서 다른 지점 회의실이 잘못 잡히는 사고를 막기 위해 `.env` 에 `GWS_BUILDING=<buildingId>` 설정 가능 (Workspace Resources 의 buildingId 와 일치해야 함). 설정 시 `list_rooms()` 가 기본적으로 그 건물만 반환. 다른 사무실까지 검색해야 할 때만 `include_other_buildings=True` 인자로 우회.
- **반복 일정**: `create_meeting` 은 단발 이벤트만. recurrence 지원은 별도 추가 필요.
- **참석자 응답 확인**: `attendees[].response` 로 노출하지만 실시간 변경 알림은 없음.
