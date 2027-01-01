import os

import asyncpg
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from langchain_core.messages import AIMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, MessagesState, StateGraph

TEST_DSN = os.environ.get(
    "TEST_POSTGRES_DSN",
    "postgresql://multi_agent:multi_agent_dev@localhost:5433/multi_agent_test",
)
if not TEST_DSN.rsplit("/", 1)[-1].split("?")[0].endswith("_test"):
    raise RuntimeError("TEST_POSTGRES_DSN 은 이름이 _test 로 끝나는 DB 여야 합니다.")
os.environ["POSTGRES_DSN"] = TEST_DSN
os.environ.setdefault("JWT_SECRET", "test-secret-that-is-long-enough-for-hs256")

from app import db  # noqa: E402
from app.api import chat, runs, threads  # noqa: E402
from app.auth import SESSION_COOKIE  # noqa: E402
from app.auth.security import issue_token  # noqa: E402
from app.persistence import init_catalog, init_runs, init_threads  # noqa: E402
from app.persistence.users import create_user, init_users  # noqa: E402


@pytest.fixture
async def pool():
    conn = await asyncpg.connect(TEST_DSN)
    await conn.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
    await conn.close()

    pool = await db.init_pool()
    await init_users()
    await init_threads()
    await init_runs()
    await init_catalog()
    yield pool
    await db.close_pool()


@pytest.fixture
def app(pool, monkeypatch):
    """LLM 대신 받은 메시지 수를 답하는 그래프를 붙인 앱."""

    def reply(state: MessagesState):
        return {"messages": [AIMessage(content=f"{len(state['messages'])}번째")]}

    graph = StateGraph(MessagesState)
    graph.add_node("echo", reply)
    graph.add_edge(START, "echo")
    graph.add_edge("echo", END)
    runner = graph.compile(checkpointer=MemorySaver())

    monkeypatch.setattr(chat, "get_runner", lambda _: runner)
    monkeypatch.setattr(threads, "get_runner", lambda _: runner)
    monkeypatch.setattr(chat, "load_agents", lambda: {})
    monkeypatch.setattr(chat, "required_gws_services_for", lambda _: set())

    app = FastAPI()
    for module in (chat, threads, runs):
        app.include_router(module.router)
    return app


@pytest.fixture
async def login(app):
    clients = []

    async def _login(email: str, role: str = "user") -> AsyncClient:
        user = await create_user(email=email, password_hash="-", role=role)
        client = AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
            cookies={SESSION_COOKIE: issue_token(user_id=user.id, role=user.role)},
        )
        clients.append(client)
        return client

    yield _login
    for client in clients:
        await client.aclose()
