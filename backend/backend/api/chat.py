"""POST /chat — server-sent events stream of a single agent's response.

Body: { "agent": <agent_name>, "message": <user text>, "thread_id": <optional> }

Events:
  - "token"  : streamed text chunks from the chat model
  - "error"  : exception message
  - "done"   : end-of-stream marker
"""
from __future__ import annotations

import json
import uuid
from typing import AsyncIterator

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from backend.agent_core import get_runner

router = APIRouter()


class ChatRequest(BaseModel):
    agent: str
    message: str
    thread_id: str = Field(default_factory=lambda: uuid.uuid4().hex)


@router.post("/chat")
async def chat(req: ChatRequest) -> EventSourceResponse:
    runner = get_runner(req.agent)
    config = {"configurable": {"thread_id": req.thread_id}}
    inputs = {"messages": [{"role": "user", "content": req.message}]}

    async def event_stream() -> AsyncIterator[dict]:
        yield {"event": "thread", "data": req.thread_id}
        try:
            async for event in runner.astream_events(inputs, config=config, version="v2"):
                if event["event"] != "on_chat_model_stream":
                    continue
                chunk = event["data"].get("chunk")
                if chunk is None:
                    continue
                text = _extract_text(chunk.content)
                if text:
                    yield {"event": "token", "data": text}
        except Exception as exc:  # noqa: BLE001 — surface any agent error to the client
            yield {"event": "error", "data": json.dumps({"type": type(exc).__name__, "message": str(exc)})}
        yield {"event": "done", "data": ""}

    return EventSourceResponse(event_stream())


def _extract_text(content: object) -> str:
    """Chat model chunk content may be str or a list of content blocks (Anthropic-style)."""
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
