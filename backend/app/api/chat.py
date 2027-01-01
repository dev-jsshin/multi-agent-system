"""POST /chat — server-sent events stream of an agent / router reply.

Body: { "agent": <agent_name>, "message": <user text>, "thread_id": <optional> }

Events:
  - "thread"      : the thread_id used (first event)
  - "run"         : the run_id assigned to this turn (second event)
  - "agent_step"  : a leaf agent has begun producing content. Data is
                    its name. Used to relabel the active message bubble
                    in supervisor / orchestrator graphs.
  - "token"       : streamed text chunks from the chat model
  - "tool_call"   : tool invocation started
  - "tool_result" : tool invocation finished
  - "error"       : exception payload (json: {type, message})
  - "done"        : end-of-stream marker
"""
from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends
from langchain_core.messages import AIMessage, HumanMessage
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app.agent_core import get_runner, load_agents
from app.auth import current_user, require_auth
from app.auth.context import reset_current_user_id, set_current_user_id
from app.auth.gws import SERVICES, required_gws_services_for
from app.persistence import RunRecorder, new_run_id, upsert_thread
from app.persistence.gws_tokens import list_user_services
from app.persistence.users import UserRow

router = APIRouter(dependencies=[Depends(require_auth)])

# Internal LangGraph node names that should never surface to the client.
# `agent` and `tools` are emitted by `create_react_agent`'s prebuilt graph;
# leaking them would briefly relabel the message bubble to "agent".
_INTERNAL_NODES = {"__start__", "__end__", "agent", "tools"}


class ChatRequest(BaseModel):
    agent: str
    message: str
    thread_id: str = Field(default_factory=lambda: uuid.uuid4().hex)


@router.post("/chat")
async def chat(
    req: ChatRequest, me: UserRow = Depends(current_user)
) -> EventSourceResponse:
    # Ownership 가드 — 다른 사용자가 만든 개인 에이전트로는 채팅 금지.
    # 시스템 에이전트 (owner_id IS NULL) / 본인 소유 / admin 은 통과.
    from app.persistence import get_custom_agent_owner

    owner = await get_custom_agent_owner(req.agent)
    # owner == False 이면 DB 행 없음 = YAML 빌트인 → 통과.
    # owner is None 이면 시스템 (DB-defined but no owner) → 통과.
    # 그 외에는 개인 소유 → 본인 또는 admin 만 통과.
    # bool 은 int 의 하위 타입이라 isinstance(owner, int) 로는 False 를 못 거른다.
    is_personal = owner is not None and owner is not False
    if is_personal and owner != me.id and me.role != "admin":
        from fastapi import HTTPException, status

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Agent {req.agent!r} belongs to another user.",
        )

    runner = get_runner(req.agent)
    config = {"configurable": {"thread_id": req.thread_id}}
    inputs = {"messages": [{"role": "user", "content": req.message}]}

    # Names of agents whose `kind` is a router (supervisor or orchestrator).
    # We do not surface `agent_step` events for these — they don't produce
    # user-visible content; they only emit a structured-output routing
    # decision. Their token stream is suppressed below for the same reason.
    agents = load_agents()
    router_nodes = {
        name
        for name, d in agents.items()
        if d.config.kind in ("supervisor", "orchestrator")
    }

    run_id = new_run_id()
    recorder = RunRecorder(
        run_id=run_id,
        thread_id=req.thread_id,
        agent=req.agent,
        user_message=req.message,
    )

    async def event_stream() -> AsyncIterator[dict]:
        # 도구 호출 시점에 활성 user.id 를 ContextVar 에서 읽을 수 있도록 세팅.
        # MCP 도구 wrapper (`app.mcp.gws_token_injector`) 가 이 값을 참조한다.
        ctx_token = set_current_user_id(me.id)
        # 사이드바가 새 대화를 즉시 보여주도록 thread/run DB 행을 SSE 첫 이벤트
        # 전에 commit. 이 순서를 뒤집으면 클라이언트가 thread id 받자마자
        # GET /threads 를 호출했을 때 행이 아직 없어서 새 대화가 누락됨
        # (다른 항목 클릭 후 refresh 해야 보이는 증상).
        try:
            await upsert_thread(
                thread_id=req.thread_id,
                agent=req.agent,
                user_message=req.message,
            )
        except Exception:  # noqa: BLE001
            pass
        await recorder.begin()

        yield {"event": "thread", "data": req.thread_id}
        yield {"event": "run", "data": run_id}

        # Pre-flight — 이 runnable 이 호출할 GWS 도구가 있는데 사용자가 인증
        # 센터에서 연결을 안 했다면 LLM 을 부르기 전에 멈춘다. 모델 호출 자체를
        # 피해야 도구 hallucination ("Tool Call: ..." 자연어 위조) 이 안 일어남.
        required = required_gws_services_for(req.agent)
        if required:
            connected_rows = await list_user_services(me.id)
            connected = {r.service for r in connected_rows}
            missing = required - connected
            if missing:
                missing_payload = [
                    {
                        "service": s,
                        "label": SERVICES[s].label if s in SERVICES else s,
                    }
                    for s in sorted(missing)
                ]
                message_text = (
                    "이 에이전트를 사용하려면 인증 센터에서 다음 서비스를 "
                    "먼저 연결해야 합니다: "
                    + ", ".join(
                        SERVICES[s].label for s in sorted(missing) if s in SERVICES
                    )
                )
                payload = {
                    "type": "auth_required",
                    "message": message_text,
                    "missing": missing_payload,
                    "redirect": "/auth-center",
                }
                # 채팅 이력에도 남도록 LangGraph state 에 user 메시지 + auth-required
                # 마커가 담긴 assistant 메시지를 함께 저장. content 첫 줄에 sentinel +
                # JSON 페이로드 → `/threads/{id}` reload 시 그 자리에서 같은 카드 렌더.
                marker = "__AUTH_REQUIRED__" + json.dumps(
                    {"message": message_text, "missing": missing_payload,
                     "redirect": "/auth-center"},
                    ensure_ascii=False,
                )
                try:
                    await runner.aupdate_state(
                        config,
                        {
                            "messages": [
                                HumanMessage(content=req.message),
                                AIMessage(content=marker, name=req.agent),
                            ]
                        },
                    )
                except Exception:  # noqa: BLE001 — 이력 저장 실패해도 알림은 계속
                    pass
                yield {"event": "error", "data": json.dumps(payload)}
                await recorder.finish(status="error", error="auth_required")
                yield {"event": "done", "data": ""}
                reset_current_user_id(ctx_token)
                return

        current_leaf: str | None = None
        last_entered_node: str | None = None
        final_status = "complete"
        final_error: str | None = None
        try:
            async for event in runner.astream_events(inputs, config=config, version="v2"):
                kind = event["event"]
                metadata = event.get("metadata") or {}
                node = metadata.get("langgraph_node")

                # Tell the client which active node is producing content
                # so the message bubble label matches the real responder.
                if (
                    kind == "on_chain_start"
                    and node
                    and node not in _INTERNAL_NODES
                    and node not in router_nodes
                    and node != current_leaf
                ):
                    current_leaf = node
                    recorder.add_agent_step(node)
                    yield {"event": "agent_step", "data": node}

                # Top-level node entry. LangGraph fires on_chain_start
                # twice for compiled-subgraph nodes — once for the outer
                # parent-graph slot, once for the inner subgraph that
                # `create_react_agent` builds with the same name. Both
                # carry name == langgraph_node. Dedupe by skipping
                # immediate consecutive entries to the same node; loop
                # revisits (orchestrator → writer → orchestrator →
                # writer) still count distinctly because the orchestrator
                # entry in between resets the tracker.
                if (
                    kind == "on_chain_start"
                    and node
                    and node not in _INTERNAL_NODES
                    and event.get("name") == node
                    and last_entered_node != node
                ):
                    recorder.add_node_visit(node)
                    last_entered_node = node

                if kind == "on_chat_model_stream":
                    chunk = event["data"].get("chunk")
                    if chunk is None:
                        continue
                    if node and node in router_nodes:
                        continue
                    text = _extract_text(chunk.content)
                    if text:
                        yield {"event": "token", "data": text}

                if kind == "on_chat_model_end":
                    output = event.get("data", {}).get("output")
                    usage = _extract_usage(output)
                    if usage:
                        recorder.add_token_usage(node, usage[0], usage[1])

                # MCP / LangChain tool invocations.
                if kind == "on_tool_start":
                    name = event.get("name") or "tool"
                    args = _coerce_jsonable(event.get("data", {}).get("input"))
                    recorder.add_tool_call(name, node, _preview(args))
                    yield {
                        "event": "tool_call",
                        "data": json.dumps(
                            {
                                "id": str(event.get("run_id", "")),
                                "name": name,
                                "args": args,
                                "node": node,
                            }
                        ),
                    }
                elif kind == "on_tool_end":
                    name = event.get("name") or "tool"
                    result = _coerce_jsonable(event.get("data", {}).get("output"))
                    recorder.add_tool_result(name, node, _preview(result))
                    yield {
                        "event": "tool_result",
                        "data": json.dumps(
                            {
                                "id": str(event.get("run_id", "")),
                                "result": _truncate(result, 1500),
                            }
                        ),
                    }
        except Exception as exc:  # noqa: BLE001
            final_status = "error"
            final_error = f"{type(exc).__name__}: {exc}"
            yield {
                "event": "error",
                "data": json.dumps({"type": type(exc).__name__, "message": str(exc)}),
            }
        finally:
            reset_current_user_id(ctx_token)
        await recorder.finish(status=final_status, error=final_error)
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


def _preview(value: object, n: int = 200) -> str:
    """Compact textual preview for the run event log."""
    try:
        s = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    except Exception:  # noqa: BLE001
        s = str(value)
    return s[:n]


def _extract_usage(output: object) -> tuple[int, int] | None:
    """Pull (input_tokens, output_tokens) out of an AIMessage or chat result.

    LangChain attaches `usage_metadata` to the final AIMessage of a model
    call. Different providers populate slightly different shapes; this
    helper handles the common cases.
    """
    if output is None:
        return None
    usage = getattr(output, "usage_metadata", None)
    if isinstance(usage, dict):
        return int(usage.get("input_tokens") or 0), int(usage.get("output_tokens") or 0)
    # Some providers expose response_metadata.token_usage instead
    rm = getattr(output, "response_metadata", None)
    if isinstance(rm, dict):
        u = rm.get("token_usage") or rm.get("usage")
        if isinstance(u, dict):
            inp = u.get("prompt_tokens") or u.get("input_tokens") or 0
            out = u.get("completion_tokens") or u.get("output_tokens") or 0
            return int(inp), int(out)
    return None
