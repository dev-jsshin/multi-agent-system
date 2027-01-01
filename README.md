# Multi-Agent System

웹 기반 멀티 에이전트 워크플로우 플랫폼. 단일 에이전트 → 정적 워크플로우 → 동적 워크플로우 순으로 점진 확장한다.

## Stack

- **Backend**: Python 3.12, FastAPI, LangGraph, LangChain chat models, `uv`
- **Frontend**: React 18 + TypeScript + Vite, Tailwind v4, lucide-react, custom components
- **LLM**: 멀티 프로바이더 (Anthropic / OpenAI / Google) — `backend/config/llm.yaml` 카탈로그 기반

## Layout

모노레포. `backend/` / `user-frontend/` / `admin-frontend/` 는 IDE에서 각자 자기 폴더만 열어 작업한다.

```
multi-agent-system/
  backend/                  ← PyCharm 등으로 이 폴더를 연다
    pyproject.toml
    uv.lock
    .python-version
    .env / .env.example
    app/                    Python 패키지 (`from app.X import ...`)
      main.py               FastAPI 엔트리
      api/                  HTTP / SSE 엔드포인트
      llm/                  LLM 팩토리 + 모델 카탈로그 로더
      agent_core/           에이전트 레지스트리 + 러너 (graph 모듈로 위임)
      workflow/             워크플로우 YAML 스키마 + 레지스트리
      graph/                워크플로우 상태 / 노드 / 컴파일러 (정적·동적 공용)
      auth/                 관리자 토큰 게이트 (Phase 3A 임시)
      persistence/          SQLite 모듈 — threads / runs / knowledge / catalog
      api/                  /chat (SSE) + 카탈로그 CRUD + 트레이스
    agents/                 에이전트 플러그인 (config.yaml + prompt.md) — built-in
    workflows/              워크플로우 정의 (YAML DAG, leaf 에이전트 조합) — built-in
    config/
      llm.yaml              LLM 프로바이더 / 모델 카탈로그
  user-frontend/            ← 일반 사용자용 — 채팅 + 카탈로그 조회 (read-only)
    package.json
    vite.config.ts          dev 서버 + /api → :8000 프록시
    src/
      App.tsx               레이아웃 (사이드바 + 메인)
      api/                  auth / chat / threads 클라이언트
      hooks/                useAgents, useChat
      components/           Sidebar / TopBar / MessageList / Composer 등
  admin-frontend/           ← 관리자용 — 에이전트/MCP/워크플로우/사용자 관리
    src/                    Phase 4 Stage 1
```

## Quickstart

```bash
# 1) Postgres 16 — docker-compose 가 multi_agent DB + 사용자/볼륨 준비
docker compose up -d postgres

cd backend

# 2) 의존성 설치 (.venv 자동 생성)
uv sync

# 3) API 키 + 부트스트랩 어드민 — .env 파일 생성
cat > .env <<'EOF'
GOOGLE_API_KEY=...
# ANTHROPIC_API_KEY=...
# OPENAI_API_KEY=...

JWT_SECRET=$(python -c "import secrets;print(secrets.token_urlsafe(48))")
ADMIN_EMAIL=admin@example.com
ADMIN_INITIAL_PASSWORD=changeme1234
EOF

# 4) 개발 서버 — 부팅 시 모든 테이블 init + 첫 어드민 계정 생성
uv run uvicorn app.main:app --reload
```

기본 DSN 은 `postgresql://multi_agent:multi_agent_dev@localhost:5433/multi_agent`
(docker-compose 와 일치). 다른 Postgres 인스턴스 쓰려면 `.env` 에 `POSTGRES_DSN`
오버라이드.

백엔드 단독 검증:
- `http://localhost:8000/health` — 등록된 모델 / 에이전트 목록
- `http://localhost:8000/docs` — Swagger UI 에서 `/chat` 호출 테스트

### Frontend

별도 터미널에서 (백엔드는 계속 켜진 상태):

```bash
cd user-frontend
npm install
npm run dev
```

`http://localhost:5173` 에서 콘솔 UI. 프록시가 `/api/*` → `http://localhost:8000/*` 로 보내므로 CORS 설정 불필요.

빌드 / 타입체크:
```bash
npm run typecheck    # tsc -b --noEmit
npm run build        # 프로덕션 번들 → dist/
```

## API

### `POST /chat`

Server-Sent Events 로 응답 토큰을 스트리밍한다.

요청 바디:
```json
{
  "agent": "chat_agent",
  "message": "내 이름은 X 야",
  "thread_id": "선택, 미지정시 자동 생성"
}
```

이벤트 타입:
- `thread` — 첫 이벤트, 사용된 `thread_id`. 같은 값으로 다음 요청 보내면 이전 대화 컨텍스트 유지
- `token` — 모델 출력 청크
- `error` — 에러 발생 시 `{"type": ..., "message": ...}`
- `done` — 스트림 종료

대화 상태는 SQLite (`backend/var/state.db`) 에 저장된다. LangGraph `AsyncSqliteSaver` 가 체크포인트(메시지 히스토리 + 그래프 상태) 를 담당하고, 별도의 `threads` 메타데이터 테이블이 사이드바 "최근 대화" 목록 (제목, 에이전트, 메시지 수, 갱신 시각) 을 채운다. 서버 재시작해도 스레드가 살아 있으며, 사이드바에서 클릭하면 이전 대화로 그대로 이어 쓸 수 있다.

## 에이전트 추가하기

`backend/agents/<agent_name>/` 폴더를 만들고 두 파일만 두면 부팅 시 자동 등록된다:

```yaml
# backend/agents/<agent_name>/config.yaml
name: <agent_name>
kind: agent                # 또는 "supervisor" — 라우팅용 노드
model: gemini-pro          # backend/config/llm.yaml 의 키 참조
temperature: 0.7
prompt: prompt.md
description: <한 줄 설명>

# kind: supervisor 일 때만 사용
delegates_to:
  - researcher
  - writer
  - coder
```

```markdown
# backend/agents/<agent_name>/prompt.md
You are ...
```

레지스트리 / 러너 코드는 건드리지 않는다. `kind: supervisor` 인 에이전트는 첫 LLM 호출에서 `delegates_to` 중 하나로 라우팅하고, 선택된 sub-agent 가 사용자에게 답한다. 프런트는 supervisor 만 사이드바에 노출하고, 실제 답변자는 메시지 라벨로 표시한다.

## MCP 도구 연결

`backend/config/mcp.yaml` 에 서버 등록 → 에이전트가 `mcp_servers: [<name>]` 로 화이트리스트.

```yaml
# backend/config/mcp.yaml
servers:
  filesystem:
    transport: stdio
    command: npx
    args: ["-y", "@modelcontextprotocol/server-filesystem", "~/agent-workspace"]
    description: 파일 읽기·쓰기·탐색
```

```yaml
# backend/agents/coder/config.yaml
name: coder
kind: agent
mcp_servers:
  - filesystem        # ← 이 에이전트가 사용할 서버
```

앱 부팅 시 모든 MCP 서버에 연결해서 도구 목록 한 번 가져오고 캐시. 에이전트 컴파일 시점에 화이트리스트로 필터링해서 ReAct 에이전트 `tools` 에 주입. 도구 호출/응답은 `tool_call` / `tool_result` SSE 이벤트로 프런트에 흘려보내고, 메시지 안에 인라인 카드로 펼쳐볼 수 있게 렌더.

지원 transport: `stdio` (서브프로세스), `sse`, `streamable_http`. 환경변수 + `~` 확장 지원.

## 워크플로우 추가하기

`backend/workflows/<name>.yaml` 파일 하나로 정적 DAG 정의 가능:

```yaml
name: research_brief
description: <한 줄 설명>

nodes:
  - id: research          # 노드 식별자 (그래프 안에서만 유효)
    agent: researcher     # 등록된 leaf 에이전트 이름
  - id: refine
    agent: writer

edges:
  - from: __start__
    to: research
  - from: research
    to: refine
  - from: refine
    to: __end__
```

부팅 시 자동 등록되어 `/chat` 의 `agent` 파라미터로 호출 가능 (워크플로우와 에이전트는 같은 네임스페이스, 워크플로우가 우선). 트레이스 인스펙터 (오른쪽 사이드 패널) 에서 실행 중 활성 노드가 실시간으로 강조됨.

## 동적 카탈로그 (관리자 API)

Phase 3A 부터 에이전트 / 워크플로우 / MCP 서버를 런타임에 추가·수정·삭제할 수 있다. YAML built-in 위에 DB user catalog (`backend/var/state.db`) 가 오버레이되며, **이름 충돌 시 DB 가 우선** — 관리자가 built-in 을 코드 변경 없이 덮어쓸 수 있다. YAML built-in 자체는 API 로 삭제 불가 (코드 버전관리 대상).

모든 mutating 엔드포인트는 `Authorization: Bearer $ADMIN_TOKEN` 필요. `ADMIN_TOKEN` 미설정 시 503 (closed-by-default).

| Method | Path | 설명 |
|---|---|---|
| POST | `/agents` | DB-backed 에이전트 생성 (409 중복) |
| PUT | `/agents/{name}` | 업서트 (built-in 이름이면 DB 오버레이 생성) |
| DELETE | `/agents/{name}` | DB row 삭제 (built-in 은 404) |
| GET | `/workflows` | 머지된 카탈로그 (source 표시) |
| POST | `/workflows` | 워크플로우 생성 — 노드/엣지 구조 검증 |
| PUT | `/workflows/{name}` | 업서트 |
| DELETE | `/workflows/{name}` | DB row 삭제 |
| POST | `/mcp` | MCP 서버 등록 (`requires_restart: true` 응답) |
| PUT | `/mcp/{name}` | 업서트 |
| DELETE | `/mcp/{name}` | DB row 삭제 |

에이전트·워크플로우 mutation 은 즉시 반영 (in-process 레지스트리 + 컴파일된 그래프 캐시 invalidate). MCP mutation 은 카탈로그만 갱신하고 서브프로세스 lifecycle 은 건드리지 않으므로 다음 프로세스 재시작에서 적용 — 응답에 `requires_restart: true` 가 포함된다.

```bash
curl -X POST http://localhost:8000/agents \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "my_agent",
    "model": "gemini-2.5-flash",
    "prompt": "You are ...",
    "description": "런타임 추가 예시"
  }'
```

### Phase 3B — 관리자 UI

관리자 페이지 (`admin-frontend`, dev 5175) 는 user-frontend 와 별도 프로젝트로 분리되어, 로그인 시 `role=admin` 만 접근 가능하다. 에이전트 / 워크플로우 / MCP / 사용자 4섹션 모두 CRUD 폼 모달을 제공.

각 행은 `yaml` (빌트인) / `db` (사용자 정의) 배지로 출처를 구분한다. 빌트인은 삭제 불가지만, 같은 이름으로 새 DB 항목을 만들면 DB 가 우선 적용되어 동작이 덮어써진다 — 코드 변경 없이 built-in 을 패치하는 경로.

### Phase 4 — 멀티유저 + 외부 OAuth

ADMIN_TOKEN Bearer 게이트는 **Phase 4 에서 완전히 제거**되었다. 이제 모든 API 는 이메일+비밀번호 로그인으로 발급되는 httpOnly JWT 쿠키 (`auth_token`) 로 인증되고, `role` (admin / user) 에 따라 mutation API 를 가드한다.

- **Stage 1** — 사용자 테이블 (`users`), bcrypt 해시 + JWT 세션, 부팅 시 첫 admin 자동 생성, 관리자 콘솔 분리. 인증 센터 (`/auth-center`) 에서 사용자가 본인 Google Workspace (Gmail / Calendar / Drive / 회의실) 에 OAuth 동의 → backend 가 사용자별 토큰 보관.
- **Stage 2** — 채팅 요청 시점에 ContextVar 로 `user_id` 를 set, MCP 도구 wrapper (`app/mcp/gws_token_injector.py`) 가 그 값을 invoke 시점에 자동 주입해 LLM 에게는 노출하지 않음. MCP subprocess 는 `GET /auth/gws/internal/token` (X-Internal-Token 헤더) 으로 사용자별 access_token 을 호출 시마다 fetch — 그래서 한 backend 인스턴스에서 여러 사용자가 동시에 자기 Gmail/Drive 에 접근.
- **Stage 3 (security hardening)** — OAuth 토큰은 Fernet 으로 application-level 암호화 저장 (`app/auth/secret_store.py`, 키는 `GWS_TOKEN_KEY` 또는 `JWT_SECRET` HKDF 파생). 연결 해제 시 `https://oauth2.googleapis.com/revoke` 를 호출해 Google 측에서도 즉시 무효화. `client_secret` 은 backend config 에서 한 번만 읽고 DB 행에는 둠. 3 개 GWS MCP 서버의 토큰 클라이언트는 `mcp_servers/_gws_common/gws_common/auth_client.py` 단일 모듈로 통합 (각 서버의 `auth.py` 는 SCOPES 와 service factory 정의만 ~15줄).
- **Stage 4 (Postgres 마이그레이션)** — SQLite → Postgres 16 (`docker-compose.yml` 의 dev 인스턴스 호스트 포트 5433). `langgraph-checkpoint-postgres` 의 `AsyncPostgresSaver` 로 thread 상태 영속. 단일 `asyncpg.Pool` 을 `app/db.py` 가 관리, 모든 persistence 모듈이 공유. JSON 필드는 JSONB.
- **Stage 5 (사용성 / 인증 가드)** — 챗 호출 직전 `required_gws_services_for(runnable)` 가 (agent.delegates_to / workflow.nodes 재귀하며) 필요 GWS 서비스 집합을 계산해 사용자가 인증 센터에서 연결 안 한 게 있으면 **LLM 호출 전에 차단** (이전엔 LLM 이 GWS 도구를 자연어로 hallucinate). 차단 메시지는 LangGraph 체크포인터에 `__AUTH_REQUIRED__` 마커 AIMessage 로 저장되어 스레드 재로드 시 동일 카드 렌더링. MCP wrapper 가 Gemini 의 `{kwargs: {...}}` schema 감싸기 quirk 를 unwrap.

OAuth client 셋업:
- Google Cloud Console → **OAuth 2.0 Client ID — Web application** (권장). Authorized redirect URI 에 `http://localhost:8000/auth/gws/callback` 등록. 다운로드한 JSON 을 `backend/config/gws_credentials.json` 으로 저장하거나 `GWS_OAUTH_CREDENTIALS_FILE` 로 경로 지정.
- 또는 **Desktop ('installed')** 클라이언트 — redirect URI 사전 등록 불필요. 백엔드가 자동으로 loopback (`http://127.0.0.1:8000/auth/gws/callback`) 을 사용해 Google 의 Desktop 정책으로 통과시킨다. 기존 `mcp_servers/gws_*/credentials.json` 도 fallback 으로 검색됨.

## 외부 에이전트 붙이기 (External agents)

따로 개발된 에이전트 (Python LangChain / LangGraph / CrewAI / 자체 framework / 다른 언어) 를 이 플랫폼에 붙이는 권장 패턴은 **MCP 서버로 self-wrap → 플랫폼은 MCP 도구로 소비** 입니다. 외부 에이전트는 자기 디렉토리에서 자기 venv 로 독립 실행되고, 공식 MCP SDK (`mcp[cli]` for Python, 또는 다른 언어용 SDK) 로 한 개 이상의 도구를 stdio / sse / streamable_http transport 로 노출합니다. 그 다음 위 표의 `POST /mcp` 또는 어드민 UI 의 `+ 새 MCP 서버` 로 등록.

| 장점 | 한계 |
|---|---|
| 언어·프레임워크 무관 | tool 호출이 request/response — 중간 토큰 스트리밍 X |
| 에이전트 코드와 플랫폼 deps 격리 | trace inspector 에 노드 1개로만 보임 (블랙박스) |
| 독립 배포 (에이전트 배포가 플랫폼 재배포와 분리) | 응답까지 10~30 초 걸리는 에이전트는 spinner UX |
| 기존 Phase 3A/3B MCP 등록 흐름 그대로 재사용 | 토큰 스트리밍 / 에이전트 내부 reasoning 노출 필요시 별도 SSE protocol 필요 |

## LLM 프로바이더 추가하기

1. `backend/config/llm.yaml` 의 `providers:` / `models:` 에 항목 추가
2. `backend/app/llm/factory.py` 의 `build_chat_model()` `match` 문에 새 `case` 한 개 추가

이 두 곳 외에 LLM 프로바이더를 알아야 하는 코드는 없다.

## Roadmap

- [x] Step 0 — 디렉토리 / 컨벤션 / LLM 팩토리 / 에이전트 레지스트리 골격
- [x] Step 1 — `/chat` SSE + LangGraph ReAct 단일 에이전트 + 인메모리 체크포인터
- [x] Step 2 — React + Vite 콘솔 UI (에이전트 선택, 토큰 스트리밍, thread 유지, 에러 인라인 표시)
- [x] Step 3 — 에이전트 실행을 그래프 노드 추상으로 리팩터 (정적/동적 공용 인프라)
- [x] Step 4 — 동적 워크플로우 (슈퍼바이저 + 서브에이전트 라우팅, LLM이 다음 단계 결정)
- [x] Step 5 — 정적 워크플로우 (YAML DAG → LangGraph 컴파일러, `backend/workflows/*.yaml`)
- [x] Step 6 (lite) — 트레이스 인스펙터 (그래프 토폴로지 + 활성 노드 실시간 강조)
- [ ] Step 6 (full) — 드래그&드롭 워크플로우 편집기 (필요해지면)

## After Foundation

| 트랙 | 상태 | 설명 |
|---|---|---|
| **MCP 통합** | ✅ v1 | filesystem MCP 서버 연동, 에이전트별 화이트리스트, 도구 호출/응답 SSE 이벤트, 프런트 inline 카드 렌더 |
| **영속 저장** | ✅ v1 | `AsyncSqliteSaver` 체크포인터 + `threads` 메타데이터 테이블, 사이드바 "최근 대화" 클릭 시 리플레이, 삭제 지원 (검색은 후속) |
| **관측성** | ✅ v1 | per-turn `runs` 테이블 + 이벤트 타임라인, 분석 대시보드 |
| **지식 베이스** | ✅ v1 | SQLite 벡터 스토어 + 자동 `search_<kb>` 도구 |
| **동적 카탈로그** | ✅ Phase 3A | YAML+DB 오버레이, ADMIN_TOKEN 게이트, 에이전트·워크플로우·MCP CRUD |
| **관리자 UI** | ✅ Phase 3B | 별도 admin-frontend (port 5175), 에이전트/워크플로우/MCP/사용자 CRUD 폼 모달, 출처 배지 |
| **인증/멀티유저** | ✅ Phase 4 (S1~S3) | bcrypt+JWT 쿠키 로그인, role 기반 게이트, 사용자별 GWS OAuth (PKCE + state JWT), 토큰 Fernet 암호화 + Google revoke, MCP 도구 user_id 자동 주입 |
| **Postgres 마이그레이션** | ✅ Phase 4 Stage 4 | SQLite → Postgres 16 (docker-compose), AsyncPostgresSaver, JSONB, 단일 asyncpg.Pool |
| **인증 가드 + 회의실 도구** | ✅ Phase 4 Stage 5 | LLM 호출 전 GWS 미연결 차단 (도구 hallucination 방지) + `room_availability` / `find_earliest_meeting_slot` 추가. 회의실 후보 필터 `GWS_BUILDING` / `GWS_ROOM_EXCLUDE_KEYWORDS` (resourceType 키워드 매칭, 하드코딩 없음) |
| 비주얼 워크플로우 편집기 | ⏳ Phase 3C | 드래그&드롭 노드/엣지 편집 |
| UX 폴리시 | ⏳ | 다크모드, syntax highlighting, 메시지 편집/재실행, 모바일 |
| 워크플로우 라이브러리 | ⏳ | 워크플로우 저장/공유/복제, 템플릿, 버전관리 |
