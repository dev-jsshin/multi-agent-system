import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node as RFNode,
  type NodeProps,
} from '@xyflow/react'
import dagre from '@dagrejs/dagre'
import {
  CheckCircle2,
  CircleDashed,
  CircleDot,
  Code2,
  Compass,
  GitBranch,
  Layers,
  Loader2,
  PenLine,
  Search,
  Sparkles,
  Square,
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
  onClose: () => void
}

type RunStatus = 'idle' | 'running' | 'done' | 'errored'
type NodeStatus = 'idle' | 'active' | 'complete' | 'final'

interface NodeData extends Record<string, unknown> {
  label: string
  kind: 'agent' | 'supervisor' | 'sentinel'
  agent?: string
  description?: string | null
  sentinel?: 'start' | 'end'
  status: NodeStatus
  endBurst?: boolean
}

const NODE_W = 200
const NODE_H_AGENT = 64
const NODE_H_SENTINEL = 36

/* ─────────────────────────────────────────────────────────────────
   Trace inspector — Dify-style live workflow telemetry
   React Flow canvas + Dagre auto-layout + custom Dify-ish node
   cards. Active node spins; completed nodes get a sky-soft fill;
   the END pill bursts once when a run finishes.
   ───────────────────────────────────────────────────────────────── */
export function TraceInspector(props: TraceInspectorProps) {
  return (
    <ReactFlowProvider>
      <InspectorBody {...props} />
    </ReactFlowProvider>
  )
}

function InspectorBody({
  runnable,
  activeNode,
  busy,
  onClose,
}: TraceInspectorProps) {
  const [graph, setGraph] = useState<GraphInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<string[]>([])
  const [endBurst, setEndBurst] = useState(false)
  const prevBusyRef = useRef(busy)
  const rf = useReactFlow()

  /* Fetch graph on runnable change */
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

  /* Reset traces on runnable change */
  useEffect(() => {
    setHistory([])
    setEndBurst(false)
  }, [runnable])

  /* Track active node history */
  useEffect(() => {
    if (!activeNode) return
    setHistory((h) => (h[h.length - 1] === activeNode ? h : [...h, activeNode]))
  }, [activeNode])

  /* End-of-run burst: fires once when busy transitions true → false
     with at least one node executed in this turn. */
  useEffect(() => {
    if (prevBusyRef.current && !busy && history.length > 0) {
      setEndBurst(true)
      const t = window.setTimeout(() => setEndBurst(false), 1500)
      return () => window.clearTimeout(t)
    }
    prevBusyRef.current = busy
  }, [busy, history.length])

  /* Compute React Flow nodes + edges (with statuses + layout) */
  const { nodes, edges } = useMemo(() => {
    if (!graph) return { nodes: [], edges: [] }
    return buildFlow({ graph, activeNode, history, busy, endBurst })
  }, [graph, activeNode, history, busy, endBurst])

  /* Re-fit canvas on layout changes */
  useEffect(() => {
    if (!nodes.length) return
    const t = window.setTimeout(() => rf.fitView({ padding: 0.18, duration: 280 }), 80)
    return () => window.clearTimeout(t)
  }, [nodes, rf])

  const runStatus: RunStatus = error
    ? 'errored'
    : busy
      ? 'running'
      : history.length > 0
        ? 'done'
        : 'idle'

  return (
    <aside
      className="flex h-full w-[340px] flex-col border-l border-[var(--color-line)] bg-[var(--color-rail)]"
      aria-label="트레이스 인스펙터"
    >
      <Header graph={graph} status={runStatus} onClose={onClose} />
      {graph && !error && (
        <MetaStrip graph={graph} history={history} status={runStatus} />
      )}
      {graph && history.length > 0 && (
        <PathBreadcrumb history={history} activeNode={activeNode} />
      )}

      <div className="relative flex-1 bg-[var(--color-rail)]">
        {error ? (
          <ErrorState message={error} />
        ) : !graph ? (
          <LoadingState />
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            proOptions={{ hideAttribution: true }}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            zoomOnDoubleClick={false}
            minZoom={0.4}
            maxZoom={1.6}
            defaultEdgeOptions={{
              type: 'smoothstep',
              animated: false,
            }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={14}
              size={1}
              color="var(--color-line)"
            />
          </ReactFlow>
        )}
      </div>

      <Footer graph={graph} activeNode={activeNode} status={runStatus} />
    </aside>
  )
}

/* ────────────── header / meta / footer ────────────── */

function Header({
  graph,
  status,
  onClose,
}: {
  graph: GraphInfo | null
  status: RunStatus
  onClose: () => void
}) {
  return (
    <header className="flex h-14 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-rail)] px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <KindGlyph kind={graph?.kind} status={status} />
        <div className="min-w-0">
          <code className="font-mono block truncate text-[12.5px] font-semibold leading-tight text-[var(--color-ink)]">
            {graph?.name ?? '—'}
          </code>
          <span className="font-mono mt-0.5 block text-[9px] uppercase tracking-[0.18em] text-[var(--color-ink-faint)]">
            {kindLabel(graph?.kind)}
          </span>
        </div>
      </div>
      <button
        onClick={onClose}
        className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
        aria-label="닫기"
        title="닫기"
      >
        <X className="h-3.5 w-3.5 stroke-[1.75]" />
      </button>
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
    <div className="flex items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-rail)] px-4 py-2">
      <div className="flex items-center gap-3">
        <Stat label="노드" value={String(totalNodes)} />
        <Stat label="실행" value={String(history.length)} />
      </div>
      <StatusPill status={status} />
    </div>
  )
}

function StatusPill({ status }: { status: RunStatus }) {
  const map: Record<
    RunStatus,
    { label: string; cls: string; dotCls: string }
  > = {
    running: {
      label: 'live',
      cls: 'text-[var(--color-brand)]',
      dotCls: 'bg-[var(--color-brand)] status-pulse',
    },
    done: {
      label: 'done',
      cls: 'text-[var(--color-go)]',
      dotCls: 'bg-[var(--color-go)]',
    },
    errored: {
      label: 'error',
      cls: 'text-[var(--color-stop)]',
      dotCls: 'bg-[var(--color-stop)]',
    },
    idle: {
      label: 'idle',
      cls: 'text-[var(--color-ink-faint)]',
      dotCls: 'bg-[var(--color-ink-ghost)]',
    },
  }
  const c = map[status]
  return (
    <span
      className={cn(
        'font-mono inline-flex items-center gap-1.5 text-[9.5px] uppercase tracking-[0.18em]',
        c.cls,
      )}
    >
      <span className={cn('inline-block h-1.5 w-1.5 rounded-full', c.dotCls)} />
      {c.label}
    </span>
  )
}

function Footer({
  graph,
  activeNode,
  status,
}: {
  graph: GraphInfo | null
  activeNode: string | null
  status: RunStatus
}) {
  return (
    <footer className="border-t border-[var(--color-line)] bg-[var(--color-rail)] px-4 py-2">
      <div className="font-mono flex items-center justify-between text-[9.5px] uppercase tracking-[0.16em] text-[var(--color-ink-faint)]">
        <span>실시간 트레이스</span>
        <span
          className={cn(
            'truncate',
            status === 'running'
              ? 'text-[var(--color-brand)]'
              : status === 'done'
                ? 'text-[var(--color-go)]'
                : 'text-[var(--color-ink-ghost)]',
          )}
        >
          {status === 'running'
            ? (activeNode ?? '시작 중')
            : status === 'done'
              ? '완료'
              : graph
                ? '대기'
                : '—'}
        </span>
      </div>
    </footer>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-1">
      <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[var(--color-ink-faint)]">
        {label}
      </span>
      <span className="font-mono text-[11.5px] font-bold tabular-nums text-[var(--color-ink)]">
        {value}
      </span>
    </div>
  )
}

function PathBreadcrumb({
  history,
  activeNode,
}: {
  history: string[]
  activeNode: string | null
}) {
  return (
    <div className="border-b border-[var(--color-line)] bg-[var(--color-rail)] px-4 py-2">
      <div className="font-mono mb-1 flex items-center gap-1.5 text-[9px] uppercase tracking-[0.18em] text-[var(--color-ink-faint)]">
        <Sparkles className="h-2.5 w-2.5 stroke-[2]" />
        실행 경로
      </div>
      <div className="scrollbar-thin -mx-1 flex items-center gap-1 overflow-x-auto px-1">
        {history.map((id, i) => {
          const current = i === history.length - 1 && id === activeNode
          return (
            <Fragment key={`${id}-${i}`}>
              {i > 0 && (
                <span className="text-[10px] text-[var(--color-ink-ghost)]">›</span>
              )}
              <code
                className={cn(
                  'font-mono whitespace-nowrap rounded px-1.5 py-0.5 text-[10.5px]',
                  current
                    ? 'bg-[var(--color-brand)] text-white shadow-brand-glow'
                    : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]',
                )}
              >
                {id}
              </code>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

/* ────────────── React Flow node types ────────────── */

const NODE_TYPES = {
  dify: DifyNode,
  sentinel: SentinelNode,
}

const EDGE_TYPES = {}

/* Hash → palette so each leaf agent gets a stable identity color */
const PALETTE = [
  { bg: '#E0F2FE', fg: '#0369A1' }, // sky
  { bg: '#CFFAFE', fg: '#155E75' }, // cyan
  { bg: '#CCFBF1', fg: '#115E59' }, // teal
  { bg: '#DBEAFE', fg: '#1E40AF' }, // blue
  { bg: '#E0E7FF', fg: '#4338CA' }, // indigo
  { bg: '#D1FAE5', fg: '#065F46' }, // emerald
  { bg: '#FCE7F3', fg: '#9D174D' }, // pink
] as const

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0x7fffffff
  return h
}

function iconForAgent(agent: string | undefined, kind: NodeData['kind']): LucideIcon {
  if (kind === 'supervisor') return GitBranch
  const a = (agent ?? '').toLowerCase()
  if (a.includes('research')) return Search
  if (a.includes('writ')) return PenLine
  if (a.includes('cod') || a.includes('dev')) return Code2
  if (a.includes('chat') || a.includes('assist')) return Compass
  return Layers
}

function DifyNode({ data }: NodeProps<RFNode<NodeData>>) {
  const isActive = data.status === 'active'
  const isComplete = data.status === 'complete'

  const palette = data.kind === 'supervisor'
    ? { bg: '#E0F2FE', fg: '#0C4A6E' }
    : PALETTE[hash(data.agent ?? data.label) % PALETTE.length]!

  const Icon = iconForAgent(data.agent, data.kind)

  return (
    <div className={cn('relative', isActive && 'node-pop')}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <div
        className={cn(
          'flex w-[200px] items-center gap-2.5 rounded-xl border bg-[var(--color-surface)] px-2.5 py-2 transition-all duration-200',
          isActive &&
            'border-[var(--color-brand)] shadow-brand-glow',
          isComplete &&
            'border-[var(--color-brand)]/45 bg-[var(--color-brand-soft)]/40',
          !isActive && !isComplete && 'border-[var(--color-line)]',
        )}
      >
        <div
          className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-lg"
          style={{ background: palette.bg, color: palette.fg }}
        >
          <Icon className="h-4 w-4 stroke-[1.75]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span
              className={cn(
                'truncate text-[12.5px] font-bold tracking-tight leading-tight',
                isActive
                  ? 'text-[var(--color-brand-deep)]'
                  : 'text-[var(--color-ink)]',
              )}
            >
              {data.label}
            </span>
            {data.kind === 'supervisor' && (
              <span className="font-mono shrink-0 rounded-sm bg-[var(--color-brand-soft)] px-1 py-0 text-[8.5px] font-bold uppercase tracking-wider text-[var(--color-brand-deep)]">
                SUP
              </span>
            )}
          </div>
          <div className="font-mono mt-0.5 truncate text-[9.5px] text-[var(--color-ink-faint)]">
            {data.agent && data.agent !== data.label
              ? `↳ ${data.agent}`
              : nodeKindCaption(data.kind, data.status)}
          </div>
        </div>
        <StatusBadge status={data.status} />
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}

function SentinelNode({ data }: NodeProps<RFNode<NodeData>>) {
  const isEnd = data.sentinel === 'end'
  const isLit = data.status === 'final' || data.status === 'complete'
  const burst = isEnd && data.endBurst

  return (
    <div className="relative">
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <div
        className={cn(
          'font-mono inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[9.5px] uppercase tracking-[0.2em] transition-all duration-300',
          isLit
            ? 'border-[var(--color-brand)] bg-[var(--color-brand)] text-white'
            : 'border-dashed border-[var(--color-line-strong)] bg-[var(--color-canvas)] text-[var(--color-ink-faint)]',
          burst && 'end-burst',
        )}
      >
        {isEnd ? (
          isLit ? (
            <CheckCircle2 className="h-3 w-3 stroke-[2]" />
          ) : (
            <Square className="h-2.5 w-2.5 fill-current opacity-50" />
          )
        ) : (
          <CircleDot className="h-2.5 w-2.5 stroke-[2]" />
        )}
        {data.label}
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}

function StatusBadge({ status }: { status: NodeStatus }) {
  if (status === 'active') {
    return (
      <Loader2
        className="spin-slow h-3.5 w-3.5 flex-shrink-0 stroke-[2.25] text-[var(--color-brand)]"
        aria-label="실행 중"
      />
    )
  }
  if (status === 'complete') {
    return (
      <CheckCircle2
        className="h-3.5 w-3.5 flex-shrink-0 stroke-[2] text-[var(--color-brand)]/80"
        aria-label="완료"
      />
    )
  }
  return (
    <CircleDashed
      className="h-3.5 w-3.5 flex-shrink-0 stroke-[1.5] text-[var(--color-ink-ghost)]"
      aria-label="대기"
    />
  )
}

function nodeKindCaption(kind: NodeData['kind'], status: NodeStatus): string {
  if (kind === 'supervisor') {
    return status === 'active' ? '라우팅 중…' : '라우터'
  }
  return status === 'active' ? '실행 중…' : status === 'complete' ? '완료' : '대기'
}

/* ────────────── empty / loading / error ────────────── */

function LoadingState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <div className="relative h-7 w-7">
        <div className="absolute inset-0 rounded-full border-2 border-[var(--color-brand-soft)]" />
        <div className="absolute inset-0 spin-slow rounded-full border-2 border-transparent border-t-[var(--color-brand)]" />
      </div>
      <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-ink-faint)]">
        그래프 로딩 중
      </span>
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex h-full flex-col items-start justify-center gap-2 px-5 py-6">
      <div className="flex items-center gap-2 text-[var(--color-stop)]">
        <TriangleAlert className="h-3.5 w-3.5 stroke-[1.75]" />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em]">
          그래프 로드 실패
        </span>
      </div>
      <p className="break-keep text-[11.5px] leading-snug text-[var(--color-ink-soft)]">
        {message}
      </p>
    </div>
  )
}

/* ────────────── flow build (nodes + edges with statuses + dagre layout) ────────────── */

interface BuildArgs {
  graph: GraphInfo
  activeNode: string | null
  history: string[]
  busy: boolean
  endBurst: boolean
}

function buildFlow({
  graph,
  activeNode,
  history,
  busy,
  endBurst,
}: BuildArgs): { nodes: RFNode<NodeData>[]; edges: Edge[] } {
  const isSupervisor = graph.kind === 'supervisor'
  const supervisorId = isSupervisor
    ? graph.nodes.find((n) => n.kind === 'supervisor')?.id
    : null

  /* Build raw nodes (no positions yet) */
  const raw: RFNode<NodeData>[] = graph.nodes.map((n) => {
    const status = computeNodeStatus({
      n,
      activeNode,
      history,
      busy,
    })
    if (n.kind === 'sentinel') {
      return {
        id: n.id,
        type: 'sentinel',
        position: { x: 0, y: 0 },
        data: {
          label: n.label || (n.id === '__start__' ? 'start' : 'end'),
          kind: 'sentinel',
          sentinel: n.id === '__start__' ? 'start' : 'end',
          status,
          endBurst,
        },
      }
    }
    return {
      id: n.id,
      type: 'dify',
      position: { x: 0, y: 0 },
      data: {
        label: n.label,
        kind: n.kind,
        agent: n.agent,
        description: n.description,
        status,
      },
    }
  })

  /* Build edges with status-driven styling */
  const edges: Edge[] = graph.edges.map((e, i) => {
    const isConditional = !!e.conditional
    const targetActive = busy && activeNode === e.to
    const traversed = history.includes(e.to)
    const sourceTraversed =
      e.from === '__start__' ||
      history.includes(e.from) ||
      (isSupervisor && e.from === supervisorId && history.length > 0)

    const isActiveEdge = targetActive && sourceTraversed
    const isCompleteEdge = traversed && !targetActive

    const color = isActiveEdge
      ? 'var(--color-brand)'
      : isCompleteEdge
        ? 'rgba(14, 165, 233, 0.55)'
        : 'var(--color-line-strong)'

    return {
      id: `e-${i}-${e.from}-${e.to}`,
      source: e.from,
      target: e.to,
      type: 'smoothstep',
      animated: isActiveEdge,
      style: {
        stroke: color,
        strokeWidth: isActiveEdge ? 2 : 1.5,
        strokeDasharray: isConditional && !isCompleteEdge ? '4 4' : undefined,
      },
    }
  })

  /* Dagre layout */
  const positioned = layout(raw, edges)
  return { nodes: positioned, edges }
}

function computeNodeStatus({
  n,
  activeNode,
  history,
  busy,
}: {
  n: GraphInfo['nodes'][number]
  activeNode: string | null
  history: string[]
  busy: boolean
}): NodeStatus {
  if (n.kind === 'sentinel') {
    if (n.id === '__end__' && history.length > 0 && !busy) return 'final'
    return 'idle'
  }
  if (n.id === activeNode) return 'active'
  if (history.includes(n.id)) return 'complete'
  // Supervisor specifically: once any leaf is touched, mark supervisor complete
  if (n.kind === 'supervisor' && history.length > 0) return 'complete'
  if (n.kind === 'supervisor' && busy && history.length === 0) return 'active'
  return 'idle'
}

function layout(
  nodes: RFNode<NodeData>[],
  edges: Edge[],
): RFNode<NodeData>[] {
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: 'TB', ranksep: 56, nodesep: 28, marginx: 20, marginy: 20 })

  nodes.forEach((n) => {
    const h = n.type === 'sentinel' ? NODE_H_SENTINEL : NODE_H_AGENT
    g.setNode(n.id, { width: NODE_W, height: h })
  })
  edges.forEach((e) => g.setEdge(e.source, e.target))

  dagre.layout(g)

  return nodes.map((n) => {
    const pos = g.node(n.id)
    const h = n.type === 'sentinel' ? NODE_H_SENTINEL : NODE_H_AGENT
    return {
      ...n,
      position: { x: pos.x - NODE_W / 2, y: pos.y - h / 2 },
    }
  })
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
      : kind === 'supervisor'
        ? GitBranch
        : kind === 'agent'
          ? Layers
          : status === 'running'
            ? CircleDot
            : CircleDashed

  return (
    <div
      className={cn(
        'grid h-7 w-7 flex-shrink-0 place-items-center rounded-md border',
        status === 'running'
          ? 'border-[var(--color-brand)]/40 bg-[var(--color-brand-soft)] text-[var(--color-brand)] shadow-brand-glow'
          : status === 'done'
            ? 'border-[var(--color-go)]/40 bg-[var(--color-surface)] text-[var(--color-go)]'
            : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]',
      )}
    >
      <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
    </div>
  )
}

function kindLabel(kind: GraphRunnableKind | undefined): string {
  switch (kind) {
    case 'workflow':
      return '워크플로우'
    case 'supervisor':
      return '슈퍼바이저'
    case 'agent':
      return '단일 에이전트'
    default:
      return '대기 중'
  }
}
