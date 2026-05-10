import type { AgentDetail, WorkflowDetailResponse } from '@/types'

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
