import type { HealthResponse } from '@/types'

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const r = await fetch('/api/health', { signal })
  if (!r.ok) throw new Error(`health failed: ${r.status}`)
  return r.json() as Promise<HealthResponse>
}
