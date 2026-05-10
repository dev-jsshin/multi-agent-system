"""POST /chat — server-sent events stream of an agent (or supervisor) reply.

Body: { "agent": <agent_name>, "message": <user text>, "thread_id": <optional> }

Events:
  - "thread"     : the thread_id used (first event, before any tokens)
  - "agent_step" : a leaf agent has begun producing content. Data is its
                   name. Used by the client to update which sub-agent is
                   "talking" — useful when the user picked a supervisor
                   that delegates to specialists.
  - "token"      : streamed text chunks from the chat model
  - "error"      : exception payload (json: {type, message})
  - "done"       : end-of-stream marker
"""
from __future__ import annotations

import json
import uuid
from typing import AsyncIterator

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app.agent_core import get_runner, load_agents
from app.persistence import upsert_thread

router = APIRouter()

# Internal LangGraph node names that should never surface to the client.
# `agent` and `tools` are emitted by `create_react_agent`'s prebuilt graph;
# leaking them would briefly relabel the message bubble to "agent".
_INTERNAL_NODES = {"__start__", "__end__", "agent", "tools"}


class ChatRequest(BaseModel):
    agent: str
    message: str
    thread_id: str = Field(default_factory=lambda: uuid.uuid4().hex)


@router.post("/chat")
async def chat(req: ChatRequest) -> EventSourceResponse:
    runner = get_runner(req.agent)
    config = {"configurable": {"thread_id": req.thread_id}}
    inputs = {"messages": [{"role": "user", "content": req.message}]}

    # Names of agents whose `kind` is "supervisor". We do not surface
    # `agent_step` events for these because supervisors do not produce
    # user-visible content — they only route.
    agents = load_agents()
    supervisor_nodes = {
        name for name, d in agents.items() if d.config.kind == "supervisor"
    }

    async def event_stream() -> AsyncIterator[dict]:
        yield {"event": "thread", "data": req.thread_id}
        # Persist thread metadata up-front so the sidebar populates the
        # moment the user hits send, even if they navigate away or the LLM
        # call fails partway through.
        try:
            await upsert_thread(
                thread_id=req.thread_id,
                agent=req.agent,
                user_message=req.message,
            )
        except Exception:  # noqa: BLE001 — never block the stream on metadata writes
            pass

        current_leaf: str | None = None
        try:
            async for event in runner.astream_events(inputs, config=config, version="v2"):
                kind = event["event"]
                metadata = event.get("metadata") or {}
                node = metadata.get("langgraph_node")

                # Tell the client which active node is producing content
                # so the message bubble label matches the real responder.
                # We accept any non-internal, non-supervisor node — that
                # covers leaf agents in supervisor graphs *and* node ids
                # used inside YAML workflows (e.g. "research", "refine").
                if (
                    kind == "on_chain_start"
                    and node
                    and node not in _INTERNAL_NODES
                    and node not in supervisor_nodes
                    and node != current_leaf
                ):
                    current_leaf = node
                    yield {"event": "agent_step", "data": node}

                if kind == "on_chat_model_stream":
                    chunk = event["data"].get("chunk")
                    if chunk is None:
                        continue
                    # Suppress chunks emitted by a supervisor (its LLM call
                    # is a structured-output tool call, not user-visible
                    # prose).
                    if node and node in supervisor_nodes:
                        continue
                    text = _extract_text(chunk.content)
                    if text:
                        yield {"event": "token", "data": text}

                # MCP / LangChain tool invocations — surface them so the
                # frontend can render an inline "tool used" card per call.
                if kind == "on_tool_start":
                    yield {
                        "event": "tool_call",
                        "data": json.dumps(
                            {
                                "id": str(event.get("run_id", "")),
                                "name": event.get("name") or "tool",
                                "args": _coerce_jsonable(
                                    event.get("data", {}).get("input"),
                                ),
                                "node": node,
                            }
                        ),
                    }
                elif kind == "on_tool_end":
                    yield {
                        "event": "tool_result",
                        "data": json.dumps(
                            {
                                "id": str(event.get("run_id", "")),
                                "result": _truncate(
                                    _coerce_jsonable(
                                        event.get("data", {}).get("output"),
                                    ),
                                    1500,
                                ),
                            }
                        ),
                    }
        except Exception as exc:  # noqa: BLE001 — surface any agent error to the client
            yield {
                "event": "error",
                "data": json.dumps({"type": type(exc).__name__, "message": str(exc)}),
            }
        yield {"event": "done", "data": ""}

    return EventSourceResponse(event_stream())


def _extract_text(content: object) -> str:
    """Chat model chunk content may be str or a list of content blocks."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for block in content:
            if isinstance(block, dict) and block.get("type") == "text":
                parts.append(block.get("text", ""))
            elif isinstance(block, str):
                parts.append(block)
        return "".join(parts)
    return ""


def _coerce_jsonable(value: object) -> object:
    """Best-effort conversion of arbitrary tool input/output into something
    json.dumps can serialize. LangChain occasionally hands us message
    objects or pydantic models in these payloads."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, dict):
        return {str(k): _coerce_jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_coerce_jsonable(v) for v in value]
    # Pydantic v2
    if hasattr(value, "model_dump"):
        try:
            return _coerce_jsonable(value.model_dump())
        except Exception:  # noqa: BLE001
            pass
    return str(value)


def _truncate(value: object, max_chars: int) -> object:
    if isinstance(value, str) and len(value) > max_chars:
        return value[:max_chars] + f"… (+{len(value) - max_chars} chars)"
    return value
