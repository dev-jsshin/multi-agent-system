import type { RunDetail, RunSummary } from '@/types'

export async function fetchRuns(
  opts: { threadId?: string; agent?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<RunSummary[]> {
  const params = new URLSearchParams()
  if (opts.threadId) params.set('thread_id', opts.threadId)
  if (opts.agent) params.set('agent', opts.agent)
  if (opts.limit) params.set('limit', String(opts.limit))
  const q = params.toString()
  const r = await fetch(`/api/runs${q ? '?' + q : ''}`, { signal })
  if (!r.ok) throw new Error(`runs fetch failed: ${r.status}`)
  const data = (await r.json()) as { runs: RunSummary[] }
  return data.runs
}

export async function fetchRunDetail(id: string, signal?: AbortSignal): Promise<RunDetail> {
  const r = await fetch(`/api/runs/${encodeURIComponent(id)}`, { signal })
  if (!r.ok) throw new Error(`run fetch failed: ${r.status}`)
  return (await r.json()) as RunDetail
}
