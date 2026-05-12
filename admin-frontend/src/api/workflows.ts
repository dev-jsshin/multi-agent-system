import { API_BASE } from '@/lib/config'
import type { CatalogSource } from '@/types'

const opts: RequestInit = { credentials: 'same-origin' }

export interface WorkflowEdge {
  from: string
  to: string
}

export interface WorkflowNodeFull {
  id: string
  agent: string
  label: string
}

export interface WorkflowFull {
  name: string
  description: string | null
  nodes: WorkflowNodeFull[]
  edges: WorkflowEdge[]
  source?: CatalogSource
}

export interface WorkflowUpsertPayload {
  name: string
  description: string | null
  nodes: WorkflowNodeFull[]
  edges: WorkflowEdge[]
}

export async function listWorkflows(): Promise<WorkflowFull[]> {
  const r = await fetch(`${API_BASE}/workflows`, opts)
  if (!r.ok) throw await asError(r, 'list workflows failed')
  const data = (await r.json()) as { workflows: WorkflowFull[] }
  return data.workflows
}

export async function createWorkflow(payload: WorkflowUpsertPayload): Promise<WorkflowFull> {
  const r = await fetch(`${API_BASE}/workflows`, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) throw await asError(r, 'create workflow failed')
  return (await r.json()) as WorkflowFull
}

export async function updateWorkflow(
  name: string,
  payload: WorkflowUpsertPayload,
): Promise<WorkflowFull> {
  const r = await fetch(`${API_BASE}/workflows/${encodeURIComponent(name)}`, {
    ...opts,
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) throw await asError(r, 'update workflow failed')
  return (await r.json()) as WorkflowFull
}

export async function deleteWorkflow(name: string): Promise<void> {
  const r = await fetch(`${API_BASE}/workflows/${encodeURIComponent(name)}`, {
    ...opts,
    method: 'DELETE',
  })
  if (!r.ok && r.status !== 204) throw await asError(r, 'delete workflow failed')
}

async function asError(r: Response, fallback: string): Promise<Error> {
  try {
    const j = (await r.json()) as { detail?: string }
    return new Error(j.detail || `${fallback} (${r.status})`)
  } catch {
    return new Error(`${fallback} (${r.status})`)
  }
}
