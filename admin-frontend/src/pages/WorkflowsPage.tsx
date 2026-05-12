import { useEffect, useState } from 'react'
import { runnableIcon } from '@/lib/runnable-icons'
import { fetchHealth } from '@/api/catalog'
import type { WorkflowInfo } from '@/types'
import { ComingSoonNotice, PageHeader, RowCard } from '@/components/AdminPrimitives'

export function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<WorkflowInfo[]>([])
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    fetchHealth()
      .then((h) => setWorkflows(h.workflows))
      .catch((e) => setErr((e as Error).message))
  }, [])

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="워크플로우" hint="YAML 또는 DB 정의 DAG. 편집 기능은 곧 추가 예정." />
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        <ComingSoonNotice>
          여기서 곧 워크플로우 생성·편집·삭제 + 시각 그래프 편집기를 제공할 예정. 지금은 조회만.
        </ComingSoonNotice>
        {err && <p className="text-[12px] text-[var(--color-stop)]">{err}</p>}
        {workflows.length === 0 ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">등록된 워크플로우가 없습니다.</p>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {workflows.map((w) => {
              const Icon = runnableIcon(w.name, 'workflow')
              return (
                <RowCard
                  key={w.name}
                  icon={<Icon className="h-4 w-4 stroke-[1.75]" />}
                  title={w.name}
                  badge="WORKFLOW"
                  description={w.description}
                  meta={`${w.nodes.length}단계 — ${w.nodes.map((n) => n.label || n.agent).join(' · ')}`}
                  source={w.source}
                />
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
