"""요청 단위 사용자 컨텍스트 — MCP 도구가 호출 시점의 사용자를 알아야 할 때
참조한다.

문제: MCP 도구는 부팅 때 한 번 로드되는 long-lived BaseTool 객체. 도구 호출
경로 (LLM → LangGraph → Tool.invoke → MCP subprocess) 는 사용자 식별 정보를
명시적으로 전달하지 않는다. ContextVar 는 asyncio 태스크 단위로 스코프되므로
chat 요청 진입 시 set, MCP 도구 wrapper 가 invoke 시점에 get 하는 패턴으로
사용한다.

설정자: `app.api.chat` (요청 시작 시 인증된 user.id 를 set).
참조자: `app.mcp.gws_token_injector` (gws_* 도구 wrapper).
"""
from __future__ import annotations

from contextvars import ContextVar

_current_user_id: ContextVar[int | None] = ContextVar(
    "current_user_id", default=None
)


def set_current_user_id(user_id: int | None) -> object:
    """Returns a Token that can be passed to `reset_current_user_id`."""
    return _current_user_id.set(user_id)


def get_current_user_id() -> int | None:
    return _current_user_id.get()


def reset_current_user_id(token: object) -> None:
    _current_user_id.reset(token)  # type: ignore[arg-type]
