export interface RpaScriptSummary {
  id: number
  name: string
  description: string | null
  step_count: number
  created_at: number
  updated_at: number
}

export interface RpaScriptDetail extends RpaScriptSummary {
  owner_id: number
  steps: Array<Record<string, unknown>>
}

export async function listRpaScripts(
  signal?: AbortSignal,
): Promise<RpaScriptSummary[]> {
  const r = await fetch('/api/rpa-scripts', { signal })
  if (!r.ok) throw new Error(`rpa scripts fetch failed: ${r.status}`)
  const data = (await r.json()) as { scripts: RpaScriptSummary[] }
  return data.scripts
}

export async function fetchRpaScript(
  id: number,
  signal?: AbortSignal,
): Promise<RpaScriptDetail> {
  const r = await fetch(`/api/rpa-scripts/${id}`, { signal })
  if (!r.ok) throw new Error(`rpa script fetch failed: ${r.status}`)
  return (await r.json()) as RpaScriptDetail
}

export async function deleteRpaScript(id: number): Promise<void> {
  const r = await fetch(`/api/rpa-scripts/${id}`, { method: 'DELETE' })
  if (!r.ok) throw new Error(`rpa script delete failed: ${r.status}`)
}

/** 로컬 러너용 JSON 다운로드. 브라우저가 attachment 로 받아 사용자 디스크에 저장. */
export function rpaScriptExportUrl(id: number): string {
  return `/api/rpa-scripts/${id}/export`
}
