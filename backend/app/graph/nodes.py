"""Node primitives for workflow graphs.

Three node kinds:

- `agent_node`         — leaf, wraps a ReAct agent built via the LLM
                         factory. Streaming events propagate naturally
                         because we use `create_react_agent`'s compiled
                         subgraph as-is.
- `supervisor_node`    — one-shot router. Picks one sub-agent via
                         `with_structured_output` and returns
                         `Command(goto=<sub-agent>)`.
- `orchestrator_node`  — iterative router. After each worker returns,
                         re-evaluates and either routes again or FINISH
                         (= `Command(goto=END)`). Bounded by
                         `max_iterations` to keep the loop sane.

Tools are intentionally empty for routers — MCP-backed tools are wired
into leaf agents only.
"""
from __future__ import annotations

import os
from collections.abc import Callable
from datetime import datetime
from typing import Any, Literal
from zoneinfo import ZoneInfo

from langchain_core.messages import SystemMessage
from langgraph.constants import END
from langgraph.graph.state import CompiledStateGraph
from langgraph.prebuilt import create_react_agent
from langgraph.types import Command
from pydantic import BaseModel, Field

from app.agent_core.registry import AgentDefinition
from app.graph.state import WorkflowState
from app.knowledge import knowledge_tools_for
from app.llm.factory import build_chat_model
from app.mcp import tools_for as mcp_tools_for

# Single source for "what time is it" in agent prompts. LLM 들이 학습 시점 기준의
# 날짜를 가정하지 않게 매 노드 호출마다 fresh 하게 system message 앞에 붙인다.
# "내일", "다음주 화요일" 같은 상대 표현을 정확히 ISO 시각으로 변환하기 위함.
_WEEKDAY_KR = ["월", "화", "수", "목", "금", "토", "일"]


def _runtime_context_prefix() -> str:
    tz_name = os.environ.get("APP_TIMEZONE", "Asia/Seoul")
    now = datetime.now(ZoneInfo(tz_name))
    return (
        "# 런타임 컨텍스트 (시스템 자동 주입, 매 턴 갱신)\n"
        f"- 현재 시각: {now.isoformat(timespec='seconds')}\n"
        f"- 타임존: {tz_name}\n"
        f"- 요일: {_WEEKDAY_KR[now.weekday()]}요일\n"
        "- '오늘/내일/이번 주' 같은 상대 표현은 위 시각 기준으로 절대 ISO 8601 로 변환해 사용한다.\n\n"
    )


def _make_prompt_builder(base: str) -> Callable[[WorkflowState], list]:
    """Callable form for create_react_agent — runtime context prepended per call."""

    def build(state: WorkflowState) -> list:
        sys = SystemMessage(content=_runtime_context_prefix() + base)
        return [sys, *state["messages"]]

    return build


def agent_node(
    definition: AgentDefinition,
) -> CompiledStateGraph | Callable[[WorkflowState], Any]:
    """Leaf agent — handles a request directly.

    With tools (MCP servers / knowledge bases) the agent is built as a
    LangGraph ReAct subgraph (`create_react_agent`). Without tools it
    falls back to a single direct model call, bypassing the ReAct loop
    entirely. Reason: gemini models in particular tend to emit empty
    responses when re-invoked through `create_react_agent` with no
    tools (the orchestrator routes back to the worker, the subgraph
    re-enters with the same conversation, gemini decides "already
    answered" and returns 0 tokens — orchestrator gets stuck looping
    until max_iterations).
    """
    cfg = definition.config
    llm = build_chat_model(cfg.model, temperature=cfg.temperature)
    tools: list = []
    if cfg.mcp_servers:
        tools.extend(mcp_tools_for(cfg.mcp_servers))
    if cfg.knowledge:
        tools.extend(knowledge_tools_for(cfg.knowledge))

    if not tools:
        return _direct_call_node(definition, llm)

    return create_react_agent(
        llm,
        tools=tools,
        prompt=_make_prompt_builder(definition.prompt_text),
        name=cfg.name,
    )


def _direct_call_node(
    definition: AgentDefinition, llm: Any
) -> Callable[[WorkflowState], Any]:
    """Tool-less agent — one shot through the model, return AIMessage.

    Provider-specific quirks (e.g. Gemini's strict turn-taking contract
    that breaks multi-agent handoff) live in `app/llm/adapters.py`, not
    here — this function just talks to whatever BaseChatModel the
    factory hands us.
    """
    cfg = definition.config
    base_prompt = definition.prompt_text

    async def call(state: WorkflowState) -> dict[str, Any]:
        system = SystemMessage(content=_runtime_context_prefix() + base_prompt)
        response = await llm.ainvoke([system, *state["messages"]])
        try:
            response.name = cfg.name
        except Exception:  # noqa: BLE001
            pass
        return {"messages": [response]}

    return call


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
    base_prompt = definition.prompt_text

    async def call(state: WorkflowState) -> Command:
        system = SystemMessage(content=_runtime_context_prefix() + base_prompt)
        messages = [system, *state["messages"]]
        decision: Route = await llm_route.ainvoke(messages)
        target = decision.agent if decision.agent in delegates else delegates[0]
        # Hand off without injecting a note into the conversation: the API
        # layer surfaces routing via the dedicated `agent_step` SSE event,
        # so a "→ coder: …" note inside `messages` would only pollute the
        # sub-agent's prompt context (some models echo the label back).
        return Command(goto=target)

    return call


def orchestrator_node(
    definition: AgentDefinition,
) -> Callable[[WorkflowState], Any]:
    """Iterative router. Re-entered after every worker completes; decides
    whether to route again (a different worker, or the same one with
    follow-up work) or to FINISH the conversation.

    Termination guards (in priority order):
      1. LLM emits action='FINISH' → END
      2. AI messages produced since the last HumanMessage exceed
         `max_iterations` → forced END (loop runaway protection)
      3. LLM picks an unknown next_agent → fallback to first delegate
    """
    cfg = definition.config
    delegates = list(cfg.delegates_to)
    if not delegates:
        raise ValueError(
            f"Orchestrator {cfg.name!r} has empty delegates_to — nothing to route to.",
        )
    max_iter = max(1, cfg.max_iterations)
    delegates_str = ", ".join(delegates)

    class Decision(BaseModel):
        action: Literal["ROUTE", "FINISH"] = Field(
            description=(
                "ROUTE: hand off to one of the workers for the next step. "
                "FINISH: the user's request has been fully satisfied; end "
                "the conversation and return the latest worker output."
            ),
        )
        next_agent: str | None = Field(
            default=None,
            description=(
                "Required when action='ROUTE'. Must be exactly one of: "
                f"{delegates_str}. Ignored when action='FINISH'."
            ),
        )
        reason: str = Field(
            description=(
                "One short sentence in the user's language explaining the "
                "decision (why route to this worker, or why finish now)."
            ),
        )

    llm = build_chat_model(cfg.model, temperature=cfg.temperature)
    llm_route = llm.with_structured_output(Decision)
    base_prompt = definition.prompt_text

    async def call(state: WorkflowState) -> Command:
        system = SystemMessage(content=_runtime_context_prefix() + base_prompt)
        msgs = state["messages"]
        # Count AI hops since the last user turn — bounds the loop without
        # needing extra state. Each delegate produces ≥1 AI message before
        # returning to the orchestrator.
        ai_since_user = 0
        for m in reversed(msgs):
            if m.type == "human":
                break
            if m.type == "ai":
                ai_since_user += 1
        if ai_since_user >= max_iter:
            return Command(goto=END)

        decision: Decision = await llm_route.ainvoke([system, *msgs])
        if decision.action == "FINISH":
            return Command(goto=END)
        target = (
            decision.next_agent
            if decision.next_agent in delegates
            else delegates[0]
        )
        return Command(goto=target)

    return call
