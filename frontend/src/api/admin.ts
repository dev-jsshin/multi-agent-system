import type { AgentDetail, AgentUpsert, MCPServerUpsert } from '@/types'

/**
 * Admin-gated catalog mutations. Every call here must carry the bearer
 * token captured by `useAdminToken`. Failure modes the UI cares about:
 *   401 — header missing / malformed
 *   403 — token wrong
 *   503 — backend has no ADMIN_TOKEN configured at all
 *   409 — name already exists (use PUT to update instead)
 *   422 — payload invalid (unknown delegate, bad transport config, ...)
 *   404 — built-in YAML row (not deletable via API) or unknown name
 */

export class CatalogMutationError extends Error {
  constructor(
    public status: number,
    public detail: string,
  ) {
    super(detail)
    this.name = 'CatalogMutationError'
  }
}

async function send<T>(
  path: string,
  init: RequestInit & { token: string },
): Promise<T> {
  const { token, ...rest } = init
  const headers = new Headers(rest.headers ?? {})
  headers.set('Authorization', `Bearer ${token}`)
  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const r = await fetch(path, { ...rest, headers })
  if (r.status === 204) return undefined as T
  const text = await r.text()
  let body: unknown = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  if (!r.ok) {
    const detail =
      typeof body === 'object' && body && 'detail' in body
        ? String((body as { detail: unknown }).detail)
        : (text || r.statusText)
    throw new CatalogMutationError(r.status, detail)
  }
  return body as T
}

/* ─────────── Agents ─────────── */

export function createAgent(token: string, payload: AgentUpsert): Promise<AgentDetail> {
  return send<AgentDetail>('/api/agents', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  })
}

export function updateAgent(
  token: string,
  name: string,
  payload: AgentUpsert,
): Promise<AgentDetail> {
  return send<AgentDetail>(`/api/agents/${encodeURIComponent(name)}`, {
    method: 'PUT',
    token,
    body: JSON.stringify(payload),
  })
}

export function deleteAgent(token: string, name: string): Promise<void> {
  return send<void>(`/api/agents/${encodeURIComponent(name)}`, {
    method: 'DELETE',
    token,
  })
}

/* ─────────── MCP ─────────── */

interface MCPMutateResponse {
  server: MCPServerUpsert
  requires_restart: boolean
  note: string
}

export function createMCP(
  token: string,
  payload: MCPServerUpsert,
): Promise<MCPMutateResponse> {
  return send<MCPMutateResponse>('/api/mcp', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  })
}

export function updateMCP(
  token: string,
  name: string,
  payload: MCPServerUpsert,
): Promise<MCPMutateResponse> {
  return send<MCPMutateResponse>(`/api/mcp/${encodeURIComponent(name)}`, {
    method: 'PUT',
    token,
    body: JSON.stringify(payload),
  })
}

export function deleteMCP(token: string, name: string): Promise<void> {
  return send<void>(`/api/mcp/${encodeURIComponent(name)}`, {
    method: 'DELETE',
    token,
  })
}
