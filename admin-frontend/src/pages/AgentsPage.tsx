import { useEffect, useState } from 'react'
import { runnableIcon } from '@/lib/runnable-icons'
import { fetchHealth } from '@/api/catalog'
import type { AgentInfo } from '@/types'
import { ComingSoonNotice, PageHeader, RowCard } from '@/components/AdminPrimitives'

export function AgentsPage() {
  const [agents, setAgents] = useState<AgentInfo[]>([])
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    fetchHealth()
      .then((h) => setAgents(h.agents))
      .catch((e) => setErr((e as Error).message))
  }, [])

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="에이전트" hint="플랫폼에 등록된 에이전트 목록. 작성·편집 기능은 곧 추가 예정." />
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        <ComingSoonNotice>
          이 페이지에서 곧 에이전트 생성·편집·삭제를 할 수 있게 됩니다. 지금은 조회만.
        </ComingSoonNotice>
        {err && <p className="text-[12px] text-[var(--color-stop)]">{err}</p>}
        <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
          {agents.map((a) => {
            const Icon = runnableIcon(a.name, a.kind)
            const lines = [
              a.delegates_to.length ? `위임: ${a.delegates_to.join(', ')}` : null,
              a.mcp_servers && a.mcp_servers.length ? `MCP: ${a.mcp_servers.join(', ')}` : null,
            ].filter(Boolean)
            return (
              <RowCard
                key={a.name}
                icon={<Icon className="h-4 w-4 stroke-[1.75]" />}
                title={a.name}
                badge={a.kind}
                description={a.description}
                meta={lines.length ? lines.join(' · ') : 'no tools'}
                source={a.source}
              />
            )
          })}
        </ul>
      </div>
    </div>
  )
}
