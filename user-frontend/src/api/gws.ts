import { API_BASE } from '@/lib/config'

const opts: RequestInit = { credentials: 'same-origin' }

export type GWSServiceKey = 'mail' | 'calendar' | 'drive' | 'booking'

export interface GWSServiceStatus {
  key: GWSServiceKey
  label: string
  scopes: string[]
  connected: boolean
  expires_at: number | null
}

export async function listGwsStatus(): Promise<GWSServiceStatus[]> {
  const r = await fetch(`${API_BASE}/auth/gws/status`, opts)
  if (!r.ok) throw await asError(r, 'gws status failed')
  const data = (await r.json()) as { services: GWSServiceStatus[] }
  return data.services
}

export async function startGwsOAuth(service: GWSServiceKey): Promise<string> {
  const r = await fetch(`${API_BASE}/auth/gws/start?service=${encodeURIComponent(service)}`, opts)
  if (!r.ok) throw await asError(r, 'gws oauth start failed')
  const data = (await r.json()) as { url: string }
  return data.url
}

export async function disconnectGws(service: GWSServiceKey): Promise<void> {
  const r = await fetch(`${API_BASE}/auth/gws/${encodeURIComponent(service)}`, {
    ...opts,
    method: 'DELETE',
  })
  if (!r.ok && r.status !== 204) throw await asError(r, 'gws disconnect failed')
}

async function asError(r: Response, fallback: string): Promise<Error> {
  try {
    const j = (await r.json()) as { detail?: string }
    return new Error(j.detail || `${fallback} (${r.status})`)
  } catch {
    return new Error(`${fallback} (${r.status})`)
  }
}
