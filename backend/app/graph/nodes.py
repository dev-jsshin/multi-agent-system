"""Node primitives for workflow graphs.

Step 3 ships only `agent_node`: takes an `AgentDefinition` and returns a
LangGraph runnable that wraps a ReAct agent built through the LLM factory.
Tools are intentionally empty for now — MCP-backed tools are a separate
step. The wrapper is a compiled subgraph so streaming events propagate
upward through the outer workflow naturally (no manual fan-out needed).
"""
from __future__ import annotations

from langgraph.graph.state import CompiledStateGraph
from langgraph.prebuilt import create_react_agent

from app.agent_core.registry import AgentDefinition
from app.llm.factory import build_chat_model


def agent_node(definition: AgentDefinition) -> CompiledStateGraph:
    cfg = definition.config
    llm = build_chat_model(cfg.model, temperature=cfg.temperature)
    return create_react_agent(
        llm,
        tools=[],
        prompt=definition.prompt_text,
        name=cfg.name,
    )
