import type { ThreadDetail, ThreadSummary } from '@/types'

export async function fetchThreads(signal?: AbortSignal): Promise<ThreadSummary[]> {
  const r = await fetch('/api/threads', { signal })
  if (!r.ok) throw new Error(`threads fetch failed: ${r.status}`)
  const data = (await r.json()) as { threads: ThreadSummary[] }
  return data.threads
}

export async function fetchThreadDetail(
  id: string,
  signal?: AbortSignal,
): Promise<ThreadDetail> {
  const r = await fetch(`/api/threads/${encodeURIComponent(id)}`, { signal })
  if (!r.ok) throw new Error(`thread fetch failed: ${r.status}`)
  return (await r.json()) as ThreadDetail
}

export async function deleteThread(id: string): Promise<void> {
  const r = await fetch(`/api/threads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
  if (!r.ok) throw new Error(`thread delete failed: ${r.status}`)
}

export async function renameThread(id: string, title: string): Promise<void> {
  const r = await fetch(`/api/threads/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  })
  if (!r.ok) throw new Error(`thread rename failed: ${r.status}`)
}
