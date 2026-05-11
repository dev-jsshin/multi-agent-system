"""Provider-level adapters — quirks isolated at the LLM boundary.

These wrap a freshly-built chat model so call sites (direct invoke,
create_react_agent, with_structured_output, streaming) all benefit
without each one needing to know about the underlying API contract.

If you find yourself adding a `if provider == 'foo'` check at a call
site, lift it into here instead.
"""
from __future__ import annotations

from collections.abc import AsyncIterator, Iterator, Sequence
from typing import Any

from langchain_core.callbacks import (
    AsyncCallbackManagerForLLMRun,
    CallbackManagerForLLMRun,
)
from langchain_core.messages import BaseMessage, HumanMessage
from langchain_core.outputs import ChatGenerationChunk, ChatResult
from langchain_google_genai import ChatGoogleGenerativeAI

# ─────────────────────────── Gemini ─────────────────────────── #

# Why this adapter exists:
#
# Gemini's generateContent API contract requires the last element of
# `contents` to be user-role. If it's model-role, gemini returns
# `finish_reason=STOP` with empty content (the model interprets the
# input as "I just spoke, nothing new to respond to"). Anthropic and
# OpenAI APIs treat the same input as "continue producing as the
# assistant" and respond normally.
#
# Multi-agent orchestration patterns naturally hand the conversation
# off worker → worker, so the message history at each handoff ends with
# the previous worker's AIMessage. Without this adapter every
# gemini-backed worker after the first would silently return empty,
# making the orchestrator loop forever (or until max_iterations).
#
# Fix: when the last message in the input is AI, append a synthetic
# HumanMessage instructing the model to continue. The synthetic is
# added only to the model's input — never to LangGraph's persisted
# state — so chat replay stays clean.

_HANDOFF_PROMPT = (
    "위 대화 맥락을 이어받아 system prompt 의 지침대로 다음 응답을 생성하세요. "
    "직전 메시지가 다른 에이전트의 출력이라면 그것을 입력 자료로 사용하세요."
)


def _maybe_inject_handoff(messages: Sequence[BaseMessage]) -> list[BaseMessage]:
    out = list(messages)
    if out and out[-1].type == "ai":
        out.append(HumanMessage(content=_HANDOFF_PROMPT))
    return out


class _GeminiHandoffChat(ChatGoogleGenerativeAI):
    """Subclass that injects the handoff prompt at every call boundary
    (sync / async / streaming). All four methods chain straight back to
    the parent — only the messages list is preprocessed."""

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        return super()._generate(
            _maybe_inject_handoff(messages), stop, run_manager, **kwargs
        )

    async def _agenerate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: AsyncCallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        return await super()._agenerate(
            _maybe_inject_handoff(messages), stop, run_manager, **kwargs
        )

    def _stream(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> Iterator[ChatGenerationChunk]:
        return super()._stream(
            _maybe_inject_handoff(messages), stop, run_manager, **kwargs
        )

    async def _astream(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: AsyncCallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> AsyncIterator[ChatGenerationChunk]:
        async for chunk in super()._astream(
            _maybe_inject_handoff(messages), stop, run_manager, **kwargs
        ):
            yield chunk


def gemini_handoff_adapter(base: ChatGoogleGenerativeAI) -> ChatGoogleGenerativeAI:
    """Convert a stock ChatGoogleGenerativeAI into the handoff-safe variant.

    Done by re-instantiating with the original constructor params copied
    over, so all configured options (model, temperature, safety settings,
    etc.) carry through. We can't just patch in place because Pydantic
    BaseModels disallow setting arbitrary attributes after init.
    """
    return _GeminiHandoffChat(**base.model_dump(exclude_unset=True))
