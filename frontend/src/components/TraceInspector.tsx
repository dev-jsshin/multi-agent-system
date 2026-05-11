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
  Check,
  ChevronRight,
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
type NodeStatus = 'idle' | 'active' | 'complete' | 'final'

interface NodeData extends Record<string, unknown> {
  label: string
  kind: 'agent' | 'supervisor' | 'orchestrator' | 'sentinel'
  agent?: string
  description?: string | null
  sentinel?: 'start' | 'end'
  status: NodeStatus
  endBurst?: boolean
}

const NODE_W = 200
const NODE_H_AGENT = 60
const NODE_H_SENTINEL = 32

/* ─────────────────────────────────────────────────────────────────
   Trace inspector — humanized topology viewer.

   Visual posture:
   • Soft rounded-2xl pill nodes on a calm canvas
   • Single inline glyph + name (no boxed icon chip)
   • Active node carries a persistent "● 실행 중 · {agent}" marker that
     hovers above so the operator's eye lands on it instantly
   • Edges are bezier with animated travelling dashes into the active
     target, drop-shadow glow on the live segment, dashed translucent
     back-edges for orchestrator loops
   • End sentinel is a low-key pill that bursts into a brand chip when
     a run completes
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
  variant = 'panel',
}: TraceInspectorProps) {
  const [graph, setGraph] = useState<GraphInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<string[]>([])
  const [endBurst, setEndBurst] = useState(false)
  const prevBusyRef = useRef(busy)
  const rf = useReactFlow()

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

  const { nodes, edges } = useMemo(() => {
    if (!graph) return { nodes: [], edges: [] }
    return buildFlow({ graph, activeNode, history, busy, endBurst })
  }, [graph, activeNode, history, busy, endBurst])

  useEffect(() => {
    if (!nodes.length) return
    const t = window.setTimeout(() => rf.fitView({ padding: 0.22, duration: 380 }), 80)
    return () => window.clearTimeout(t)
  }, [nodes, rf])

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
      {graph && history.length > 0 && (
        <PathBreadcrumb history={history} activeNode={activeNode} />
      )}

      <div className="relative flex-1 overflow-hidden">
        {error ? (
          <ErrorState message={error} />
        ) : !graph ? (
          <LoadingState />
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            fitView
            fitViewOptions={{ padding: 0.22 }}
            proOptions={{ hideAttribution: true }}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            zoomOnDoubleClick={false}
            panOnScroll
            minZoom={0.45}
            maxZoom={1.6}
            defaultEdgeOptions={{ type: 'bezier', animated: false }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={18}
              size={1}
              color="rgba(154, 161, 172, 0.28)"
            />
          </ReactFlow>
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

function PathBreadcrumb({
  history,
  activeNode,
}: {
  history: string[]
  activeNode: string | null
}) {
  return (
    <div className="border-b border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2">
      <div className="mb-1 flex items-center gap-1.5">
        <Sparkles className="h-2.5 w-2.5 stroke-[2] text-[var(--color-brand)]" />
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
          실행 경로
        </span>
      </div>
      <div className="scrollbar-thin -mx-1 flex items-center gap-1 overflow-x-auto px-1">
        {history.map((id, i) => {
          const current = i === history.length - 1 && id === activeNode
          return (
            <Fragment key={`${id}-${i}`}>
              {i > 0 && (
                <ChevronRight className="h-2.5 w-2.5 flex-shrink-0 stroke-[2] text-[var(--color-ink-ghost)]" />
              )}
              <span
                className={cn(
                  'font-mono whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition-colors',
                  current
                    ? 'bg-[var(--color-brand)] text-white shadow-brand-glow'
                    : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]',
                )}
              >
                {id}
              </span>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

/* ────────────── React Flow node types ────────────── */

const NODE_TYPES = {
  pill: PillNode,
  sentinel: SentinelNode,
}

function iconForAgent(agent: string | undefined, kind: NodeData['kind']): LucideIcon {
  if (kind === 'supervisor' || kind === 'orchestrator') return GitBranch
  const a = (agent ?? '').toLowerCase()
  if (a.includes('research')) return Search
  if (a.includes('writ')) return PenLine
  if (a.includes('cod') || a.includes('dev')) return Code2
  if (a.includes('chat') || a.includes('assist')) return Compass
  return Layers
}

function PillNode({ data }: NodeProps<RFNode<NodeData>>) {
  const isActive = data.status === 'active'
  const isComplete = data.status === 'complete'
  const Icon = iconForAgent(data.agent, data.kind)

  return (
    <div className={cn('group/node relative', isActive && 'node-pop')}>
      <Handle type="target" position={Position.Top} isConnectable={false} />

      {/* Floating "실행 중" marker — always visible above the active node */}
      {isActive && (
        <div
          aria-hidden="true"
          className="active-marker pointer-events-none absolute left-1/2 -top-7 z-30 -translate-x-1/2 whitespace-nowrap"
        >
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-brand)] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] text-white shadow-brand-glow">
            <span className="relative flex h-1.5 w-1.5 items-center justify-center">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70 opacity-70" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
            </span>
            실행 중
          </span>
        </div>
      )}

      {/* Halo behind the active card */}
      {isActive && (
        <div
          aria-hidden="true"
          className="node-halo pointer-events-none absolute -inset-2 rounded-[20px] bg-[var(--color-brand-soft)]"
        />
      )}

      <div
        className={cn(
          'relative flex w-[200px] items-center gap-2.5 rounded-2xl border bg-[var(--color-surface)] px-3 py-2.5 transition-all duration-200',
          isActive
            ? 'border-[var(--color-brand)] shadow-brand-glow'
            : isComplete
              ? 'border-[var(--color-brand)]/35 bg-[var(--color-brand-soft)]/40'
              : 'border-[var(--color-line)] shadow-card hover:border-[var(--color-line-strong)] hover:shadow-card-hover',
        )}
      >
        <Icon
          className={cn(
            'h-4 w-4 flex-shrink-0 stroke-[1.75]',
            isActive
              ? 'text-[var(--color-brand)]'
              : isComplete
                ? 'text-[var(--color-brand-ink)]'
                : 'text-[var(--color-ink-faint)]',
          )}
        />
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              'truncate text-[12.5px] font-bold tracking-tight leading-tight',
              isActive ? 'text-[var(--color-brand-deep)]' : 'text-[var(--color-ink)]',
            )}
          >
            {data.label}
          </div>
          {data.agent && data.agent !== data.label && (
            <div className="font-mono mt-px truncate text-[10px] uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
              {data.agent}
            </div>
          )}
        </div>
        <NodeStateMark status={data.status} />
      </div>

      {/* Hover peek surfaces description */}
      {data.description && !isActive && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute left-1/2 top-full z-20 mt-1.5 w-[208px] -translate-x-1/2',
            'opacity-0 translate-y-1 transition-all duration-150',
            'group-hover/node:opacity-100 group-hover/node:translate-y-0',
          )}
        >
          <div className="break-keep rounded-md border border-[var(--color-line)] bg-[var(--color-ink)] px-2 py-1.5 text-[10.5px] leading-snug text-white shadow-pop">
            {data.description}
          </div>
        </div>
      )}

      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}

function NodeStateMark({ status }: { status: NodeStatus }) {
  if (status === 'active') {
    return (
      <span
        aria-label="실행 중"
        className="relative flex h-2 w-2 flex-shrink-0 items-center justify-center"
      >
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-brand)] opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--color-brand)]" />
      </span>
    )
  }
  if (status === 'complete') {
    return (
      <span className="grid h-4 w-4 flex-shrink-0 place-items-center rounded-full bg-[var(--color-brand)] text-white">
        <Check aria-label="완료" className="h-2.5 w-2.5 stroke-[3]" />
      </span>
    )
  }
  return (
    <span
      aria-label="대기"
      className="inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[var(--color-ink-ghost)]/60"
    />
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
          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] transition-all duration-300',
          isLit
            ? 'border-[var(--color-brand)] bg-[var(--color-brand)] text-white shadow-brand-glow'
            : 'border-dashed border-[var(--color-line-strong)] bg-[var(--color-surface)] text-[var(--color-ink-faint)]',
          burst && 'end-burst',
        )}
      >
        {isEnd ? (
          isLit ? (
            <Check className="h-2.5 w-2.5 stroke-[3]" />
          ) : (
            <CircleDot className="h-2.5 w-2.5 stroke-[2]" />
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

/* ────────────── flow build ────────────── */

interface BuildArgs {
  graph: GraphInfo
  activeNode: string | null
  history: string[]
  busy: boolean
  endBurst: boolean
}

function buildFlow({ graph, activeNode, history, busy, endBurst }: BuildArgs): {
  nodes: RFNode<NodeData>[]
  edges: Edge[]
} {
  const isRouter = graph.kind === 'supervisor' || graph.kind === 'orchestrator'
  const routerId = isRouter
    ? graph.nodes.find((n) => n.kind === 'supervisor' || n.kind === 'orchestrator')?.id
    : null

  const raw: RFNode<NodeData>[] = graph.nodes.map((n) => {
    const status = computeNodeStatus({ n, activeNode, history, busy })
    if (n.kind === 'sentinel') {
      return {
        id: n.id,
        type: 'sentinel',
        position: { x: 0, y: 0 },
        data: {
          label: n.label || (n.id === '__start__' ? '시작' : '끝'),
          kind: 'sentinel',
          sentinel: n.id === '__start__' ? 'start' : 'end',
          status,
          endBurst,
        },
      }
    }
    return {
      id: n.id,
      type: 'pill',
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

  const edges: Edge[] = graph.edges.map((e, i) => {
    const isConditional = !!e.conditional
    const isLoop = !!e.loop
    const targetActive = busy && activeNode === e.to
    const traversed = history.includes(e.to)
    const sourceTraversed =
      e.from === '__start__' ||
      history.includes(e.from) ||
      (isRouter && e.from === routerId && history.length > 0)

    const isActiveEdge = targetActive && sourceTraversed
    const isCompleteEdge = traversed && !targetActive

    const color = isActiveEdge
      ? 'var(--color-brand)'
      : isCompleteEdge
        ? 'rgba(14, 165, 233, 0.6)'
        : isLoop
          ? 'rgba(14, 165, 233, 0.3)'
          : 'var(--color-line-strong)'

    return {
      id: `e-${i}-${e.from}-${e.to}`,
      source: e.from,
      target: e.to,
      type: 'bezier',
      className: isActiveEdge ? 'edge-active' : undefined,
      style: {
        stroke: color,
        strokeWidth: isActiveEdge ? 2 : 1.25,
        strokeDasharray: isActiveEdge
          ? '8 6'
          : (isConditional && !isCompleteEdge) || isLoop
            ? '4 4'
            : undefined,
      },
    }
  })

  // Pass forward edges only to dagre so loop back-edges don't flatten
  // the layout. Back-edges still render via React Flow using the
  // dagre-computed positions.
  const layoutEdges = edges.filter((_, i) => !graph.edges[i]!.loop)
  const positioned = layout(raw, layoutEdges)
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
  const isRouter = n.kind === 'supervisor' || n.kind === 'orchestrator'
  if (isRouter && history.length > 0) return 'complete'
  if (isRouter && busy && history.length === 0) return 'active'
  return 'idle'
}

function layout(nodes: RFNode<NodeData>[], edges: Edge[]): RFNode<NodeData>[] {
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: 'TB', ranksep: 72, nodesep: 44, marginx: 28, marginy: 28 })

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
