"""GET/POST /knowledge — knowledge base catalog + document management.

Read-only listing of bases (defined in config/knowledge.yaml) plus
per-base document upload, deletion, and search-test endpoints.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.agent_core import load_agents
from app.auth import require_auth
from app.knowledge import (
    add_document,
    delete_document,
    get_document_chunks,
    list_documents,
    load_knowledge_catalog,
    search,
    stats_for,
)

router = APIRouter(dependencies=[Depends(require_auth)])


class SearchRequest(BaseModel):
    query: str
    k: int | None = None


@router.get("/knowledge")
async def list_kbs() -> dict:
    catalog = load_knowledge_catalog()
    agents = load_agents()

    # Reverse index: which agents declare each base?
    consumers: dict[str, list[str]] = {}
    for agent_name, definition in agents.items():
        for kb in definition.config.knowledge:
            consumers.setdefault(kb, []).append(agent_name)

    bases: list[dict] = []
    for name, cfg in catalog.bases.items():
        s = await stats_for(name)
        bases.append(
            {
                "name": name,
                "description": cfg.description,
                "embedding_model": cfg.embedding_model,
                "chunk_chars": cfg.chunk_chars,
                "chunk_overlap": cfg.chunk_overlap,
                "search_k": cfg.search_k,
                "documents": s["documents"],
                "chunks": s["chunks"],
                "size_bytes": s["size_bytes"],
                "consumers": consumers.get(name, []),
            }
        )
    return {"bases": bases}


@router.get("/knowledge/{kb_name}/documents")
async def list_kb_documents(kb_name: str) -> dict:
    catalog = load_knowledge_catalog()
    if kb_name not in catalog.bases:
        raise HTTPException(status_code=404, detail=f"Unknown knowledge base {kb_name!r}.")
    docs = await list_documents(kb_name)
    return {"documents": [d.model_dump() for d in docs]}


@router.get("/knowledge/{kb_name}/documents/{doc_id}/chunks")
async def get_chunks(kb_name: str, doc_id: str) -> dict:
    catalog = load_knowledge_catalog()
    if kb_name not in catalog.bases:
        raise HTTPException(status_code=404, detail=f"Unknown knowledge base {kb_name!r}.")
    chunks = await get_document_chunks(doc_id)
    return {"chunks": chunks}


@router.post("/knowledge/{kb_name}/documents")
async def upload_document(
    kb_name: str,
    file: UploadFile | None = File(default=None),
    content: str | None = Form(default=None),
    filename: str | None = Form(default=None),
) -> dict:
    """Accept either a multipart file (text/markdown) or a `content`
    form field for paste-text uploads."""
    catalog = load_knowledge_catalog()
    if kb_name not in catalog.bases:
        raise HTTPException(status_code=404, detail=f"Unknown knowledge base {kb_name!r}.")

    if file is not None:
        raw = await file.read()
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError as e:
            raise HTTPException(
                status_code=400,
                detail=f"파일을 UTF-8 로 디코딩할 수 없습니다: {e}",
            ) from e
        name = file.filename or filename or "untitled.txt"
    elif content is not None:
        text = content
        name = filename or "pasted.txt"
    else:
        raise HTTPException(
            status_code=400,
            detail="`file` 또는 `content` 중 하나는 필수입니다.",
        )

    if not text.strip():
        raise HTTPException(status_code=400, detail="빈 문서는 추가할 수 없습니다.")

    try:
        info = await add_document(kb_name=kb_name, filename=name, content=text)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"인덱싱 실패: {e}") from e
    return info.model_dump()


@router.delete("/knowledge/{kb_name}/documents/{doc_id}")
async def remove_document(kb_name: str, doc_id: str) -> dict:
    catalog = load_knowledge_catalog()
    if kb_name not in catalog.bases:
        raise HTTPException(status_code=404, detail=f"Unknown knowledge base {kb_name!r}.")
    ok = await delete_document(doc_id)
    if not ok:
        raise HTTPException(status_code=404, detail=f"Unknown document {doc_id!r}.")
    return {"ok": True}


@router.post("/knowledge/{kb_name}/search")
async def search_kb(kb_name: str, body: SearchRequest) -> dict:
    catalog = load_knowledge_catalog()
    if kb_name not in catalog.bases:
        raise HTTPException(status_code=404, detail=f"Unknown knowledge base {kb_name!r}.")
    results = await search(kb_name=kb_name, query=body.query, k=body.k)
    return {"results": results}
