from contextlib import AsyncExitStack, asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from app.agent_core import load_agents
from app.api.agents import router as agents_router
from app.api.chat import router as chat_router
from app.api.graph import router as graph_router
from app.api.knowledge import router as knowledge_router
from app.api.mcp import router as mcp_router
from app.api.runs import router as runs_router
from app.api.threads import router as threads_router
from app.graph import set_checkpointer
from app.llm import load_registry
from app.mcp import server_status as mcp_server_status, shutdown as mcp_shutdown, startup as mcp_startup
from app.knowledge import init_knowledge
from app.persistence import init_runs, init_threads
from app.persistence.threads import DB_PATH
from app.workflow import load_workflows

load_dotenv()


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Wire up everything that needs an async lifecycle:

    - SQLite checkpointer (LangGraph state per thread, survives restart)
    - Threads metadata table (sidebar listing)
    - MCP server connections (tool discovery)
    """
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)

    async with AsyncExitStack() as stack:
        checkpointer = await stack.enter_async_context(
            AsyncSqliteSaver.from_conn_string(str(DB_PATH))
        )
        set_checkpointer(checkpointer)
        await init_threads()
        await init_runs()
        await init_knowledge()

        await mcp_startup()
        try:
            yield
        finally:
            await mcp_shutdown()


app = FastAPI(title="Multi-Agent System", lifespan=lifespan)
app.include_router(chat_router)
app.include_router(graph_router)
app.include_router(threads_router)
app.include_router(mcp_router)
app.include_router(runs_router)
app.include_router(knowledge_router)
app.include_router(agents_router)


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "models": sorted(load_registry().models),
        "agents": [
            {
                "name": d.config.name,
                "kind": d.config.kind,
                "description": d.config.description,
                "delegates_to": d.config.delegates_to,
                "mcp_servers": d.config.mcp_servers,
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
            }
            for wf in load_workflows().values()
        ],
        "mcp_servers": mcp_server_status(),
    }
