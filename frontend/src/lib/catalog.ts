import type { AgentInfo, HealthResponse, WorkflowInfo } from '@/types'

/**
 * "오케스트레이션" — anything that coordinates other agents.
 * - workflow: YAML-defined static graph (linear / branching)
 * - supervisor: LLM-routed dynamic dispatch (fan-out)
 *
 * Both are user-callable runnables that group multiple agents. The
 * /workflows page lists them together; /agents lists single workers
 * only.
 */
export interface OrchestrationItem {
  name: string
  description: string | null
  kind: 'workflow' | 'supervisor'
  /**
   * For 'workflow': the ordered node sequence as defined in YAML.
   * For 'supervisor': one entry per delegate (fan-out targets).
   */
  nodes: { id: string; agent: string; label: string }[]
  /** Original WorkflowInfo (only for workflow kind) — kept in case something needs it. */
  workflow?: WorkflowInfo
  /** Original AgentInfo (only for supervisor kind). */
  supervisor?: AgentInfo
}

export function buildOrchestrations(health: HealthResponse | null): OrchestrationItem[] {
  if (!health) return []

  const workflows: OrchestrationItem[] = health.workflows.map((w) => ({
    name: w.name,
    description: w.description,
    kind: 'workflow',
    nodes: w.nodes,
    workflow: w,
  }))

  const supervisors: OrchestrationItem[] = health.agents
    .filter((a) => a.kind === 'supervisor')
    .map((a) => ({
      name: a.name,
      description: a.description,
      kind: 'supervisor',
      nodes: a.delegates_to.map((d) => ({ id: d, agent: d, label: d })),
      supervisor: a,
    }))

  return [...workflows, ...supervisors]
}

/**
 * Single (leaf) agents — no supervisors.
 * Used by the /agents directory: every worker the platform knows about.
 */
export function singleAgents(health: HealthResponse | null): AgentInfo[] {
  return (health?.agents ?? []).filter((a) => a.kind === 'agent')
}

/**
 * Single agents that are NOT reachable only through a supervisor.
 * Used by the chat agent picker + home preview — what makes sense to
 * chat with directly. (Delegate-only workers like `researcher` should
 * be invoked via their supervisor, not chosen as a stand-alone target.)
 */
export function publicSingleAgents(health: HealthResponse | null): AgentInfo[] {
  const all = health?.agents ?? []
  const delegated = new Set(all.flatMap((a) => a.delegates_to ?? []))
  return all.filter((a) => a.kind === 'agent' && !delegated.has(a.name))
}
