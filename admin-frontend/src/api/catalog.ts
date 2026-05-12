/** 카탈로그 read-only API (admin 작성 기능은 추후 turn 에서 포팅). */
import type { HealthResponse, MCPServer } from '@/types'

export async function fetchHealth(): Promise<HealthResponse> {
  const r = await fetch('/api/health', { credentials: 'same-origin' })
  if (!r.ok) throw new Error(`/health ${r.status}`)
  return (await r.json()) as HealthResponse
}

export async function fetchMcpServers(): Promise<MCPServer[]> {
  const r = await fetch('/api/mcp', { credentials: 'same-origin' })
  if (!r.ok) throw new Error(`/mcp ${r.status}`)
  const data = (await r.json()) as { servers: MCPServer[] }
  return data.servers
}
