/** 카탈로그 read API. mutate 는 `agents.ts` / `workflows.ts` / `mcp.ts` 참고. */
import { API_BASE } from '@/lib/config'
import type { HealthResponse, KnowledgeBase, MCPServer } from '@/types'

const opts: RequestInit = { credentials: 'same-origin' }

export async function fetchHealth(): Promise<HealthResponse> {
  const r = await fetch(`${API_BASE}/health`, opts)
  if (!r.ok) throw new Error(`/health ${r.status}`)
  return (await r.json()) as HealthResponse
}

export async function fetchMcpServers(): Promise<MCPServer[]> {
  const r = await fetch(`${API_BASE}/mcp`, opts)
  if (!r.ok) throw new Error(`/mcp ${r.status}`)
  const data = (await r.json()) as { servers: MCPServer[] }
  return data.servers
}

export async function fetchKnowledgeBases(): Promise<KnowledgeBase[]> {
  const r = await fetch(`${API_BASE}/knowledge`, opts)
  if (!r.ok) throw new Error(`/knowledge ${r.status}`)
  const data = (await r.json()) as { bases: KnowledgeBase[] }
  return data.bases
}
