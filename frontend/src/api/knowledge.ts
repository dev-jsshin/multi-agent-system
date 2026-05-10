import type {
  KnowledgeBase,
  KnowledgeChunk,
  KnowledgeDocument,
  KnowledgeSearchResult,
} from '@/types'

export async function fetchKnowledge(signal?: AbortSignal): Promise<KnowledgeBase[]> {
  const r = await fetch('/api/knowledge', { signal })
  if (!r.ok) throw new Error(`knowledge fetch failed: ${r.status}`)
  const data = (await r.json()) as { bases: KnowledgeBase[] }
  return data.bases
}

export async function fetchDocuments(
  kbName: string,
  signal?: AbortSignal,
): Promise<KnowledgeDocument[]> {
  const r = await fetch(`/api/knowledge/${encodeURIComponent(kbName)}/documents`, { signal })
  if (!r.ok) throw new Error(`documents fetch failed: ${r.status}`)
  const data = (await r.json()) as { documents: KnowledgeDocument[] }
  return data.documents
}

export async function fetchChunks(
  kbName: string,
  docId: string,
  signal?: AbortSignal,
): Promise<KnowledgeChunk[]> {
  const r = await fetch(
    `/api/knowledge/${encodeURIComponent(kbName)}/documents/${encodeURIComponent(docId)}/chunks`,
    { signal },
  )
  if (!r.ok) throw new Error(`chunks fetch failed: ${r.status}`)
  const data = (await r.json()) as { chunks: KnowledgeChunk[] }
  return data.chunks
}

export async function uploadDocument(
  kbName: string,
  payload: { file?: File; content?: string; filename?: string },
): Promise<KnowledgeDocument> {
  const fd = new FormData()
  if (payload.file) fd.append('file', payload.file)
  if (payload.content) fd.append('content', payload.content)
  if (payload.filename) fd.append('filename', payload.filename)
  const r = await fetch(`/api/knowledge/${encodeURIComponent(kbName)}/documents`, {
    method: 'POST',
    body: fd,
  })
  if (!r.ok) {
    const text = await r.text().catch(() => '')
    throw new Error(`upload failed: ${r.status} ${text}`)
  }
  return (await r.json()) as KnowledgeDocument
}

export async function deleteDocument(kbName: string, docId: string): Promise<void> {
  const r = await fetch(
    `/api/knowledge/${encodeURIComponent(kbName)}/documents/${encodeURIComponent(docId)}`,
    { method: 'DELETE' },
  )
  if (!r.ok) throw new Error(`delete failed: ${r.status}`)
}

export async function searchKnowledge(
  kbName: string,
  query: string,
  k?: number,
): Promise<KnowledgeSearchResult[]> {
  const r = await fetch(`/api/knowledge/${encodeURIComponent(kbName)}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, k }),
  })
  if (!r.ok) throw new Error(`search failed: ${r.status}`)
  const data = (await r.json()) as { results: KnowledgeSearchResult[] }
  return data.results
}
