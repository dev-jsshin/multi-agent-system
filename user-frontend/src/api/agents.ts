import type {
  AgentDetail,
  AgentTemplate,
  AgentUpsert,
  WorkflowDetailResponse,
} from '@/types'

export async function fetchAgentDetail(
  name: string,
  signal?: AbortSignal,
): Promise<AgentDetail> {
  const r = await fetch(`/api/agents/${encodeURIComponent(name)}`, { signal })
  if (!r.ok) throw new Error(`agent fetch failed: ${r.status}`)
  return (await r.json()) as AgentDetail
}

export async function fetchWorkflowDetail(
  name: string,
  signal?: AbortSignal,
): Promise<WorkflowDetailResponse> {
  const r = await fetch(`/api/workflows/${encodeURIComponent(name)}`, { signal })
  if (!r.ok) throw new Error(`workflow fetch failed: ${r.status}`)
  return (await r.json()) as WorkflowDetailResponse
}

export async function fetchAgentTemplates(
  signal?: AbortSignal,
): Promise<AgentTemplate[]> {
  const r = await fetch('/api/agent-templates', { signal })
  if (!r.ok) throw new Error(`agent-templates fetch failed: ${r.status}`)
  const data = (await r.json()) as { templates: AgentTemplate[] }
  return data.templates
}

async function _readError(r: Response): Promise<never> {
  let msg = `${r.status}`
  try {
    const j = (await r.json()) as { detail?: string }
    if (j.detail) msg = j.detail
  } catch {
    /* ignore */
  }
  throw new Error(msg)
}

export async function createAgent(payload: AgentUpsert): Promise<AgentDetail> {
  const r = await fetch('/api/agents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) return _readError(r)
  return (await r.json()) as AgentDetail
}

export async function updateAgent(
  name: string,
  payload: AgentUpsert,
): Promise<AgentDetail> {
  const r = await fetch(`/api/agents/${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) return _readError(r)
  return (await r.json()) as AgentDetail
}

export async function deleteAgent(name: string): Promise<void> {
  const r = await fetch(`/api/agents/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  })
  if (!r.ok && r.status !== 204) return _readError(r)
}
