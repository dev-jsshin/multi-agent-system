"""SQLite-backed vector store.

Schema is intentionally minimal — three tables sharing the same
`state.db` as threads/runs, with embeddings stored as JSON blobs and
top-k cosine similarity computed in NumPy at query time. Fine up to
~10–50k chunks per base; swap in `sqlite-vec` or a dedicated vector
store later if scale demands it.
"""
from __future__ import annotations

import json
import time
import uuid
from typing import Any

import aiosqlite
import numpy as np
from langchain_text_splitters import RecursiveCharacterTextSplitter
from pydantic import BaseModel

from app.knowledge.embed import get_embeddings
from app.knowledge.registry import get_kb_config, load_knowledge_catalog
from app.persistence.threads import DB_PATH

CREATE_DOCS_SQL = """
CREATE TABLE IF NOT EXISTS knowledge_documents (
  id TEXT PRIMARY KEY,
  kb_name TEXT NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploaded_at REAL NOT NULL,
  chunk_count INTEGER NOT NULL DEFAULT 0
);
"""

CREATE_CHUNKS_SQL = """
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  kb_name TEXT NOT NULL,
  position INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding TEXT NOT NULL
);
"""

CREATE_INDEXES = [
    "CREATE INDEX IF NOT EXISTS knowledge_documents_kb_idx ON knowledge_documents(kb_name, uploaded_at DESC);",
    "CREATE INDEX IF NOT EXISTS knowledge_chunks_kb_idx ON knowledge_chunks(kb_name);",
    "CREATE INDEX IF NOT EXISTS knowledge_chunks_doc_idx ON knowledge_chunks(doc_id);",
]


class DocumentInfo(BaseModel):
    id: str
    kb_name: str
    filename: str
    size_bytes: int
    uploaded_at: float
    chunk_count: int


async def init_knowledge() -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(CREATE_DOCS_SQL)
        await db.execute(CREATE_CHUNKS_SQL)
        for sql in CREATE_INDEXES:
            await db.execute(sql)
        await db.commit()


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
    # langchain Embeddings API: embed_documents is sync; run in a thread
    # to avoid blocking the event loop.
    import asyncio

    embeddings = await asyncio.to_thread(embedder.embed_documents, chunks)

    doc_id = uuid.uuid4().hex
    uploaded_at = time.time()

    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT INTO knowledge_documents "
            "(id, kb_name, filename, size_bytes, uploaded_at, chunk_count) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (doc_id, kb_name, filename, len(content.encode("utf-8")), uploaded_at, len(chunks)),
        )
        for i, (text, vec) in enumerate(zip(chunks, embeddings, strict=True)):
            await db.execute(
                "INSERT INTO knowledge_chunks "
                "(id, doc_id, kb_name, position, content, embedding) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (
                    uuid.uuid4().hex,
                    doc_id,
                    kb_name,
                    i,
                    text,
                    json.dumps(vec),
                ),
            )
        await db.commit()

    return DocumentInfo(
        id=doc_id,
        kb_name=kb_name,
        filename=filename,
        size_bytes=len(content.encode("utf-8")),
        uploaded_at=uploaded_at,
        chunk_count=len(chunks),
    )


async def list_documents(kb_name: str) -> list[DocumentInfo]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, kb_name, filename, size_bytes, uploaded_at, chunk_count "
            "FROM knowledge_documents WHERE kb_name = ? "
            "ORDER BY uploaded_at DESC",
            (kb_name,),
        ) as cur:
            rows = await cur.fetchall()
    return [DocumentInfo(**dict(r)) for r in rows]


async def get_document_chunks(doc_id: str, *, limit: int = 50) -> list[dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, position, content FROM knowledge_chunks "
            "WHERE doc_id = ? ORDER BY position ASC LIMIT ?",
            (doc_id, limit),
        ) as cur:
            rows = await cur.fetchall()
    return [dict(r) for r in rows]


async def delete_document(doc_id: str) -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("DELETE FROM knowledge_chunks WHERE doc_id = ?", (doc_id,))
        cur = await db.execute("DELETE FROM knowledge_documents WHERE id = ?", (doc_id,))
        await db.commit()
        return (cur.rowcount or 0) > 0


async def stats_for(kb_name: str) -> dict[str, int]:
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute(
            "SELECT COUNT(*), COALESCE(SUM(chunk_count), 0), COALESCE(SUM(size_bytes), 0) "
            "FROM knowledge_documents WHERE kb_name = ?",
            (kb_name,),
        ) as cur:
            row = await cur.fetchone()
    docs, chunks, size = row or (0, 0, 0)
    return {"documents": int(docs), "chunks": int(chunks), "size_bytes": int(size)}


async def search(
    *, kb_name: str, query: str, k: int | None = None
) -> list[dict[str, Any]]:
    """Top-k semantic search inside one knowledge base."""
    catalog = load_knowledge_catalog()
    if kb_name not in catalog.bases:
        return []
    cfg = catalog.bases[kb_name]
    embedder = get_embeddings(cfg.embedding_model)

    import asyncio

    q_vec = await asyncio.to_thread(embedder.embed_query, query)
    q = np.asarray(q_vec, dtype=np.float32)
    q_norm = float(np.linalg.norm(q))
    if q_norm == 0:
        return []
    q = q / q_norm

    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT k.id, k.doc_id, k.position, k.content, k.embedding, "
            "       d.filename "
            "FROM knowledge_chunks k JOIN knowledge_documents d "
            "  ON k.doc_id = d.id "
            "WHERE k.kb_name = ?",
            (kb_name,),
        ) as cur:
            rows = await cur.fetchall()
    if not rows:
        return []

    embeddings = np.asarray(
        [json.loads(r["embedding"]) for r in rows], dtype=np.float32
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
