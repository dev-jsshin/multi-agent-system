import { API_BASE } from '@/lib/config'
import type { MCPServerUpsert } from '@/types'

const opts: RequestInit = { credentials: 'same-origin' }

export async function createMcpServer(payload: MCPServerUpsert): Promise<void> {
  const r = await fetch(`${API_BASE}/mcp`, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) throw await asError(r, 'create mcp failed')
}

export async function updateMcpServer(
  name: string,
  payload: MCPServerUpsert,
): Promise<void> {
  const r = await fetch(`${API_BASE}/mcp/${encodeURIComponent(name)}`, {
    ...opts,
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) throw await asError(r, 'update mcp failed')
}

export async function deleteMcpServer(name: string): Promise<void> {
  const r = await fetch(`${API_BASE}/mcp/${encodeURIComponent(name)}`, {
    ...opts,
    method: 'DELETE',
  })
  if (!r.ok && r.status !== 204) throw await asError(r, 'delete mcp failed')
}

async function asError(r: Response, fallback: string): Promise<Error> {
  try {
    const j = (await r.json()) as { detail?: string }
    return new Error(j.detail || `${fallback} (${r.status})`)
  } catch {
    return new Error(`${fallback} (${r.status})`)
  }
}
