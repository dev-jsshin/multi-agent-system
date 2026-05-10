import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bot, CircleDot, GitBranch, Workflow as WorkflowIcon } from 'lucide-react'
import {
  Directory,
  DirectoryRow,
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
        subtitle="여러 에이전트를 직렬·분기로 묶어 한 번에 실행하는 단위. YAML 정의와 LLM 라우팅이 같은 카탈로그에 함께 살고, 시각으로 구분됩니다."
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
    <DirectoryRow>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
          <WorkflowIcon className="h-4 w-4 stroke-[1.75]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className={cn('truncate', TYPE.rowTitle)}>{info.name}</h3>
            <NodeCountBadge count={info.nodes.length} branching={isBranching} />
          </div>
          {info.description && (
            <p className={cn('break-keep mt-0.5 line-clamp-2', TYPE.rowDesc)}>
              {info.description}
            </p>
          )}
          <div className="mt-2.5">
            {isBranching ? (
              <FanOutRibbon nodes={info.nodes} />
            ) : (
              <PipelineRibbon nodes={info.nodes} />
            )}
          </div>
        </div>
      </div>

      <Link
        to="/chat"
        state={{ targetAgent: info.name }}
        className={cn(
          'inline-flex flex-shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5',
          'text-[12px] font-semibold text-[var(--color-brand-ink)]',
          'transition-colors hover:bg-[var(--color-brand-soft)]',
        )}
      >
        테스트 <ArrowRight className="h-3 w-3 stroke-[2.25]" />
      </Link>
    </DirectoryRow>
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

/* ─────────────── linear pipeline ─────────────── */

function PipelineRibbon({ nodes }: { nodes: OrchestrationItem['nodes'] }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
      <SentinelPill label="시작" />
      {nodes.map((n) => (
        <li key={n.id} className="flex items-center gap-1.5">
          <Dash />
          <NodePill label={n.label} agent={n.agent} />
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <Dash />
        <SentinelPill label="끝" />
      </li>
    </ol>
  )
}

/* ─────────────── fan-out (supervisor routes to one of N) ───────────────
   Visual: 시작 → 라우터 → ⌈ delegate
                          ⌊ delegate
                          ⌊ delegate → 끝
   Implemented as a horizontal chain with the delegate group rendered
   as a vertical stack inside a hairline-bracketed container. */

function FanOutRibbon({ nodes }: { nodes: OrchestrationItem['nodes'] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
      <SentinelPill label="시작" />
      <Dash />
      <RouterPill />
      <Dash />
      <BranchGroup>
        {nodes.map((n) => (
          <NodePill key={n.id} label={n.label} agent={n.agent} branch />
        ))}
      </BranchGroup>
      <Dash />
      <SentinelPill label="끝" />
    </div>
  )
}

function BranchGroup({ children }: { children: React.ReactNode }) {
  // Render the delegate options stacked, with a hairline left border so
  // the "supervisor picks one" affordance reads at a glance.
  return (
    <div className="relative flex flex-col gap-1 rounded-md border border-[var(--color-line)] bg-[var(--color-rail)]/50 py-1 pl-2 pr-1">
      <span
        aria-hidden="true"
        className="absolute left-0.5 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[var(--color-brand)]/45"
      />
      {children}
    </div>
  )
}

function RouterPill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-brand)]/35 bg-[var(--color-brand-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-brand-ink)]">
      <GitBranch className="h-2.5 w-2.5 stroke-[2.25]" />
      라우터
    </span>
  )
}

/* ─────────────── shared atoms ─────────────── */

function SentinelPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--color-ink-faint)]">
      <CircleDot className="h-2.5 w-2.5 stroke-[1.75]" />
      {label}
    </span>
  )
}

function NodePill({
  label,
  agent,
  branch,
}: {
  label: string
  agent: string
  branch?: boolean
}) {
  const showAgent = agent && agent !== label
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-soft)] transition-colors',
        'hover:border-[var(--color-brand)]/35 hover:bg-[var(--color-brand-soft)]/40 hover:text-[var(--color-brand-ink)]',
        branch && 'border-dashed',
      )}
    >
      <Bot className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
      {label}
      {showAgent && (
        <span className="font-mono text-[10px] text-[var(--color-ink-ghost)]">{agent}</span>
      )}
    </span>
  )
}

function Dash() {
  return (
    <span aria-hidden="true" className="relative inline-block h-px w-4">
      <span
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--color-line-strong) 50%, transparent 0%)',
          backgroundSize: '4px 1px',
          backgroundRepeat: 'repeat-x',
        }}
      />
    </span>
  )
}
