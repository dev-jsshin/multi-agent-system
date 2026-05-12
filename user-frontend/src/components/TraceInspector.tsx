import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  CircleDot,
  Code2,
  Compass,
  GitBranch,
  Layers,
  PenLine,
  Search,
  Sparkles,
  TriangleAlert,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react'
import { fetchGraph } from '@/api/graph'
import { cn } from '@/lib/cn'
import type { GraphInfo, GraphRunnableKind } from '@/types'

interface TraceInspectorProps {
  runnable: string | null
  activeNode: string | null
  busy: boolean
  /** Closer for the right-rail variant; omit when embedded in a section. */
  onClose?: () => void
  /**
   * 'panel' (default): floating right-rail style with own background +
   * left border + close button.
   * 'embedded': fills the parent container, no border / no close.
   */
  variant?: 'panel' | 'embedded'
}

type RunStatus = 'idle' | 'running' | 'done' | 'errored'

/* ─────────────────────────────────────────────────────────────────
   Trace inspector — execution timeline.

   Shows ONLY the hops that actually fired, growing top-to-bottom as
   the orchestrator routes to more workers. Each orchestrator re-route
   adds a new card; the same node visited twice appears twice. Idle
   state is a calm placeholder — we don't surface the static topology
   because it adds noise that doesn't reflect what's happening.
   ───────────────────────────────────────────────────────────────── */
export function TraceInspector({
  runnable,
  activeNode,
  busy,
  onClose,
  variant = 'panel',
}: TraceInspectorProps) {
  const [graph, setGraph] = useState<GraphInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<string[]>([])
  const [endBurst, setEndBurst] = useState(false)
  const prevBusyRef = useRef(busy)

  useEffect(() => {
    if (!runnable) {
      setGraph(null)
      return
    }
    const ac = new AbortController()
    setError(null)
    fetchGraph(runnable, ac.signal)
      .then(setGraph)
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message)
      })
    return () => ac.abort()
  }, [runnable])

  useEffect(() => {
    setHistory([])
    setEndBurst(false)
  }, [runnable])

  useEffect(() => {
    if (!activeNode) return
    setHistory((h) => (h[h.length - 1] === activeNode ? h : [...h, activeNode]))
  }, [activeNode])

  useEffect(() => {
    if (prevBusyRef.current && !busy && history.length > 0) {
      setEndBurst(true)
      const t = window.setTimeout(() => setEndBurst(false), 1500)
      return () => window.clearTimeout(t)
    }
    prevBusyRef.current = busy
  }, [busy, history.length])

  const runStatus: RunStatus = error
    ? 'errored'
    : busy
      ? 'running'
      : history.length > 0
        ? 'done'
        : 'idle'

  const containerClass =
    variant === 'embedded'
      ? 'flex h-full w-full flex-col bg-[var(--color-canvas)]'
      : 'flex h-full w-[340px] flex-col border-l border-[var(--color-line)] bg-[var(--color-canvas)]'

  return (
    <aside className={containerClass} aria-label="트레이스 인스펙터">
      <PanelHeader graph={graph} status={runStatus} onClose={onClose} />
      {graph && !error && <MetaStrip graph={graph} history={history} status={runStatus} />}

      <div className="relative flex-1 overflow-hidden">
        {error ? (
          <ErrorState message={error} />
        ) : !graph ? (
          <LoadingState />
        ) : history.length === 0 ? (
          <IdleState graph={graph} />
        ) : (
          // Running / done — show only what actually executed, growing
          // downward as new hops happen. Each orchestrator re-route adds
          // a new card; same node visited twice appears twice.
          <ExecutionFlow
            graph={graph}
            history={history}
            activeNode={activeNode}
            busy={busy}
            endBurst={endBurst}
          />
        )}
      </div>

      <PanelFooter graph={graph} activeNode={activeNode} status={runStatus} />
    </aside>
  )
}

/* ────────────── header / meta / footer ────────────── */

function PanelHeader({
  graph,
  status,
  onClose,
}: {
  graph: GraphInfo | null
  status: RunStatus
  onClose?: () => void
}) {
  return (
    <header className="flex h-14 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-surface)] px-4">
      <div className="flex min-w-0 items-center gap-3">
        <KindGlyph kind={graph?.kind} status={status} />
        <div className="min-w-0">
          <div className="font-mono truncate text-[13px] font-bold leading-tight text-[var(--color-ink)]">
            {graph?.name ?? '—'}
          </div>
          <div className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
            {kindLabel(graph?.kind)}
          </div>
        </div>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
          aria-label="닫기"
          title="닫기"
        >
          <X className="h-3.5 w-3.5 stroke-[1.75]" />
        </button>
      )}
    </header>
  )
}

function MetaStrip({
  graph,
  history,
  status,
}: {
  graph: GraphInfo
  history: string[]
  status: RunStatus
}) {
  const totalNodes = graph.nodes.filter((n) => n.kind !== 'sentinel').length
  return (
    <div className="flex items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2">
      <div className="flex items-center gap-4">
        <Stat label="노드" value={totalNodes} />
        <span className="h-3 w-px bg-[var(--color-line)]" />
        <Stat label="실행" value={history.length} />
      </div>
      <StatusPill status={status} />
    </div>
  )
}

function StatusPill({ status }: { status: RunStatus }) {
  const map: Record<RunStatus, { label: string; cls: string; dotCls: string }> = {
    running: {
      label: '실시간',
      cls: 'text-[var(--color-brand-deep)] bg-[var(--color-brand-soft)]',
      dotCls: 'bg-[var(--color-brand)] status-pulse',
    },
    done: {
      label: '완료',
      cls: 'text-[var(--color-go)] bg-[var(--color-go)]/10',
      dotCls: 'bg-[var(--color-go)]',
    },
    errored: {
      label: '오류',
      cls: 'text-[var(--color-stop)] bg-[var(--color-stop)]/10',
      dotCls: 'bg-[var(--color-stop)]',
    },
    idle: {
      label: '대기',
      cls: 'text-[var(--color-ink-faint)] bg-[var(--color-mute)]',
      dotCls: 'bg-[var(--color-ink-ghost)]',
    },
  }
  const c = map[status]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em]',
        c.cls,
      )}
    >
      <span className={cn('inline-block h-1.5 w-1.5 rounded-full', c.dotCls)} />
      {c.label}
    </span>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </span>
      <span className="font-mono text-[12.5px] font-bold tabular-nums text-[var(--color-ink)]">
        {value}
      </span>
    </div>
  )
}

function PanelFooter({
  graph,
  activeNode,
  status,
}: {
  graph: GraphInfo | null
  activeNode: string | null
  status: RunStatus
}) {
  const hint =
    status === 'running'
      ? activeNode ?? '시작 중'
      : status === 'done'
        ? '완료'
        : graph
          ? '대기'
          : '—'
  const hintCls =
    status === 'running'
      ? 'text-[var(--color-brand-deep)]'
      : status === 'done'
        ? 'text-[var(--color-go)]'
        : 'text-[var(--color-ink-ghost)]'

  return (
    <footer className="border-t border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
          현재
        </span>
        <span className={cn('font-mono truncate text-[11.5px] font-bold', hintCls)}>{hint}</span>
      </div>
    </footer>
  )
}

/* ────────────── Execution flow (running / done view) ──────────────
   Vertical timeline of hops actually visited. Grows downward as the
   orchestrator routes to more workers. Idle state uses TopologyPreview
   (the static dagre view) instead.
*/

function ExecutionFlow({
  graph,
  history,
  activeNode,
  busy,
  endBurst,
}: {
  graph: GraphInfo
  history: string[]
  activeNode: string | null
  busy: boolean
  endBurst: boolean
}) {
  // Index node metadata for fast lookup by id.
  const nodeById = useMemo(() => {
    const m = new Map<string, GraphInfo['nodes'][number]>()
    for (const n of graph.nodes) m.set(n.id, n)
    return m
  }, [graph])

  // Auto-scroll to keep the latest hop in view as the run progresses.
  const tailRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    tailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [history.length, busy])

  const ended = !busy && history.length > 0

  return (
    <div className="scrollbar-thin h-full overflow-y-auto bg-[var(--color-canvas)] px-4 py-4">
      <ol className="flex flex-col gap-0">
        {history.map((id, i) => {
          const isLast = i === history.length - 1
          const meta = nodeById.get(id)
          const status: 'active' | 'done' = isLast && busy && id === activeNode ? 'active' : 'done'
          return (
            <li key={`${id}-${i}`} className="flex flex-col">
              <HopCard
                index={i + 1}
                nodeId={id}
                kind={meta?.kind ?? 'agent'}
                description={meta?.description ?? null}
                status={status}
              />
              {(i < history.length - 1 || busy) && <Connector />}
            </li>
          )
        })}
        {ended && (
          <li>
            <EndPill burst={endBurst} />
          </li>
        )}
      </ol>
      <div ref={tailRef} />
    </div>
  )
}

function HopCard({
  index,
  nodeId,
  kind,
  description,
  status,
}: {
  index: number
  nodeId: string
  kind: GraphInfo['nodes'][number]['kind']
  description: string | null
  status: 'active' | 'done'
}) {
  const Icon = iconForAgent(nodeId, kind)
  const isActive = status === 'active'
  return (
    <div
      className={cn(
        'fade-up relative flex items-start gap-3 rounded-xl border bg-[var(--color-surface)] px-3 py-2.5 transition-all',
        isActive
          ? 'border-[var(--color-brand)] shadow-brand-glow'
          : 'border-[var(--color-line)] shadow-card',
      )}
    >
      <span className="font-mono w-6 flex-shrink-0 pt-0.5 text-right text-[10.5px] font-bold tabular-nums text-[var(--color-ink-faint)]">
        {String(index).padStart(2, '0')}
      </span>
      <Icon
        className={cn(
          'mt-0.5 h-4 w-4 flex-shrink-0 stroke-[1.75]',
          isActive ? 'text-[var(--color-brand)]' : 'text-[var(--color-ink-faint)]',
        )}
      />
      <div className="min-w-0 flex-1">
        <div
          className={cn(
            'truncate text-[13px] font-bold tracking-tight leading-tight',
            isActive ? 'text-[var(--color-brand-deep)]' : 'text-[var(--color-ink)]',
          )}
        >
          {nodeId}
        </div>
        {description && (
          <div className="break-keep mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--color-ink-faint)]">
            {description}
          </div>
        )}
      </div>
      <HopStatusMark status={status} />
    </div>
  )
}

function HopStatusMark({ status }: { status: 'active' | 'done' }) {
  if (status === 'active') {
    return (
      <span className="relative mt-1 flex h-2 w-2 flex-shrink-0 items-center justify-center">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-brand)] opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--color-brand)]" />
      </span>
    )
  }
  return (
    <span className="mt-0.5 grid h-4 w-4 flex-shrink-0 place-items-center rounded-full bg-[var(--color-brand)] text-white">
      <Check className="h-2.5 w-2.5 stroke-[3]" aria-label="완료" />
    </span>
  )
}

function Connector() {
  return (
    <div className="ml-[42px] flex h-3 items-center">
      <span className="block h-full w-px bg-[var(--color-line-strong)]" />
    </div>
  )
}

function EndPill({ burst }: { burst: boolean }) {
  return (
    <div className="mt-2 flex justify-center">
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full border border-[var(--color-brand)] bg-[var(--color-brand)] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white shadow-brand-glow',
          burst && 'end-burst',
        )}
      >
        <Check className="h-2.5 w-2.5 stroke-[3]" />
        END
      </span>
    </div>
  )
}

/* ────────────── Idle state (no execution yet) ──────────────
   Calm placeholder — the operator hasn't kicked off a turn so there's
   nothing to show on the timeline. We still surface the agent kind +
   leaf agent count so the panel feels intentional rather than blank.
*/

function IdleState({ graph }: { graph: GraphInfo }) {
  const leafCount = graph.nodes.filter((n) => n.kind !== 'sentinel').length
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="grid h-10 w-10 place-items-center rounded-lg bg-[var(--color-mute)] text-[var(--color-ink-ghost)]">
        <Sparkles className="h-4 w-4 stroke-[1.5]" />
      </div>
      <p className="break-keep max-w-[220px] text-[12px] font-semibold text-[var(--color-ink-soft)]">
        메시지를 보내면 실행 흐름이 여기에 한 단계씩 표시됩니다.
      </p>
      <p className="break-keep text-[10.5px] text-[var(--color-ink-faint)]">
        <span className="font-mono tabular-nums">{leafCount}</span>개 노드 대기 중
      </p>
    </div>
  )
}

/* ────────────── icon mapping ────────────── */

function iconForAgent(
  agent: string | undefined,
  kind: GraphInfo['nodes'][number]['kind'],
): LucideIcon {
  if (kind === 'supervisor' || kind === 'orchestrator') return GitBranch
  const a = (agent ?? '').toLowerCase()
  if (a.includes('research')) return Search
  if (a.includes('writ')) return PenLine
  if (a.includes('cod') || a.includes('dev')) return Code2
  if (a.includes('chat') || a.includes('assist')) return Compass
  return Layers
}

/* ────────────── empty / loading / error ────────────── */

function LoadingState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <div className="relative h-7 w-7">
        <div className="absolute inset-0 rounded-full border-2 border-[var(--color-brand-soft)]" />
        <div className="spin-slow absolute inset-0 rounded-full border-2 border-transparent border-t-[var(--color-brand)]" />
      </div>
      <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        그래프 불러오는 중
      </span>
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex h-full flex-col items-start justify-center gap-2 px-5 py-6">
      <div className="flex items-center gap-2 text-[var(--color-stop)]">
        <TriangleAlert className="h-3.5 w-3.5 stroke-[1.75]" />
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em]">
          그래프 로드 실패
        </span>
      </div>
      <p className="break-keep text-[11.5px] leading-snug text-[var(--color-ink-soft)]">
        {message}
      </p>
    </div>
  )
}

/* ────────────── kind glyph / label ────────────── */

function KindGlyph({
  kind,
  status,
}: {
  kind: GraphRunnableKind | undefined
  status: RunStatus
}) {
  const Icon =
    kind === 'workflow'
      ? Workflow
      : kind === 'supervisor' || kind === 'orchestrator'
        ? GitBranch
        : kind === 'agent'
          ? Layers
          : status === 'running'
            ? CircleDot
            : Layers

  return (
    <div
      className={cn(
        'grid h-8 w-8 flex-shrink-0 place-items-center rounded-md',
        status === 'running'
          ? 'bg-[var(--color-brand)] text-white shadow-brand-glow'
          : status === 'done'
            ? 'bg-[var(--color-go)]/10 text-[var(--color-go)]'
            : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]',
      )}
    >
      <Icon className="h-4 w-4 stroke-[1.75]" />
    </div>
  )
}

function kindLabel(kind: GraphRunnableKind | undefined): string {
  // Operator-facing taxonomy — supervisor/orchestrator collapsed into
  // 라우팅 워크플로우; one-shot vs iterative is implementation detail.
  switch (kind) {
    case 'workflow':
      return '직렬 워크플로우'
    case 'orchestrator':
    case 'supervisor':
      return '라우팅 워크플로우'
    case 'agent':
      return '단일 에이전트'
    default:
      return '—'
  }
}
