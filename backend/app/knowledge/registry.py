"""Knowledge base catalog loader (`backend/config/knowledge.yaml`).

A *knowledge base* is a named collection of documents. Each agent
declares which bases it can read from via `knowledge: [<name>, ...]` in
its `config.yaml`; the corresponding `search_<name>` tools are then
auto-injected at agent compile time.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import yaml
from pydantic import BaseModel, Field


class KnowledgeBaseConfig(BaseModel):
    description: str | None = None
    # Embedding provider/model. For now Google text-embedding-004
    # (768 dims, free with GOOGLE_API_KEY) is the only supported choice;
    # the field exists so swapping to text-embedding-3-small is a config
    # change later.
    embedding_model: str = "gemini-embedding-001"
    # Chunking knobs
    chunk_chars: int = 600
    chunk_overlap: int = 80
    # How many chunks the search tool returns by default
    search_k: int = 4


class KnowledgeCatalog(BaseModel):
    bases: dict[str, KnowledgeBaseConfig] = Field(default_factory=dict)


DEFAULT_KNOWLEDGE_PATH = Path("config/knowledge.yaml")


@lru_cache(maxsize=1)
def load_knowledge_catalog(path: Path | None = None) -> KnowledgeCatalog:
    path = path or DEFAULT_KNOWLEDGE_PATH
    if not path.exists():
        return KnowledgeCatalog()
    data = yaml.safe_load(path.read_text()) or {}
    return KnowledgeCatalog.model_validate(data)


def get_kb_config(name: str) -> KnowledgeBaseConfig:
    catalog = load_knowledge_catalog()
    if name not in catalog.bases:
        raise KeyError(f"Unknown knowledge base {name!r}. Known: {sorted(catalog.bases)}")
    return catalog.bases[name]
