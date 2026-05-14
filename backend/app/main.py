# IMPORTANT: .env 는 모든 `from app.*` import 보다 먼저 로드해야 한다.
# `app.auth.security` 가 모듈 import 시점에 `os.environ["JWT_SECRET"]` 을 읽어
# 캐시하기 때문이다. 순서가 어긋나면 매 재기동마다 임시 JWT_SECRET 이 생성되고
# 그것으로 파생된 Fernet 키가 달라져 user_gws_tokens 의 ciphertext 가 영구
# 복호화 불능 상태가 된다 (= "재기동하면 인증이 사라진다" 증상).
from dotenv import load_dotenv

load_dotenv()

from contextlib import AsyncExitStack, asynccontextmanager  # noqa: E402

from fastapi import FastAPI  # noqa: E402
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver  # noqa: E402

from app.agent_core import load_agents, load_agents_async  # noqa: E402
from app.api.agents import router as agents_router  # noqa: E402
from app.api.auth import router as auth_router  # noqa: E402
from app.api.chat import router as chat_router  # noqa: E402
from app.api.graph import router as graph_router  # noqa: E402
from app.api.gws import router as gws_router  # noqa: E402
from app.api.knowledge import router as knowledge_router  # noqa: E402
from app.api.mcp import router as mcp_router  # noqa: E402
from app.api.runs import router as runs_router  # noqa: E402
from app.api.threads import router as threads_router  # noqa: E402
from app.api.workflows import router as workflows_router  # noqa: E402
from app.auth import bootstrap_admin  # noqa: E402
from app.db import close_pool, dsn, init_pool  # noqa: E402
from app.graph import set_checkpointer  # noqa: E402
from app.knowledge import init_knowledge  # noqa: E402
from app.llm import load_registry  # noqa: E402
from app.mcp import load_mcp_catalog_async  # noqa: E402
from app.mcp import server_status as mcp_server_status  # noqa: E402
from app.mcp import shutdown as mcp_shutdown  # noqa: E402
from app.mcp import startup as mcp_startup  # noqa: E402
from app.api.rpa import router as rpa_router  # noqa: E402
from app.persistence import (  # noqa: E402
    init_catalog,
    init_rpa_scripts,
    init_runs,
    init_threads,
)
from app.persistence.gws_tokens import init_gws_tokens  # noqa: E402
from app.persistence.users import init_users  # noqa: E402
from app.workflow import load_workflows, load_workflows_async  # noqa: E402


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Wire up everything that needs an async lifecycle:

    - Postgres connection pool (모든 persistence 모듈이 공유)
    - LangGraph Postgres checkpointer (thread 별 state 영속)
    - 부트스트랩 schema init + admin 계정
    - MCP server 서브프로세스 시작
    """
    async with AsyncExitStack() as stack:
        # 1) DB 풀 먼저 — 그 위에 모든 init_* / checkpointer 가 의존.
        await init_pool()
        stack.push_async_callback(close_pool)

        # 2) LangGraph Postgres checkpointer.
        checkpointer = await stack.enter_async_context(
            AsyncPostgresSaver.from_conn_string(dsn())
        )
        await checkpointer.setup()  # 필요한 internal 테이블 생성.
        set_checkpointer(checkpointer)

        # 3) Application 테이블 — users 먼저 (다른 테이블이 FK).
        await init_users()
        await init_threads()
        await init_runs()
        await init_knowledge()
        await init_catalog()
        await init_gws_tokens()
        await init_rpa_scripts()
        await bootstrap_admin()

        # Warm in-process registry caches with the YAML+DB merge before
        # any request is served (and before MCP startup needs to read the
        # merged server list to know which subprocesses to launch).
        await load_mcp_catalog_async()
        await load_agents_async()
        await load_workflows_async()

        await mcp_startup()
        # Playwright 매니저 — RPA 디자이너 세션이 backend 의 long-lived process 에
        # 머물도록. lifespan 동안 단일 인스턴스 유지.
        from app.rpa import shutdown_playwright, startup_playwright

        await startup_playwright()
        stack.push_async_callback(shutdown_playwright)
        try:
            yield
        finally:
            await mcp_shutdown()


app = FastAPI(title="Multi-Agent System", lifespan=lifespan)
app.include_router(auth_router)
app.include_router(gws_router)
app.include_router(chat_router)
app.include_router(graph_router)
app.include_router(threads_router)
app.include_router(mcp_router)
app.include_router(runs_router)
app.include_router(knowledge_router)
app.include_router(agents_router)
app.include_router(workflows_router)
app.include_router(rpa_router)


@app.get("/health")
async def health() -> dict[str, object]:
    # custom_agents 행 한 번 fetch 해서 owner_id 매핑 (cached registry 에 없어서).
    # frontend 가 이 owner_id 로 사용자 본인 / 시스템 에이전트를 구분 표시.
    from app.persistence import list_custom_agents

    custom = {row["name"]: row.get("owner_id") for row in await list_custom_agents()}
    return {
        "status": "ok",
        "models": sorted(load_registry().models),
        "agents": [
            {
                "name": d.config.name,
                "kind": d.config.kind,
                "category": d.config.category,
                "description": d.config.description,
                "delegates_to": d.config.delegates_to,
                "mcp_servers": d.config.mcp_servers,
                "source": d.source,
                "owner_id": custom.get(d.config.name),
            }
            for d in load_agents().values()
        ],
        "workflows": [
            {
                "name": wf.name,
                "description": wf.description,
                "nodes": [
                    {"id": n.id, "agent": n.agent, "label": n.label or n.id}
                    for n in wf.nodes
                ],
                "source": wf.source,
            }
            for wf in load_workflows().values()
        ],
        "mcp_servers": mcp_server_status(),
    }
