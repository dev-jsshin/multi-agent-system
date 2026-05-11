"""LLM provider factory — the single dispatch point for all chat model construction.

Adding a new provider:
  1. Add an entry under `providers:` in config/llm.yaml
  2. Add models under `models:` referencing that provider
  3. Add a `case` branch in `build_chat_model`
Nothing else in the codebase should know which provider a model comes from.

Provider-level adapters (e.g. `_GeminiHandoffAdapter`) live in this file
too so that quirks of a given provider are intercepted at construction
time and every call site (direct invoke, create_react_agent,
with_structured_output, streaming) inherits the fix automatically — no
per-call-site patches.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from langchain_core.language_models import BaseChatModel
from pydantic import BaseModel


class ProviderSpec(BaseModel):
    api_key_env: str | None = None
    region: str | None = None


class ModelSpec(BaseModel):
    provider: str
    model: str


class LLMRegistry(BaseModel):
    providers: dict[str, ProviderSpec]
    models: dict[str, ModelSpec]


DEFAULT_REGISTRY_PATH = Path("config/llm.yaml")


@lru_cache(maxsize=1)
def load_registry(path: Path | None = None) -> LLMRegistry:
    path = path or DEFAULT_REGISTRY_PATH
    with path.open() as f:
        data = yaml.safe_load(f)
    return LLMRegistry.model_validate(data)


def build_chat_model(
    model_key: str,
    *,
    temperature: float = 0.0,
    **kwargs: Any,
) -> BaseChatModel:
    registry = load_registry()
    if model_key not in registry.models:
        raise ValueError(
            f"Unknown model_key {model_key!r}. Known keys: {sorted(registry.models)}"
        )
    spec = registry.models[model_key]

    match spec.provider:
        case "anthropic":
            from langchain_anthropic import ChatAnthropic

            return ChatAnthropic(model=spec.model, temperature=temperature, **kwargs)
        case "openai":
            from langchain_openai import ChatOpenAI

            return ChatOpenAI(model=spec.model, temperature=temperature, **kwargs)
        case "google":
            from langchain_google_genai import ChatGoogleGenerativeAI

            from app.llm.adapters import gemini_handoff_adapter

            base = ChatGoogleGenerativeAI(
                model=spec.model, temperature=temperature, **kwargs
            )
            return gemini_handoff_adapter(base)
        case _:
            raise ValueError(f"Unsupported provider: {spec.provider!r}")
