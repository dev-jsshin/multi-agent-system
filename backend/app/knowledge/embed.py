"""Embedding factory.

Single entry point so the rest of the codebase doesn't import provider
SDKs directly. Right now Google's `text-embedding-004` is the only
provider; OpenAI's `text-embedding-3-small` would slot in by adding a
match arm + the matching SDK init.
"""
from __future__ import annotations

from functools import lru_cache

from langchain_core.embeddings import Embeddings


_GOOGLE_PREFIXES = ("text-embedding", "gemini-embedding", "embedding-")


@lru_cache(maxsize=8)
def get_embeddings(model: str) -> Embeddings:
    bare = model.removeprefix("models/")
    if bare.startswith(_GOOGLE_PREFIXES):
        from langchain_google_genai import GoogleGenerativeAIEmbeddings

        full = model if model.startswith("models/") else f"models/{bare}"
        return GoogleGenerativeAIEmbeddings(model=full)
    raise ValueError(
        f"Unsupported embedding model {model!r}. "
        "Add it to app.knowledge.embed.get_embeddings.",
    )
