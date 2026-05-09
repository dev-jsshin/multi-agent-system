from dotenv import load_dotenv
from fastapi import FastAPI

from app.agent_core import load_agents
from app.api.chat import router as chat_router
from app.llm import load_registry

load_dotenv()

app = FastAPI(title="Multi-Agent System")
app.include_router(chat_router)


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "models": sorted(load_registry().models),
        "agents": sorted(load_agents()),
    }
