import type { MCPCatalog } from '@/types'

export async function fetchMCP(signal?: AbortSignal): Promise<MCPCatalog> {
  const r = await fetch('/api/mcp', { signal })
  if (!r.ok) throw new Error(`mcp fetch failed: ${r.status}`)
  return (await r.json()) as MCPCatalog
}
