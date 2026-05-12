import { API_BASE } from '@/lib/config'
import type { AgentDetail, AgentUpsert } from '@/types'

const opts: RequestInit = { credentials: 'same-origin' }

async function detail(name: string): Promise<AgentDetail> {
  const r = await fetch(`${API_BASE}/agents/${encodeURIComponent(name)}`, opts)
  if (!r.ok) throw await asError(r, `agent ${name} load failed`)
  return (await r.json()) as AgentDetail
}

export async function fetchAgentDetail(name: string): Promise<AgentDetail> {
  return detail(name)
}

export async function createAgent(payload: AgentUpsert): Promise<AgentDetail> {
  const r = await fetch(`${API_BASE}/agents`, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) throw await asError(r, 'create agent failed')
  return (await r.json()) as AgentDetail
}

export async function updateAgent(name: string, payload: AgentUpsert): Promise<AgentDetail> {
  const r = await fetch(`${API_BASE}/agents/${encodeURIComponent(name)}`, {
    ...opts,
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) throw await asError(r, 'update agent failed')
  return (await r.json()) as AgentDetail
}

export async function deleteAgent(name: string): Promise<void> {
  const r = await fetch(`${API_BASE}/agents/${encodeURIComponent(name)}`, {
    ...opts,
    method: 'DELETE',
  })
  if (!r.ok && r.status !== 204) throw await asError(r, 'delete agent failed')
}

async function asError(r: Response, fallback: string): Promise<Error> {
  try {
    const j = (await r.json()) as { detail?: string }
    return new Error(j.detail || `${fallback} (${r.status})`)
  } catch {
    return new Error(`${fallback} (${r.status})`)
  }
}
