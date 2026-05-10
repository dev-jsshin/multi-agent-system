from dotenv import load_dotenv
from fastapi import FastAPI

from app.agent_core import load_agents
from app.api.chat import router as chat_router
from app.api.graph import router as graph_router
from app.llm import load_registry
from app.workflow import load_workflows

load_dotenv()

app = FastAPI(title="Multi-Agent System")
app.include_router(chat_router)
app.include_router(graph_router)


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
    }
