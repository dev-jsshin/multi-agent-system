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
    agents = load_agents()
    return {
        "status": "ok",
        "models": sorted(load_registry().models),
        "agents": [
            {
                "name": d.config.name,
                "kind": d.config.kind,
                "description": d.config.description,
                "delegates_to": d.config.delegates_to,
            }
            for d in agents.values()
        ],
    }
