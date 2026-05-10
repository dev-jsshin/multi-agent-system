import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronRight, Workflow as WorkflowIcon } from 'lucide-react'
import {
  Directory,
  EmptyHero,
  FilterTabs,
  PageHeader,
  PageShell,
  SearchInput,
  Toolbar,
  TYPE,
} from '@/components/section-controls'
import { useAgents } from '@/hooks/useAgents'
import { buildOrchestrations, type OrchestrationItem } from '@/lib/catalog'
import { cn } from '@/lib/cn'

type Filter = 'all' | 'simple' | 'complex'

export function WorkflowsSection() {
  const { health } = useAgents()
  const all = useMemo(() => buildOrchestrations(health), [health])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const filtered = useMemo(() => {
    return all.filter((it) => {
      const isComplex = it.kind !== 'workflow' || it.nodes.length >= 4
      if (filter === 'simple' && isComplex) return false
      if (filter === 'complex' && !isComplex) return false
      if (query) {
        const q = query.toLowerCase()
        if (
          !it.name.toLowerCase().includes(q) &&
          !(it.description ?? '').toLowerCase().includes(q)
        )
          return false
      }
      return true
    })
  }, [all, filter, query])

  const counts = useMemo(() => {
    let simple = 0
    let complex = 0
    for (const it of all) {
      if (it.kind !== 'workflow' || it.nodes.length >= 4) complex++
      else simple++
    }
    return { all: all.length, simple, complex }
  }, [all])

  return (
    <PageShell>
      <PageHeader
        title="워크플로우"
        subtitle="여러 에이전트를 직렬·분기로 묶어 한 번에 실행하는 단위. 행을 클릭해 상세 토폴로지·실행 이력·단발 실행 패널을 확인하세요."
        right={
          <span className={TYPE.metaValue}>
            <span className="tabular-nums">{filtered.length}</span>
            <span className="text-[var(--color-ink-ghost)]">/</span>
            <span className="tabular-nums">{all.length}</span>
          </span>
        }
      />

      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="이름·설명 검색" />
        <FilterTabs
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: '전체', count: counts.all },
            { value: 'simple', label: '단순', count: counts.simple },
            { value: 'complex', label: '분기', count: counts.complex },
          ]}
        />
      </Toolbar>

      <div className="mt-5">
        {filtered.length === 0 ? (
          <EmptyHero
            icon={<WorkflowIcon className="h-5 w-5 stroke-[1.5]" />}
            title="조건에 맞는 워크플로우가 없습니다"
            hint={
              <>
                <code className="font-mono rounded bg-[var(--color-mute)] px-1 py-px">
                  backend/workflows/*.yaml
                </code>
                에 정의를 추가하면 표시됩니다.
              </>
            }
          />
        ) : (
          <Directory>
            {filtered.map((it) => (
              <OrchestrationRow key={`${it.kind}:${it.name}`} info={it} />
            ))}
          </Directory>
        )}
      </div>
    </PageShell>
  )
}

function OrchestrationRow({ info }: { info: OrchestrationItem }) {
  const isBranching = info.kind === 'supervisor' || info.kind === 'orchestrator'
  return (
    <li className="border-t border-[var(--color-line)] first:border-t-0">
      <Link
        to={`/workflows/${encodeURIComponent(info.name)}`}
        className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-[var(--color-mute)]"
      >
        <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
          <WorkflowIcon className="h-4 w-4 stroke-[1.75]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className={cn('truncate', TYPE.rowTitle)}>{info.name}</h3>
            <NodeCountBadge count={info.nodes.length} branching={isBranching} />
          </div>
          {info.description && (
            <p className={cn('break-keep mt-0.5 line-clamp-1', TYPE.rowDesc)}>
              {info.description}
            </p>
          )}
        </div>
        <span className="hidden flex-shrink-0 items-center gap-1 text-[11.5px] font-semibold text-[var(--color-brand-ink)] opacity-0 transition-opacity sm:inline-flex group-hover:opacity-100">
          상세 <ArrowRight className="h-3 w-3 stroke-[2]" />
        </span>
        <ChevronRight className="h-3.5 w-3.5 flex-shrink-0 stroke-[1.75] text-[var(--color-ink-ghost)]" />
      </Link>
    </li>
  )
}

function NodeCountBadge({ count, branching }: { count: number; branching: boolean }) {
  return (
    <span className="font-mono inline-flex flex-shrink-0 items-center rounded-full border border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
      <span className="tabular-nums">{count}</span>
      <span className="ml-1">{branching ? '분기' : '노드'}</span>
    </span>
  )
}
