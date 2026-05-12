# gws_drive — Google Drive 파일 검색/정리 MCP 서버

플랫폼에 붙여 자연어로 "3개월 이상 안 건든 파일 보여줘 / 휴지통 비워줘" 같은 Drive 청소 작업을 수행하는 MCP 서버. Google Drive API v3 를 wrap 합니다.

## 노출 도구

| Tool | 용도 | 위험도 |
|---|---|---|
| `list_shared_drives` | 접근 가능한 공유 드라이브 목록 (ID 조회) | 안전 |
| `list_files` | 이름/타입/수정시각/소유자/공유드라이브 필터로 검색 | 안전 |
| `list_inactive_files` | N 일 동안 수정 없는 파일 (정리 후보) | 안전 |
| `get_file` | 파일 메타데이터 상세 | 안전 |
| `trash_file` | 휴지통으로 이동 (30일 보관, 복구 가능) | 주의 |
| `restore_file` | 휴지통에서 복구 | 안전 |
| `list_trashed` | 휴지통 안 파일 목록 (마이드라이브 or 공유드라이브) | 안전 |
| `delete_file` | **영구 삭제** (복구 불가, `confirm=True` 필수) | 위험 |
| `empty_trash` | 휴지통 전체 영구 삭제 (`confirm=True` 필수) | 위험 |

플랫폼 prompt 에이전트 (e.g., `drive_keeper`) 가 이 도구들을 조합해 "지난 분기 작업 끝난 파일 정리해줘" 같은 자연어를 처리합니다. 영구 삭제 도구는 사용자가 명시적으로 "영구 삭제 / 완전 삭제" 라고 했을 때만 호출하도록 prompt 에서 강제.

## 설치 + 인증

### 1. 의존성 설치

```bash
cd mcp_servers/gws_drive
uv sync
```

### 2. Google Cloud OAuth 자격증명

이미 `gws_booking` 용 OAuth client 가 있다면 **같은 `credentials.json` 을 그대로 복사**해도 됩니다 (스코프는 동의 화면에서 별도로 받음, 토큰은 분리 저장).

처음부터 만든다면:

1. https://console.cloud.google.com/ → 프로젝트 선택 (`gws_booking` 과 동일 프로젝트 권장)
2. **APIs & Services → Library** → `Google Drive API` 활성화
3. **Credentials → + CREATE CREDENTIALS → OAuth client ID**:
   - Application type: **Desktop app**
   - 이름: `mas-drive-desktop`
   - Create → **Download JSON**
4. 다운로드된 JSON 을 이 디렉토리에 **`credentials.json`** (또는 `client_secret.json`) 으로 저장:
   ```bash
   mv ~/Downloads/client_secret_*.json \
      mcp_servers/gws_drive/credentials.json
   ```
   (`.gitignore` 에 등록돼 있어 절대 commit 안 됨)

### 3. 첫 OAuth 흐름

```bash
cd mcp_servers/gws_drive
uv run python auth.py
```

브라우저가 열려서 다음 권한을 요청합니다:
- Google Drive — 파일 보기/생성/수정/삭제 (full `drive` scope)

승인 누르면 `token.json` 이 저장되고, 이후 토큰 만료 시 자동 갱신됩니다 (refresh_token 은 revoke 까지 영구).

> **삭제 권한 주의**: 풀 `drive` scope 는 사용자의 Drive 안 모든 파일에 대한 영구 삭제까지 가능합니다. agent prompt 가 안전장치 (trash 우선, 영구 삭제는 명시 동의) 를 강제하지만, scope 자체가 강력하다는 점 인지하고 진행.

### 4. 단독 검증 — MCP Inspector

```bash
uv run mcp dev server.py
```

브라우저 열림 → Connect → Tools 탭 → 8개 도구 보임 → `list_inactive_files(days=180)` 부터 호출해 본인 Drive 의 오래된 파일 잘 나오는지 확인.

### 5. 플랫폼에 등록

플랫폼 콘솔 → 도구 → **+ 새 MCP 서버**:

| 필드 | 값 |
|---|---|
| name | `gws_drive` |
| transport | `stdio` |
| command | `uv` |
| args | `["run", "--directory", "<repo-root>/mcp_servers/gws_drive", "python", "server.py"]` (실제 등록 시 `<repo-root>` 를 본인 머신의 절대 경로로 치환) |
| description | Google Drive 파일 검색/정리 (오래된 파일/휴지통 관리) |

저장 후 **백엔드 재시작**.

## 플랫폼 prompt 에이전트 — `drive_keeper`

(`backend/agents/drive_keeper/` 로 추가됨 — `mcp_servers: [gws_drive]` whitelist). system prompt 핵심:

> "사용자가 Drive 파일 정리를 요청할 때:
> 1. 먼저 `list_inactive_files` / `list_files` / `list_trashed` 로 후보 목록을 보여주고 사용자 확인을 받는다
> 2. 기본 삭제 동작은 `trash_file` (복구 가능)
> 3. 사용자가 '영구 삭제 / 완전 삭제 / 휴지통 비우기' 라고 명시했을 때만 `delete_file(confirm=True)` 또는 `empty_trash(confirm=True)`
> 4. 응답에는 항상 파일명 + web_link 포함, 일괄 작업 후엔 처리 건수 요약"

## 환경변수 (선택)

| 키 | 의미 | 기본 |
|---|---|---|
| `DRIVE_TIMEZONE` | `list_inactive_files` 의 days 계산 기준 타임존 | `Asia/Seoul` |
| `DRIVE_CORPORA` | 검색 대상: `user` / `drive` / `allDrives` | `user` |
| `DRIVE_ID` | `DRIVE_CORPORA=drive` 일 때 공유 드라이브 ID | 미설정 |

## 한계

- **인증 모델**: 단일 사용자 OAuth. 본인 Drive 만 접근. 멀티유저는 Phase 4 인증 트랙.
- **공유 드라이브**: 두 가지 방식 지원.
  - **항상 같은 공유 드라이브**: `.env` 에 `DRIVE_CORPORA=drive` + `DRIVE_ID=<id>` 박아두면 모든 호출이 그 드라이브 기준 (마이드라이브는 못 봄).
  - **호출 단위로 전환**: 환경변수 그대로 두고, 에이전트가 자연어 요청에 따라 `list_shared_drives()` 로 ID 조회 → 후속 도구에 `drive_id` 인자 전달. "마이드라이브에서 X" / "팀드라이브 Y 에서 Z" 같은 혼합 대화에 적합.
- **삭제 복구**: `delete_file` / `empty_trash` 는 영구 — Google 측 복구도 불가능 (admin 도 못 함). 사용자에게 명시 동의 받았는지 prompt 로 한 번 더 확인.
- **버전 히스토리**: Drive 의 revision 히스토리는 건드리지 않음. 파일 삭제 시 revision 도 같이 사라짐.
