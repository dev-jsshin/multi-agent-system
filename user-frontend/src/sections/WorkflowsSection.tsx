import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GitBranch, Info, MessagesSquare, Workflow as WorkflowIcon } from 'lucide-react'
import { runnableIcon } from '@/lib/runnable-icons'
import {
  EmptyHero,
  FilterTabs,
  PageHeader,
  PageShell,
  SearchInput,
  StatStrip,
  Toolbar,
  TYPE,
} from '@/components/section-controls'
import { useAgents } from '@/hooks/useAgents'
import { buildOrchestrations, type OrchestrationItem } from '@/lib/catalog'
import { cn } from '@/lib/cn'

type Filter = 'all' | 'serial' | 'routing'

export function WorkflowsSection() {
  const { health } = useAgents()
  const all = useMemo(() => buildOrchestrations(health), [health])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const filtered = useMemo(() => {
    return all.filter((it) => {
      const routing = isBranching(it)
      if (filter === 'serial' && routing) return false
      if (filter === 'routing' && !routing) return false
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
    let serial = 0
    let routing = 0
    let totalNodes = 0
    for (const it of all) {
      totalNodes += it.nodes.length
      if (isBranching(it)) routing++
      else serial++
    }
    return { all: all.length, serial, routing, totalNodes }
  }, [all])

  return (
    <PageShell>
      <PageHeader
        title="워크플로우"
        subtitle="여러 에이전트를 직렬 파이프라인 또는 LLM 라우팅으로 묶어 한 번에 실행하는 단위. 행을 클릭해 상세 토폴로지·실행 이력·단발 실행 패널을 확인하세요."
      />

      <StatStrip
        items={[
          { label: '워크플로우', value: counts.all, accent: 'brand' },
          { label: '직렬', value: counts.serial, hint: 'YAML 파이프라인' },
          { label: '라우팅', value: counts.routing, hint: 'LLM이 다음 노드 결정', accent: 'go' },
          { label: '연결된 노드', value: counts.totalNodes, hint: '에이전트 합' },
        ]}
      />

      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="이름·설명 검색" />
        <FilterTabs
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: '전체', count: counts.all },
            { value: 'serial', label: '직렬', count: counts.serial },
            { value: 'routing', label: '라우팅', count: counts.routing },
          ]}
        />
        <span className="ml-auto hidden text-[11.5px] text-[var(--color-ink-faint)] sm:inline">
          <span className="font-mono tabular-nums text-[var(--color-ink-soft)]">
            {filtered.length}
          </span>{' '}
          개 표시 중
        </span>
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
          <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {filtered.map((it) => (
              <OrchestrationRow key={`${it.kind}:${it.name}`} info={it} />
            ))}
          </ul>
        )}
      </div>
    </PageShell>
  )
}

function isBranching(info: OrchestrationItem): boolean {
  return info.kind === 'supervisor' || info.kind === 'orchestrator'
}

function OrchestrationRow({ info }: { info: OrchestrationItem }) {
  const navigate = useNavigate()
  const branching = isBranching(info)
  const Icon = runnableIcon(info.name, info.kind)

  const enterChat = () => navigate('/chat', { state: { targetAgent: info.name } })

  return (
    <li className="group border-t border-[var(--color-line)] first:border-t-0">
      <div
        role="button"
        tabIndex={0}
        onClick={enterChat}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            enterChat()
          }
        }}
        className="flex cursor-pointer flex-col gap-3 px-5 py-4 transition-colors hover:bg-[var(--color-mute)]/60 sm:grid sm:grid-cols-[minmax(0,360px)_minmax(0,1fr)_auto] sm:items-center sm:gap-x-6 sm:gap-y-0"
      >
        {/* Identity */}
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'mt-0.5 grid h-12 w-12 flex-shrink-0 place-items-center rounded-lg',
              branching
                ? 'bg-[var(--color-brand)] text-white shadow-brand-glow'
                : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]',
            )}
            title={info.name}
          >
            <Icon className="h-5 w-5 stroke-[1.75]" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h3 className={cn('truncate', TYPE.rowTitle)}>{info.name}</h3>
              <KindBadge kind={info.kind} />
              {info.source === 'db' && (
                <span
                  title="관리자 API 로 등록된 사용자 정의 워크플로우"
                  className={cn(
                    'inline-flex items-center rounded-full bg-[var(--color-go)]/10 px-1.5 py-0.5 text-[var(--color-go)]',
                    TYPE.badge,
                  )}
                >
                  사용자
                </span>
              )}
            </div>
            {info.description && (
              <p
                className={cn('break-keep mt-1 line-clamp-2', TYPE.rowDesc)}
                title={info.description}
              >
                {info.description}
              </p>
            )}
          </div>
        </div>

        {/* Pipeline mini-viz */}
        <div className="min-w-0">
          <Pipeline info={info} />
        </div>

        {/* Affordance */}
        <div className="flex flex-shrink-0 items-center gap-2">
          <span className="font-mono tabular-nums text-[11px] text-[var(--color-ink-faint)]">
            {info.nodes.length}
            <span className="ml-0.5 text-[10px] uppercase tracking-[0.06em]">노드</span>
          </span>
          <Link
            to={`/workflows/${encodeURIComponent(info.name)}`}
            onClick={(e) => e.stopPropagation()}
            className="grid h-6 w-6 place-items-center rounded text-[var(--color-ink-ghost)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-brand-ink)]"
            aria-label={`${info.name} 상세`}
            title="상세 (토폴로지/노드)"
          >
            <Info className="h-3.5 w-3.5 stroke-[1.75]" />
          </Link>
          <span
            className={cn(
              'hidden items-center gap-1 rounded-md bg-[var(--color-brand)] px-1.5 py-1 text-[10.5px] font-bold text-white sm:inline-flex',
              'opacity-0 transition-opacity group-hover:opacity-100',
            )}
          >
            <MessagesSquare className="h-2.5 w-2.5 stroke-[2.25]" />
            대화 시작
          </span>
        </div>
      </div>
    </li>
  )
}

function KindBadge({ kind }: { kind: OrchestrationItem['kind'] }) {
  // Operator-facing taxonomy: 직렬 (deterministic YAML pipeline) vs
  // 라우팅 (LLM-routed, supervisor/orchestrator collapsed). The
  // one-shot vs iterative distinction is implementation detail and
  // belongs in the detail page, not the directory list.
  const isRouting = kind === 'supervisor' || kind === 'orchestrator'
  const cls = isRouting
    ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]'
    : 'border border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-faint)]'
  return (
    <span
      className={cn(
        'inline-flex flex-shrink-0 items-center rounded-full px-1.5 py-0.5',
        TYPE.badge,
        cls,
      )}
    >
      {isRouting ? '라우팅' : '직렬'}
    </span>
  )
}

/* ─────────── Pipeline mini-visualization
   For workflows: 시작 → 01 → 02 → ... → 끝 with hairline connectors.
   For supervisors: a router node fanning out to children.
*/
function Pipeline({ info }: { info: OrchestrationItem }) {
  const branching = isBranching(info)
  if (branching) return <RouterPipeline info={info} />
  return <SerialPipeline info={info} />
}

function SerialPipeline({ info }: { info: OrchestrationItem }) {
  const nodes = info.nodes
  // Render up to 4 with overflow indicator
  const shown = nodes.slice(0, 4)
  const overflow = nodes.length - shown.length

  return (
    <div className="flex items-center gap-1.5 overflow-hidden">
      <SentinelNode label="시작" />
      <Connector />
      {shown.map((n, i) => (
        <span key={n.id} className="flex min-w-0 items-center gap-1.5">
          <PipelineNode index={i + 1} label={n.label} />
          {(i < shown.length - 1 || overflow > 0) && <Connector />}
        </span>
      ))}
      {overflow > 0 && (
        <>
          <span className="font-mono whitespace-nowrap rounded-md border border-dashed border-[var(--color-line-strong)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--color-ink-faint)]">
            +{overflow}
          </span>
          <Connector />
        </>
      )}
      <SentinelNode label="끝" />
    </div>
  )
}

function RouterPipeline({ info }: { info: OrchestrationItem }) {
  const nodes = info.nodes.slice(0, 3)
  const overflow = info.nodes.length - nodes.length
  return (
    <div className="flex items-center gap-2 overflow-hidden">
      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-brand)]/30 bg-[var(--color-brand-soft)] px-2 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--color-brand-ink)]">
        <GitBranch className="h-2.5 w-2.5 stroke-[2.25]" /> 라우터
      </span>
      <span className="font-mono text-[10px] text-[var(--color-ink-ghost)]">⤳</span>
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {nodes.map((n) => (
          <span
            key={n.id}
            className="font-mono inline-flex items-center rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--color-ink-soft)]"
          >
            {n.label}
          </span>
        ))}
        {overflow > 0 && (
          <span className="font-mono inline-flex items-center rounded-md border border-dashed border-[var(--color-line-strong)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--color-ink-faint)]">
            +{overflow}
          </span>
        )}
      </div>
    </div>
  )
}

function PipelineNode({ index, label }: { index: number; label: string }) {
  return (
    <span className="inline-flex max-w-[140px] items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] py-0.5 pl-1 pr-2">
      <span className="font-mono inline-flex h-4 w-4 flex-shrink-0 items-center justify-center rounded bg-[var(--color-brand-soft)] text-[9.5px] font-bold tabular-nums text-[var(--color-brand-ink)]">
        {String(index).padStart(2, '0')}
      </span>
      <span className="break-keep truncate text-[11px] font-semibold text-[var(--color-ink-soft)]">
        {label}
      </span>
    </span>
  )
}

function SentinelNode({ label }: { label: string }) {
  return (
    <span className="font-mono inline-flex items-center rounded-full border border-dashed border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] text-[var(--color-ink-faint)]">
      {label}
    </span>
  )
}

function Connector() {
  return (
    <span aria-hidden="true" className="flex flex-shrink-0 items-center">
      <span className="block h-px w-3 bg-[var(--color-line-strong)]" />
      <span className="block h-1 w-1 rotate-45 border-r border-t border-[var(--color-line-strong)]" />
    </span>
  )
}
