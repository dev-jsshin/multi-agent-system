"""Node primitives for workflow graphs.

Two node kinds for now:

- `agent_node`     — leaf, wraps a ReAct agent built via the LLM factory.
                     Streaming events propagate naturally because we use
                     `create_react_agent`'s compiled subgraph as-is.
- `supervisor_node`— routing, asks the LLM via `with_structured_output`
                     which sub-agent should handle the request, then
                     returns a `Command(goto=<sub-agent>)` so the parent
                     graph dispatches to the chosen leaf.

Tools are intentionally empty for now — MCP-backed tools are a separate
step.
"""
from __future__ import annotations

from collections.abc import Callable
from typing import Any

from langchain_core.messages import SystemMessage
from langgraph.graph.state import CompiledStateGraph
from langgraph.prebuilt import create_react_agent
from langgraph.types import Command
from pydantic import BaseModel, Field

from app.agent_core.registry import AgentDefinition
from app.graph.state import WorkflowState
from app.llm.factory import build_chat_model
from app.mcp import tools_for as mcp_tools_for


def agent_node(definition: AgentDefinition) -> CompiledStateGraph:
    """Leaf agent — handles a request directly.

    Tools come from MCP servers declared in the agent's config under
    `mcp_servers`. If no servers are declared, the agent is tool-less
    and simply replies with the model.
    """
    cfg = definition.config
    llm = build_chat_model(cfg.model, temperature=cfg.temperature)
    tools = mcp_tools_for(cfg.mcp_servers) if cfg.mcp_servers else []
    return create_react_agent(
        llm,
        tools=tools,
        prompt=definition.prompt_text,
        name=cfg.name,
    )


def supervisor_node(
    definition: AgentDefinition,
) -> Callable[[WorkflowState], Any]:
    """Routing node — picks one sub-agent and returns a `Command(goto=…)`.

    The supervisor never produces a user-visible answer; it only emits a
    short routing note (so the trace explains *why* a particular sub-agent
    was selected) and hands control off via LangGraph's `Command` API.
    """
    cfg = definition.config
    delegates = list(cfg.delegates_to)
    if not delegates:
        raise ValueError(
            f"Supervisor {cfg.name!r} has empty delegates_to — nothing to route to.",
        )

    delegates_str = ", ".join(delegates)

    class Route(BaseModel):
        agent: str = Field(
            description=(
                "Name of the sub-agent that should answer. "
                f"Must be exactly one of: {delegates_str}."
            ),
        )
        reason: str = Field(
            description="One short sentence explaining the choice, in the user's language.",
        )

    llm = build_chat_model(cfg.model, temperature=cfg.temperature)
    llm_route = llm.with_structured_output(Route)
    system = SystemMessage(content=definition.prompt_text)

    async def call(state: WorkflowState) -> Command:
        messages = [system, *state["messages"]]
        decision: Route = await llm_route.ainvoke(messages)
        target = decision.agent if decision.agent in delegates else delegates[0]
        # Hand off without injecting a note into the conversation: the API
        # layer surfaces routing via the dedicated `agent_step` SSE event,
        # so a "→ coder: …" note inside `messages` would only pollute the
        # sub-agent's prompt context (some models echo the label back).
        return Command(goto=target)

    return call
