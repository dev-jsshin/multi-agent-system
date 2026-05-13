"""Postgres-backed vector store (Stage 4).

스키마는 의도적으로 최소 — `knowledge_documents` 와 `knowledge_chunks` 두
테이블에 임베딩은 JSONB array 로 저장. top-k 코사인 유사도는 NumPy 로 계산.
한 베이스당 10–50k 청크까지 무리 없고, 그 이상으로 가야 하면 pgvector 로 옮길 것.

향후 pgvector 마이그레이션 시 변경점:
    embedding 컬럼 타입을 vector(n) 으로 바꾸고 ivfflat / hnsw 인덱스 추가,
    search 의 in-memory cosine 계산을 `ORDER BY embedding <=> $1::vector` 로 치환.
"""
from __future__ import annotations

import asyncio
import json
import time
import uuid
from typing import Any

import numpy as np
from langchain_text_splitters import RecursiveCharacterTextSplitter
from pydantic import BaseModel

from app.db import acquire
from app.knowledge.embed import get_embeddings
from app.knowledge.registry import get_kb_config, load_knowledge_catalog


class DocumentInfo(BaseModel):
    id: str
    kb_name: str
    filename: str
    size_bytes: int
    uploaded_at: float
    chunk_count: int


async def init_knowledge() -> None:
    async with acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS knowledge_documents (
              id          TEXT PRIMARY KEY,
              kb_name     TEXT NOT NULL,
              filename    TEXT NOT NULL,
              size_bytes  BIGINT NOT NULL,
              uploaded_at DOUBLE PRECISION NOT NULL,
              chunk_count INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS knowledge_chunks (
              id        TEXT PRIMARY KEY,
              doc_id    TEXT NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
              kb_name   TEXT NOT NULL,
              position  INTEGER NOT NULL,
              content   TEXT NOT NULL,
              embedding JSONB NOT NULL
            )
            """
        )
        for sql in (
            "CREATE INDEX IF NOT EXISTS knowledge_documents_kb_idx "
            "ON knowledge_documents(kb_name, uploaded_at DESC)",
            "CREATE INDEX IF NOT EXISTS knowledge_chunks_kb_idx "
            "ON knowledge_chunks(kb_name)",
            "CREATE INDEX IF NOT EXISTS knowledge_chunks_doc_idx "
            "ON knowledge_chunks(doc_id)",
        ):
            await conn.execute(sql)


async def add_document(
    *, kb_name: str, filename: str, content: str
) -> DocumentInfo:
    """Chunk + embed + persist a document. Returns the inserted row."""
    cfg = get_kb_config(kb_name)
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=cfg.chunk_chars,
        chunk_overlap=cfg.chunk_overlap,
    )
    chunks = [c for c in splitter.split_text(content) if c.strip()]
    if not chunks:
        raise ValueError("문서에 인덱싱 가능한 텍스트가 없습니다.")

    embedder = get_embeddings(cfg.embedding_model)
    embeddings = await asyncio.to_thread(embedder.embed_documents, chunks)

    doc_id = uuid.uuid4().hex
    uploaded_at = time.time()
    size_bytes = len(content.encode("utf-8"))

    async with acquire() as conn:
        async with conn.transaction():
            await conn.execute(
                """
                INSERT INTO knowledge_documents
                  (id, kb_name, filename, size_bytes, uploaded_at, chunk_count)
                VALUES ($1, $2, $3, $4, $5, $6)
                """,
                doc_id,
                kb_name,
                filename,
                size_bytes,
                uploaded_at,
                len(chunks),
            )
            await conn.executemany(
                """
                INSERT INTO knowledge_chunks
                  (id, doc_id, kb_name, position, content, embedding)
                VALUES ($1, $2, $3, $4, $5, $6::jsonb)
                """,
                [
                    (uuid.uuid4().hex, doc_id, kb_name, i, text, json.dumps(vec))
                    for i, (text, vec) in enumerate(
                        zip(chunks, embeddings, strict=True)
                    )
                ],
            )

    return DocumentInfo(
        id=doc_id,
        kb_name=kb_name,
        filename=filename,
        size_bytes=size_bytes,
        uploaded_at=uploaded_at,
        chunk_count=len(chunks),
    )


async def list_documents(kb_name: str) -> list[DocumentInfo]:
    async with acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT id, kb_name, filename, size_bytes, uploaded_at, chunk_count
            FROM knowledge_documents
            WHERE kb_name = $1
            ORDER BY uploaded_at DESC
            """,
            kb_name,
        )
    return [DocumentInfo(**dict(r)) for r in rows]


async def get_document_chunks(doc_id: str, *, limit: int = 50) -> list[dict[str, Any]]:
    async with acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT id, position, content FROM knowledge_chunks
            WHERE doc_id = $1 ORDER BY position ASC LIMIT $2
            """,
            doc_id,
            limit,
        )
    return [dict(r) for r in rows]


async def delete_document(doc_id: str) -> bool:
    async with acquire() as conn:
        # chunks 는 FK ON DELETE CASCADE 로 따라서 삭제됨.
        result = await conn.execute(
            "DELETE FROM knowledge_documents WHERE id = $1", doc_id
        )
    return result.split()[-1] != "0"


async def stats_for(kb_name: str) -> dict[str, int]:
    async with acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT COUNT(*)::bigint AS docs,
                   COALESCE(SUM(chunk_count), 0)::bigint AS chunks,
                   COALESCE(SUM(size_bytes), 0)::bigint AS size
            FROM knowledge_documents WHERE kb_name = $1
            """,
            kb_name,
        )
    if not row:
        return {"documents": 0, "chunks": 0, "size_bytes": 0}
    return {
        "documents": int(row["docs"]),
        "chunks": int(row["chunks"]),
        "size_bytes": int(row["size"]),
    }


async def search(
    *, kb_name: str, query: str, k: int | None = None
) -> list[dict[str, Any]]:
    """Top-k semantic search inside one knowledge base."""
    catalog = load_knowledge_catalog()
    if kb_name not in catalog.bases:
        return []
    cfg = catalog.bases[kb_name]
    embedder = get_embeddings(cfg.embedding_model)

    q_vec = await asyncio.to_thread(embedder.embed_query, query)
    q = np.asarray(q_vec, dtype=np.float32)
    q_norm = float(np.linalg.norm(q))
    if q_norm == 0:
        return []
    q = q / q_norm

    async with acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT k.id, k.doc_id, k.position, k.content, k.embedding, d.filename
            FROM knowledge_chunks k
            JOIN knowledge_documents d ON k.doc_id = d.id
            WHERE k.kb_name = $1
            """,
            kb_name,
        )
    if not rows:
        return []

    def _as_list(v: Any) -> list:
        if isinstance(v, str):
            return json.loads(v)
        return list(v)

    embeddings = np.asarray(
        [_as_list(r["embedding"]) for r in rows], dtype=np.float32
    )
    norms = np.linalg.norm(embeddings, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    embeddings = embeddings / norms
    sims = embeddings @ q

    top_k = min(k or cfg.search_k, len(rows))
    idx = np.argpartition(-sims, top_k - 1)[:top_k]
    idx = idx[np.argsort(-sims[idx])]

    return [
        {
            "id": rows[i]["id"],
            "doc_id": rows[i]["doc_id"],
            "filename": rows[i]["filename"],
            "position": rows[i]["position"],
            "content": rows[i]["content"],
            "score": float(sims[i]),
        }
        for i in idx
    ]
