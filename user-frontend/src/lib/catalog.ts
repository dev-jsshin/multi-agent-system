import type { AgentInfo, CatalogSource, HealthResponse, WorkflowInfo } from '@/types'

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
  kind: 'workflow' | 'supervisor' | 'orchestrator'
  /**
   * For 'workflow': the ordered node sequence as defined in YAML.
   * For 'supervisor' / 'orchestrator': one entry per delegate.
   */
  nodes: { id: string; agent: string; label: string }[]
  workflow?: WorkflowInfo
  router?: AgentInfo
  source?: CatalogSource
}

export function buildOrchestrations(health: HealthResponse | null): OrchestrationItem[] {
  if (!health) return []

  const workflows: OrchestrationItem[] = health.workflows.map((w) => ({
    name: w.name,
    description: w.description,
    kind: 'workflow',
    nodes: w.nodes,
    workflow: w,
    source: w.source,
  }))

  const routers: OrchestrationItem[] = health.agents
    .filter((a) => a.kind === 'supervisor' || a.kind === 'orchestrator')
    .map((a) => ({
      name: a.name,
      description: a.description,
      kind: a.kind as 'supervisor' | 'orchestrator',
      nodes: a.delegates_to.map((d) => ({ id: d, agent: d, label: d })),
      router: a,
      source: a.source,
    }))

  return [...workflows, ...routers]
}

/**
 * Single (leaf) agents — no supervisors. 일반 챗/시스템 에이전트 list 대상.
 * category 가 'chat' (또는 미지정 = 레거시 기본) 인 에이전트만. 'rpa' 등 전용
 * surface 에서만 호출되는 에이전트는 제외 — 메뉴를 두 군데 두지 않기 위함.
 */
export function singleAgents(health: HealthResponse | null): AgentInfo[] {
  return (health?.agents ?? []).filter(
    (a) => a.kind === 'agent' && (a.category ?? 'chat') === 'chat',
  )
}

/**
 * Single agents exposed to the chat picker + home preview. 동일 정책 — 'rpa'
 * 같은 specialty agent 는 자체 메뉴 (`/rpa`) 에서만 호출.
 */
export function publicSingleAgents(health: HealthResponse | null): AgentInfo[] {
  return (health?.agents ?? []).filter(
    (a) => a.kind === 'agent' && (a.category ?? 'chat') === 'chat',
  )
}
