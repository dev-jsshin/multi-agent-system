"""Build runnable LangGraph agents from agent definitions.

The runner is the bridge between the static plugin definition (config.yaml +
prompt.md) and an executable LangGraph agent. Tools are not wired yet — that
happens once MCP integration lands. Conversation memory is provided by an
in-process MemorySaver keyed by `thread_id`.
"""
from __future__ import annotations

from functools import lru_cache

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph.state import CompiledStateGraph
from langgraph.prebuilt import create_react_agent

from backend.agent_core.registry import get_agent
from backend.llm.factory import build_chat_model

_checkpointer = MemorySaver()


@lru_cache(maxsize=None)
def get_runner(agent_name: str) -> CompiledStateGraph:
    definition = get_agent(agent_name)
    cfg = definition.config
    llm = build_chat_model(cfg.model, temperature=cfg.temperature)
    return create_react_agent(
        llm,
        tools=[],
        prompt=definition.prompt_text,
        checkpointer=_checkpointer,
        name=cfg.name,
    )
