import type { GraphInfo } from '@/types'

export async function fetchGraph(name: string, signal?: AbortSignal): Promise<GraphInfo> {
  const r = await fetch(`/api/graph/${encodeURIComponent(name)}`, { signal })
  if (!r.ok) throw new Error(`graph fetch failed: ${r.status}`)
  return r.json() as Promise<GraphInfo>
}
