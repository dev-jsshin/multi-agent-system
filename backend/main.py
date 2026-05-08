from dotenv import load_dotenv
from fastapi import FastAPI

from backend.agent_core import load_agents
from backend.llm import load_registry

load_dotenv()

app = FastAPI(title="Multi-Agent System")


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "models": sorted(load_registry().models),
        "agents": sorted(load_agents()),
    }
