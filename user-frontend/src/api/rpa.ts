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

/** 부분 업데이트 — 보내지 않은 필드는 미변경. */
export interface RpaUpdatePayload {
  name?: string
  description?: string | null
  steps?: Array<Record<string, unknown>>
}

export async function updateRpaScript(
  id: number,
  payload: RpaUpdatePayload,
): Promise<RpaScriptSummary> {
  const r = await fetch(`/api/rpa-scripts/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) {
    const detail = await r.text()
    throw new Error(detail || `rpa script update failed: ${r.status}`)
  }
  return (await r.json()) as RpaScriptSummary
}

/** RPA Runner 용 JSON 다운로드. 브라우저가 attachment 로 받아 사용자 디스크에 저장. */
export function rpaScriptExportUrl(id: number): string {
  return `/api/rpa-scripts/${id}/export`
}

export interface RpaRunnerBuild {
  file: string
  size: number
  built_at: number
  version: string
}

export interface RpaRunnerManifest {
  builds: Record<string, RpaRunnerBuild>
  version: string | null
  updated_at?: number
  error?: string
}

export async function fetchRunnerManifest(
  signal?: AbortSignal,
): Promise<RpaRunnerManifest> {
  const r = await fetch('/api/rpa/runner/manifest', { signal })
  if (!r.ok) throw new Error(`runner manifest fetch failed: ${r.status}`)
  return (await r.json()) as RpaRunnerManifest
}

export function runnerDownloadUrl(osKey: string): string {
  return `/api/rpa/runner/download?os=${encodeURIComponent(osKey)}`
}
