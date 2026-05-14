"""GWS MCP 도구의 `user_id` 자동 주입 래퍼.

문제:
    GWS MCP 서버 (gws_mail / gws_drive / gws_booking) 의 모든 도구는
    호출 사용자별로 다른 OAuth 토큰을 써야 하므로 첫 인자로 `user_id`
    를 받는다. 그러나 LLM 에게 user_id 를 직접 노출하면:
      (a) 잘못된 값을 넣을 수 있고 (실제로 0 으로 채워 다른 사용자 토큰을 요청한 사례 발생)
      (b) prompt injection 으로 다른 사용자 토큰을 사용하게 만들 수 있음.

해결:
    부팅 시 MCP 어댑터가 노출한 BaseTool 들을 한 겹 더 래핑한다.
    래퍼는 args_schema 에서 user_id 를 제거 (LLM 에게는 보이지 않음)
    하고, invoke 시점에 ContextVar 에 set 된 현재 요청의 user_id 를
    args 에 끼워넣어 원본 도구에 위임한다.

구현 노트:
    - langchain_core 의 `StructuredTool.from_function` 으로 새 도구를 만든다.
      subclass BaseTool 방식은 Pydantic v2 의 `inner: BaseTool` 필드 검증
      이슈로 인스턴스화에 실패할 수 있어 피한다.
    - args_schema 에서 user_id 필드만 빼고 새 Pydantic 모델 생성.
    - pydantic v1 (`__fields__`) / v2 (`model_fields`) 양쪽 셰입 모두 처리.

적용 범위:
    config/mcp.yaml 의 server name 이 ``gws_`` 로 시작하는 모든 서버.
"""
from __future__ import annotations

import logging
from typing import Any

from langchain_core.tools import BaseTool, StructuredTool
from pydantic import BaseModel, ConfigDict, create_model

from app.auth.context import get_current_user_id

logger = logging.getLogger(__name__)

_GWS_PREFIX = "gws_"
_INJECTED_FIELD = "user_id"

# `gws_*` 외에도 user_id 자동 주입이 필요한 user-scoped MCP 서버 (사용자 본인의
# 자원에만 접근하는 서버 — 세션 / 스크립트 등). 이 set 에 추가하면 wrapper 가
# user_id 인자를 LLM 시야에서 가려 ContextVar 에서 자동 주입한다.
_USER_SCOPED_NON_GWS = frozenset({"browser_automation"})


def _field_names(schema: Any) -> set[str]:
    """Pydantic v1 / v2 / dict 셰입을 모두 핸들."""
    if schema is None:
        return set()
    if hasattr(schema, "model_fields"):
        return set(schema.model_fields.keys())  # type: ignore[union-attr]
    if hasattr(schema, "__fields__"):
        return set(schema.__fields__.keys())  # type: ignore[union-attr]
    if isinstance(schema, dict):
        # JSON Schema 셰입: {"type": "object", "properties": {...}}
        props = schema.get("properties") or {}
        return set(props.keys())
    return set()


def _strip_user_id(schema: Any) -> Any:
    """`user_id` 필드만 제거한 새 Pydantic 모델 반환. v1/v2 모두 처리. 원본 변경 없음."""
    if schema is None:
        return None

    # Pydantic v2
    if hasattr(schema, "model_fields"):
        fields = {}
        for name, info in schema.model_fields.items():  # type: ignore[union-attr]
            if name == _INJECTED_FIELD:
                continue
            fields[name] = (info.annotation, info)
        return create_model(  # type: ignore[call-overload]
            f"{schema.__name__}NoUser",
            __config__=ConfigDict(arbitrary_types_allowed=True),
            **fields,
        )

    # Pydantic v1
    if hasattr(schema, "__fields__"):
        try:
            from pydantic.v1 import (
                create_model as create_model_v1,  # type: ignore[import-not-found]
            )
        except Exception:  # noqa: BLE001
            create_model_v1 = create_model  # 마지막 fallback
        v1_fields = {}
        for name, info in schema.__fields__.items():  # type: ignore[union-attr]
            if name == _INJECTED_FIELD:
                continue
            v1_fields[name] = (info.outer_type_, info.field_info)
        return create_model_v1(  # type: ignore[no-any-return]
            f"{schema.__name__}NoUser", **v1_fields
        )

    # 그 외 (dict 등) — 원본 그대로 (래핑 효과 없음)
    return schema


class _MissingUserIdError(RuntimeError):
    """ContextVar 가 비어 있는데 호출이 들어왔을 때 — 운영 실수.
    명시적으로 폭발시켜 다른 사용자 토큰 leakage 차단."""


def _resolve_user_id(tool_name: str) -> int:
    uid = get_current_user_id()
    if uid is None:
        raise _MissingUserIdError(
            f"Tool {tool_name!r} requires user context — "
            "called outside an authenticated chat request."
        )
    return uid


def is_gws_server(name: str) -> bool:
    """이름이 historical — 실제 의미는 "user_id 자동 주입 필요한 user-scoped 서버"
    (`gws_*` prefix + `_USER_SCOPED_NON_GWS` set)."""
    return name.startswith(_GWS_PREFIX) or name in _USER_SCOPED_NON_GWS


def wrap_if_gws(server_name: str, tool: BaseTool) -> BaseTool:
    """`gws_*` 서버 도구이면 user_id 자동 주입 래퍼로 감싼다. 그 외는 그대로."""
    if not is_gws_server(server_name):
        return tool

    names = _field_names(tool.args_schema)
    if _INJECTED_FIELD not in names:
        logger.info(
            "MCP wrap skip: %s.%s has no '%s' field (fields=%s)",
            server_name,
            tool.name,
            _INJECTED_FIELD,
            sorted(names),
        )
        return tool

    new_schema = _strip_user_id(tool.args_schema)

    def _unwrap_gemini_kwargs(kwargs: dict[str, Any]) -> dict[str, Any]:
        """Gemini quirk: tool args 를 `kwargs` key 안에 한 번 감싸 보내는 경우가
        있다 (특히 3.x 계열 + langchain-mcp-adapters 조합). 해당 패턴이면 펴서
        flat dict 로 복원. 정상 호출이면 그대로 통과."""
        if (
            len(kwargs) == 1
            and "kwargs" in kwargs
            and isinstance(kwargs["kwargs"], dict)
        ):
            return dict(kwargs["kwargs"])
        return kwargs

    async def _ainvoke(**kwargs: Any) -> Any:
        kwargs = _unwrap_gemini_kwargs(kwargs)
        kwargs[_INJECTED_FIELD] = _resolve_user_id(tool.name)
        return await tool.ainvoke(kwargs)

    def _invoke(**kwargs: Any) -> Any:
        kwargs = _unwrap_gemini_kwargs(kwargs)
        kwargs[_INJECTED_FIELD] = _resolve_user_id(tool.name)
        return tool.invoke(kwargs)

    wrapped = StructuredTool.from_function(
        func=_invoke,
        coroutine=_ainvoke,
        name=tool.name,
        description=tool.description,
        args_schema=new_schema if isinstance(new_schema, type) and issubclass(
            new_schema, BaseModel
        ) else None,
    )
    logger.info(
        "MCP wrap: %s.%s — stripped %r from LLM-visible schema",
        server_name,
        tool.name,
        _INJECTED_FIELD,
    )
    return wrapped
