# Research Brief Agent — sample external agent

사내에서 개발한 에이전트를 멀티에이전트 플랫폼에 붙이는 패턴의 **표본**입니다. 자기 디렉토리에서 자기 venv·자기 deps 로 독립적으로 살고, MCP 서버로 자기 자신을 노출합니다. 플랫폼은 이 디렉토리 안의 코드를 알 필요가 없고, 그저 "MCP 서버 하나"로 연결합니다.

## 구조

```
examples/research_brief_agent/
  pyproject.toml      독립 deps (mcp + anthropic)
  agent.py            실제 에이전트 로직 — 3-step LLM 워크플로우
  server.py           MCP plumbing — agent.run_research 를 tool 로 노출
  .env.example        ANTHROPIC_API_KEY (필수)
```

`agent.py` 와 `server.py` 가 분리돼 있는 게 핵심입니다. `agent.py` 는 그대로 다른 형태의 진짜 사내 에이전트 (LangGraph / CrewAI / 자체 framework / RPC 호출…) 로 교체 가능하고, `server.py` 는 MCP plumbing 만 담당합니다.

## 무엇을 하나

도구 하나 — `research_brief(question)`. 내부적으로 3 단계 LLM 호출:

1. **Outline** — 질문을 3~5개의 sub-question 으로 분해
2. **Drill** — 각 sub-question 에 대해 한 문단 답변
3. **Synthesize** — 요약 / 핵심 발견 / 남은 의문 구조의 한국어 브리프로 합성

각 단계는 stderr 로 로그를 남기므로 stdio MCP 서브프로세스로 띄웠을 때 플랫폼 로그에서 진행 상황을 확인할 수 있습니다.

## 단독 실행

```bash
cd examples/research_brief_agent
uv sync
cp .env.example .env  # ANTHROPIC_API_KEY 채우기

# 옵션 1: MCP Inspector — 브라우저 UI 로 tool 테스트
uv run mcp dev server.py

# 옵션 2: 직접 stdio 서브프로세스 (플랫폼이 사용하는 방식)
uv run python server.py
```

옵션 1 이 손에 잡히는 검증 방법입니다 — Inspector 가 열리면 `research_brief` 도구를 호출해보고 실제 브리프가 돌아오는지 확인하세요.

## 플랫폼에 연결

플랫폼 콘솔 → **도구** 섹션 → **+ 새 MCP 서버** (관리자 토큰 필요):

| 필드 | 값 |
|---|---|
| name | `research_brief` |
| transport | `stdio` |
| command | `uv` |
| args | `["run", "--directory", "<이 폴더의 절대 경로>", "python", "server.py"]` |
| env | `ANTHROPIC_API_KEY=<키>` |
| description | 다단계 리서치 브리프 생성 |

저장 후 **백엔드 재시작** (서브프로세스 lifecycle 제약 — Phase 3A 응답에서 `requires_restart: true` 명시).

연결되면:
- **도구 섹션** 에서 `research_brief` 가 `사용자` 배지로 표시됨
- 임의의 프롬프트 에이전트 (예: `chat_agent`) 의 mcp_servers whitelist 에 `research_brief` 를 추가하면 그 LLM 이 필요할 때 도구로 호출
- 워크플로우 노드로도 사용 가능 (Phase 3C 비주얼 편집기 이후)

## 한계 — 알아둘 것

MCP tool 호출은 본질적으로 **request/response**. 내부에서 단계별 진행을 stderr 로 흘려도 플랫폼 UI 의 trace inspector 에는 노드 한 개로만 보이고, 중간 토큰은 스트리밍되지 않습니다. 응답까지 10~30초 걸릴 수 있어요.

이걸 풀려면:
- **MCP progress notifications** — 단계 단위 진행률 알림 (토큰 단위 X)
- **별도 SSE 프로토콜** — 사내 에이전트가 token / tool_call / tool_result 직접 emit (별도 트랙으로 검토 예정)

V1 은 spinner 로 충분합니다. 대부분 use case 가 그래요.

## 다음 변형 아이디어

`agent.py` 만 바꿔서 이 server 를 다른 에이전트로 변신시킬 수 있습니다:

- **Tool 사용 에이전트** — `anthropic.tools` 또는 LangGraph ReAct, web search 등 외부 도구 호출
- **DB 질의 에이전트** — sqlalchemy 로 사내 DB 읽고 자연어 답변
- **API 프록시 에이전트** — 사내 API 한 번 감싸 LLM 이 자연어로 호출
- **CrewAI / AutoGen / LangGraph** — 멀티 에이전트 framework 으로 작성된 기존 에이전트를 그대로 `run_research` 자리에 끼우기
