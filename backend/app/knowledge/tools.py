"""Auto-generated `search_<kb>` LangChain tools.

For every knowledge base an agent declares in `config.yaml: knowledge`,
we generate a tool with that base's description and inject it
alongside MCP tools at agent-compile time.
"""
from __future__ import annotations

from typing import Any

from langchain_core.tools import StructuredTool
from pydantic import BaseModel, Field

from app.knowledge.registry import load_knowledge_catalog
from app.knowledge.store import search as kb_search


class _SearchInput(BaseModel):
    query: str = Field(description="자연어 검색 질의 — 한국어 또는 사용자 언어로 작성")


def _make_tool(name: str) -> StructuredTool:
    catalog = load_knowledge_catalog()
    cfg = catalog.bases[name]
    description = (
        cfg.description
        or f"`{name}` 지식 베이스에서 관련 내용을 검색합니다."
    )
    full_description = (
        f"{description} "
        f"가장 관련 있는 상위 {cfg.search_k}개 청크를 반환합니다."
    )

    async def _arun(query: str) -> str:
        results: list[dict[str, Any]] = await kb_search(kb_name=name, query=query)
        if not results:
            return f"({name}) 일치하는 문서를 찾지 못했습니다."
        lines: list[str] = []
        for i, r in enumerate(results, start=1):
            lines.append(
                f"[{i}] {r['filename']} · score {r['score']:.3f}\n{r['content']}"
            )
        return "\n\n---\n\n".join(lines)

    return StructuredTool.from_function(
        coroutine=_arun,
        name=f"search_{name}",
        description=full_description,
        args_schema=_SearchInput,
    )


def tools_for(kb_names: list[str]) -> list[StructuredTool]:
    """Return tools for the named bases. Unknown names are skipped so a
    single typo in `config.yaml` doesn't take the whole agent offline."""
    catalog = load_knowledge_catalog()
    out: list[StructuredTool] = []
    for name in kb_names:
        if name not in catalog.bases:
            continue
        out.append(_make_tool(name))
    return out
