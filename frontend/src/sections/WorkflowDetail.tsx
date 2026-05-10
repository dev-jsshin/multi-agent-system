import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  GitBranch,
  MessagesSquare,
  Play,
  Plug,
  RefreshCw,
  Sparkles,
  Square,
  Workflow as WorkflowIcon,
} from 'lucide-react'
import { fetchAgentDetail, fetchWorkflowDetail } from '@/api/agents'
import { fetchRuns } from '@/api/runs'
import { Markdown } from '@/components/Markdown'
import { TraceInspector } from '@/components/TraceInspector'
import { PageShell, TYPE } from '@/components/section-controls'
import { useTaskRun } from '@/hooks/useTaskRun'
import { cn } from '@/lib/cn'
import type {
  AgentDetail,
  AgentKind,
  RunSummary,
  WorkflowDetailResponse,
} from '@/types'

type DetailKind = 'workflow' | 'agent_router' | 'agent_simple'

interface ResolvedDetail {
  kind: DetailKind
  name: string
  description: string | null
  /** For agent_router/simple */
  agent?: AgentDetail
  /** For workflow */
  workflow?: WorkflowDetailResponse
}

export function WorkflowDetail() {
  return <DetailPage variant="workflow" />
}

export function AgentDetail() {
  return <DetailPage variant="agent" />
}

function DetailPage({ variant }: { variant: 'workflow' | 'agent' }) {
  const { name = '' } = useParams<{ name: string }>()
  const navigate = useNavigate()
  const [detail, setDetail] = useState<ResolvedDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [runs, setRuns] = useState<RunSummary[]>([])

  useEffect(() => {
    if (!name) return
    const ac = new AbortController()
    setDetail(null)
    setError(null)
    void resolve(variant, name, ac.signal)
      .then(setDetail)
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message)
      })
    void fetchRuns({ agent: name, limit: 10 }, ac.signal)
      .then(setRuns)
      .catch(() => {
        /* runs are best-effort */
      })
    return () => ac.abort()
  }, [variant, name])

  const backTo = variant === 'workflow' ? '/workflows' : '/agents'
  const backLabel = variant === 'workflow' ? '워크플로우' : '에이전트'

  if (error) {
    return (
      <PageShell>
        <BackBar to={backTo} label={backLabel} />
        <div className="mt-4 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2 text-[12px] text-[var(--color-stop)]">
          불러오지 못했습니다: {error}
        </div>
      </PageShell>
    )
  }
  if (!detail) {
    return (
      <PageShell>
        <BackBar to={backTo} label={backLabel} />
        <p className="mt-4 text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      </PageShell>
    )
  }

  return (
    <PageShell>
      <BackBar to={backTo} label={backLabel} />
      <Hero detail={detail} runs={runs} onSwitchVariant={navigate} />
      <StatsStrip runs={runs} />

      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7" title="구성">
          <div className="h-[320px] overflow-hidden rounded-md border border-[var(--color-line)]">
            <TraceInspector
              runnable={detail.name}
              activeNode={null}
              busy={false}
              variant="embedded"
            />
          </div>
        </Card>
        <Card className="lg:col-span-5" title="할 수 있는 일">
          <Capabilities detail={detail} />
        </Card>
      </div>

      {/* 단발 실행 — workflow only. Other kinds use chat. */}
      {detail.kind === 'workflow' && <TaskRunner agentName={detail.name} />}

      <Card className="mt-5" title="최근 실행" hint={`${runs.length}건`}>
        {runs.length === 0 ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">
            아직 실행 이력이 없습니다.
          </p>
        ) : (
          <RecentRuns runs={runs} />
        )}
      </Card>
    </PageShell>
  )
}

async function resolve(
  variant: 'workflow' | 'agent',
  name: string,
  signal: AbortSignal,
): Promise<ResolvedDetail> {
  if (variant === 'workflow') {
    // A "workflow" in the URL can map to either a YAML workflow or a
    // router agent (supervisor/orchestrator). Try workflow first, fall
    // back to agent — matches the runtime resolver in graph.py.
    try {
      const wf = await fetchWorkflowDetail(name, signal)
      return {
        kind: 'workflow',
        name: wf.name,
        description: wf.description,
        workflow: wf,
      }
    } catch {
      const a = await fetchAgentDetail(name, signal)
      if (a.kind !== 'supervisor' && a.kind !== 'orchestrator') {
        // It's a single agent — caller asked for a workflow URL but
        // actually it's a leaf. Render as agent_simple anyway.
        return {
          kind: 'agent_simple',
          name: a.name,
          description: a.description,
          agent: a,
        }
      }
      return { kind: 'agent_router', name: a.name, description: a.description, agent: a }
    }
  }
  const a = await fetchAgentDetail(name, signal)
  return {
    kind: a.kind === 'agent' ? 'agent_simple' : 'agent_router',
    name: a.name,
    description: a.description,
    agent: a,
  }
}

/* ─────────────── back bar ─────────────── */

function BackBar({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-ink-faint)] transition-colors hover:text-[var(--color-brand-ink)]"
    >
      <ArrowLeft className="h-3 w-3 stroke-[2]" />
      {label}
    </Link>
  )
}

/* ─────────────── hero ─────────────── */

function Hero({
  detail,
  runs,
  onSwitchVariant: _onSwitchVariant,
}: {
  detail: ResolvedDetail
  runs: RunSummary[]
  onSwitchVariant: (path: string) => void
}) {
  const Icon = pickIcon(detail.kind, detail.agent?.kind)
  const lastRun = runs[0]
  return (
    <header className="mt-3 flex items-start justify-between gap-4 border-b border-[var(--color-line)] pb-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid h-12 w-12 flex-shrink-0 place-items-center rounded-lg bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
          <Icon className="h-5 w-5 stroke-[1.5]" />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className={cn('text-[22px] tracking-[-0.012em]', 'font-bold text-[var(--color-ink)]')}>
              {detail.name}
            </h1>
            <KindTag kind={detail.kind} agentKind={detail.agent?.kind} />
          </div>
          {detail.description && (
            <p className={cn('break-keep mt-1.5 max-w-2xl', TYPE.pageSubtitle)}>
              {detail.description}
            </p>
          )}
          {lastRun && (
            <p className="font-mono mt-2 text-[10.5px] text-[var(--color-ink-ghost)]">
              마지막 실행 {timeAgo(lastRun.started_at)}
              <span className="mx-1.5 text-[var(--color-ink-ghost)]">·</span>
              총 <span className="text-[var(--color-ink-soft)]">{runs.length}</span>건
            </p>
          )}
        </div>
      </div>
      <Link
        to="/chat"
        state={{ targetAgent: detail.name }}
        className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 py-2 text-[12.5px] font-semibold text-white shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)]"
      >
        <MessagesSquare className="h-3.5 w-3.5 stroke-[2]" />
        채팅으로 테스트
      </Link>
    </header>
  )
}

function pickIcon(kind: DetailKind, agentKind?: AgentKind) {
  if (kind === 'workflow') return WorkflowIcon
  if (kind === 'agent_router') return GitBranch
  if (agentKind === 'supervisor' || agentKind === 'orchestrator') return GitBranch
  return Bot
}

function KindTag({ kind, agentKind }: { kind: DetailKind; agentKind?: AgentKind }) {
  const label =
    kind === 'workflow'
      ? '워크플로우'
      : agentKind === 'orchestrator'
        ? '오케스트레이터'
        : agentKind === 'supervisor'
          ? '슈퍼바이저'
          : '단일 에이전트'
  return (
    <span className="font-mono inline-flex items-center rounded-full border border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
      {label}
    </span>
  )
}

/* ─────────────── stats strip ─────────────── */

function StatsStrip({ runs }: { runs: RunSummary[] }) {
  const completed = runs.filter((r) => r.duration_ms !== null)
  const avgMs =
    completed.length === 0
      ? 0
      : Math.round(
          completed.reduce((s, r) => s + (r.duration_ms ?? 0), 0) / completed.length,
        )
  const successRate = runs.length === 0 ? 0 : (completed.filter((r) => r.status === 'complete').length / runs.length) * 100
  const tokens = runs.reduce((s, r) => s + r.input_tokens + r.output_tokens, 0)
  const last = runs[0]

  return (
    <section className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-[var(--color-line)] sm:grid-cols-4">
      <Stat label="총 실행" value={runs.length} suffix="건" />
      <Stat label="평균 지연" value={fmtMs(avgMs)} />
      <Stat label="총 토큰" value={fmtNum(tokens)} />
      <Stat
        label="성공률"
        value={runs.length === 0 ? '—' : `${successRate.toFixed(0)}%`}
        sub={last ? `마지막 ${timeAgo(last.started_at)}` : undefined}
      />
    </section>
  )
}

function Stat({
  label,
  value,
  suffix,
  sub,
}: {
  label: string
  value: string | number
  suffix?: string
  sub?: string
}) {
  return (
    <div className="bg-[var(--color-surface)] px-4 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </div>
      <div className="font-mono mt-0.5 flex items-baseline gap-1 text-[18px] font-bold tabular-nums text-[var(--color-ink)]">
        {value}
        {suffix && (
          <span className="text-[11px] font-semibold text-[var(--color-ink-faint)]">{suffix}</span>
        )}
      </div>
      {sub && <div className="font-mono mt-0.5 text-[10px] text-[var(--color-ink-ghost)]">{sub}</div>}
    </div>
  )
}

/* ─────────────── card primitive ─────────────── */

function Card({
  title,
  hint,
  children,
  className,
}: {
  title: string
  hint?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 shadow-card',
        className,
      )}
    >
      <header className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-[12px] font-bold tracking-tight text-[var(--color-ink)]">
          {title}
        </h2>
        {hint && (
          <span className="font-mono text-[10.5px] text-[var(--color-ink-faint)]">{hint}</span>
        )}
      </header>
      {children}
    </section>
  )
}

/* ─────────────── capabilities (user-facing, no internal config) ─────────────── */

function Capabilities({ detail }: { detail: ResolvedDetail }) {
  if (detail.kind === 'workflow' && detail.workflow) {
    return <WorkflowCapabilities wf={detail.workflow} />
  }
  if (detail.agent) return <AgentCapabilities agent={detail.agent} />
  return null
}

function WorkflowCapabilities({ wf }: { wf: WorkflowDetailResponse }) {
  return (
    <div className="space-y-3 text-[12px]">
      <CapabilityHeader
        icon={<Bot className="h-3.5 w-3.5 stroke-[1.75]" />}
        label="흐름"
        hint={`${wf.nodes.length}단계`}
      />
      <ol className="space-y-1.5">
        {wf.nodes.map((n, i) => (
          <li key={n.id}>
            <Link
              to={`/agents/${encodeURIComponent(n.agent)}`}
              className="group flex items-baseline gap-2 rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-2.5 py-1.5 transition-colors hover:border-[var(--color-brand)]/40 hover:bg-[var(--color-brand-soft)]/30"
            >
              <span className="font-mono text-[10px] tabular-nums text-[var(--color-ink-ghost)]">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="font-semibold text-[var(--color-ink)]">{n.label}</span>
              {n.agent_description && (
                <span className="break-keep ml-auto truncate text-[10.5px] text-[var(--color-ink-faint)]">
                  {n.agent_description}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}

function AgentCapabilities({ agent }: { agent: AgentDetail }) {
  const hasAnything =
    agent.delegates_to.length > 0 ||
    agent.mcp_servers.length > 0 ||
    agent.knowledge.length > 0
  return (
    <div className="space-y-4 text-[12px]">
      {agent.delegates_to.length > 0 && (
        <div>
          <CapabilityHeader
            icon={<GitBranch className="h-3.5 w-3.5 stroke-[1.75]" />}
            label="위임할 수 있는 에이전트"
            hint={`${agent.delegates_to.length}명`}
          />
          <ul className="mt-2 space-y-1">
            {agent.delegates_to.map((d) => (
              <li key={d}>
                <Link
                  to={`/agents/${encodeURIComponent(d)}`}
                  className="group flex items-center gap-2 rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-2.5 py-1.5 transition-colors hover:border-[var(--color-brand)]/40 hover:bg-[var(--color-brand-soft)]/30"
                >
                  <Bot className="h-3 w-3 stroke-[1.75] text-[var(--color-brand)]" />
                  <span className="font-semibold text-[var(--color-ink)]">{d}</span>
                  <ChevronRight className="ml-auto h-3 w-3 stroke-[1.75] text-[var(--color-ink-ghost)] opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {agent.mcp_servers.length > 0 && (
        <div>
          <CapabilityHeader
            icon={<Plug className="h-3.5 w-3.5 stroke-[1.75]" />}
            label="사용 가능한 도구"
            hint={`${agent.mcp_servers.length}종`}
          />
          <ul className="mt-2 flex flex-wrap gap-1">
            {agent.mcp_servers.map((m) => (
              <li
                key={m}
                className="font-mono inline-flex items-center gap-1 rounded-md bg-[var(--color-mute)] px-1.5 py-0.5 text-[11px] text-[var(--color-ink-soft)]"
              >
                <Plug className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
                {m}
              </li>
            ))}
          </ul>
        </div>
      )}

      {agent.knowledge.length > 0 && (
        <div>
          <CapabilityHeader
            icon={<Database className="h-3.5 w-3.5 stroke-[1.75]" />}
            label="참조하는 지식 베이스"
            hint={`${agent.knowledge.length}개`}
          />
          <ul className="mt-2 flex flex-wrap gap-1">
            {agent.knowledge.map((k) => (
              <li key={k}>
                <Link
                  to="/knowledge"
                  className="font-mono inline-flex items-center gap-1 rounded-md bg-[var(--color-mute)] px-1.5 py-0.5 text-[11px] text-[var(--color-ink-soft)] transition-colors hover:bg-[var(--color-brand-soft)] hover:text-[var(--color-brand-ink)]"
                >
                  <Database className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
                  {k}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!hasAnything && (
        <p className="text-[12px] text-[var(--color-ink-faint)]">
          이 에이전트는 외부 도구·지식 없이 모델 단독으로 답합니다.
        </p>
      )}
    </div>
  )
}

function CapabilityHeader({
  icon,
  label,
  hint,
}: {
  icon: React.ReactNode
  label: string
  hint?: string
}) {
  return (
    <header className="flex items-baseline gap-2">
      <span className="text-[var(--color-brand-ink)]">{icon}</span>
      <span className="text-[11.5px] font-semibold text-[var(--color-ink)]">{label}</span>
      {hint && (
        <span className="font-mono text-[10.5px] text-[var(--color-ink-faint)]">{hint}</span>
      )}
    </header>
  )
}

/* ─────────────── recent runs ─────────────── */

function RecentRuns({ runs }: { runs: RunSummary[] }) {
  return (
    <ul className="divide-y divide-[var(--color-line)]">
      {runs.slice(0, 8).map((r) => (
        <li key={r.id}>
          <Link
            to="/runs"
            className="group flex items-center gap-3 py-2.5 transition-colors hover:bg-[var(--color-mute)]/40 -mx-2 px-2 rounded"
          >
            <StatusDot status={r.status} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-semibold text-[var(--color-ink)]">
                {r.user_message || '(메시지 없음)'}
              </span>
              <span className="font-mono mt-0.5 flex items-center gap-2 text-[10.5px] text-[var(--color-ink-faint)]">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-2.5 w-2.5 stroke-[1.75]" />
                  {timeAgo(r.started_at)}
                </span>
                <span className="text-[var(--color-ink-ghost)]">·</span>
                <span className="inline-flex items-center gap-1">
                  <Cpu className="h-2.5 w-2.5 stroke-[1.75]" />
                  {fmtMs(r.duration_ms ?? 0)}
                </span>
                <span className="text-[var(--color-ink-ghost)]">·</span>
                <span className="tabular-nums">
                  {r.input_tokens + r.output_tokens} tok
                </span>
              </span>
            </span>
            <ChevronRight className="h-3 w-3 stroke-[1.75] text-[var(--color-ink-ghost)] transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

function StatusDot({ status }: { status: RunSummary['status'] }) {
  const color =
    status === 'complete'
      ? 'var(--color-go)'
      : status === 'running'
        ? 'var(--color-brand)'
        : status === 'error'
          ? 'var(--color-stop)'
          : 'var(--color-ink-ghost)'
  const Icon =
    status === 'complete'
      ? CheckCircle2
      : status === 'error'
        ? AlertTriangle
        : Sparkles
  return (
    <span
      className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-md"
      style={{ background: `${color}1F`, color }}
    >
      <Icon className="h-3 w-3 stroke-[1.75]" />
    </span>
  )
}

/* ─────────────── task runner (workflow only) ─────────────── */

function TaskRunner({ agentName }: { agentName: string }) {
  const t = useTaskRun()
  const [input, setInput] = useState('')

  const submit = () => {
    if (t.running) return
    void t.run(agentName, input)
  }

  const elapsed =
    t.startedAt && (t.endedAt ?? Date.now())
      ? (t.endedAt ?? Date.now()) - t.startedAt
      : 0

  return (
    <Card
      className="mt-5"
      title="단발 실행"
      hint="이 페이지에서 한 번 돌리고 결과·트레이스 확인"
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit()
            }}
            rows={4}
            placeholder="입력을 작성하고 ⌘/Ctrl + Enter 또는 실행 버튼을 누르세요…"
            disabled={t.running}
            className={cn(
              'w-full resize-none rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)]',
              'px-3 py-2.5 text-[13px] leading-snug text-[var(--color-ink)]',
              'placeholder:text-[var(--color-ink-ghost)]',
              'focus:outline-none focus:border-[var(--color-brand)]/45 focus:bg-[var(--color-surface)] focus:ring-2 focus:ring-[var(--color-brand-soft)]',
              t.running && 'opacity-60',
            )}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] text-[var(--color-ink-faint)]">
              {t.running
                ? `진행 중 · ${(elapsed / 1000).toFixed(1)}s`
                : t.endedAt
                  ? `완료 · ${(elapsed / 1000).toFixed(1)}s`
                  : '준비'}
              {t.runId && (
                <>
                  <span className="mx-1.5 text-[var(--color-ink-ghost)]">·</span>
                  <Link
                    to="/runs"
                    className="text-[var(--color-brand-ink)] underline-offset-2 hover:underline"
                  >
                    실행 ID
                  </Link>
                </>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              {t.endedAt && !t.running && (
                <button
                  onClick={() => t.reset()}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1.5 text-[11.5px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]"
                >
                  <RefreshCw className="h-3 w-3 stroke-[1.75]" />
                  초기화
                </button>
              )}
              {t.running ? (
                <button
                  onClick={() => t.stop()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-stop)] px-3 py-1.5 text-[11.5px] font-semibold text-white shadow-card transition-colors hover:bg-[var(--color-stop)]/90"
                >
                  <Square className="h-3 w-3 fill-current" />
                  중지
                </button>
              ) : (
                <button
                  onClick={submit}
                  disabled={!input.trim()}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[11.5px] font-semibold transition-colors',
                    input.trim()
                      ? 'bg-[var(--color-brand)] text-white shadow-brand-glow hover:bg-[var(--color-brand-hover)]'
                      : 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]',
                  )}
                >
                  <Play className="h-3 w-3 fill-current stroke-[2]" />
                  실행
                </button>
              )}
            </div>
          </div>

          {/* Output */}
          <div className="mt-3 min-h-[160px] rounded-md border border-[var(--color-line)] bg-[var(--color-rail)] p-3">
            {t.error ? (
              <div className="flex items-start gap-2 text-[12px] text-[var(--color-stop)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 stroke-[1.75]" />
                <code className="font-mono break-all">{t.error}</code>
              </div>
            ) : t.output ? (
              <div className="text-[13px] leading-[1.65] text-[var(--color-ink)]">
                <Markdown>{t.output}</Markdown>
                {t.running && (
                  <span className="caret -ml-0.5 align-text-bottom" aria-hidden="true" />
                )}
              </div>
            ) : t.running ? (
              <div className="flex items-center gap-2 text-[12px] text-[var(--color-ink-faint)]">
                <span className="ping-dot" aria-hidden="true" />
                준비 중…
              </div>
            ) : (
              <p className="text-[12px] text-[var(--color-ink-ghost)]">
                결과가 여기 스트리밍됩니다.
              </p>
            )}
          </div>
        </div>

        {/* Live trace */}
        <div className="lg:col-span-5">
          <div className="h-[320px] overflow-hidden rounded-md border border-[var(--color-line)]">
            <TraceInspector
              runnable={agentName}
              activeNode={t.activeNode}
              busy={t.running}
              variant="embedded"
            />
          </div>
          {t.toolCalls.length > 0 && (
            <ul className="mt-2 space-y-1">
              {t.toolCalls.map((tc) => (
                <li
                  key={tc.id}
                  className="rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-2 py-1 text-[11px]"
                >
                  <span className="font-mono font-semibold text-[var(--color-brand-ink)]">
                    {tc.name}
                  </span>
                  <span className="ml-1.5 text-[var(--color-ink-ghost)]">
                    {tc.status === 'running' ? '· 실행 중' : '· 완료'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="mt-3 flex items-center gap-1 text-[10.5px] text-[var(--color-ink-faint)]">
        <ArrowRight className="h-2.5 w-2.5 stroke-[2]" />
        멀티턴 대화로 이어가려면 우측 상단 <strong className="font-semibold text-[var(--color-ink-soft)]">채팅으로 테스트</strong> 사용
      </p>
    </Card>
  )
}

/* ─────────────── helpers ─────────────── */

function fmtMs(ms: number): string {
  if (ms === 0) return '—'
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.floor((ms % 60_000) / 1000)}s`
}

function fmtNum(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}

function timeAgo(unix: number): string {
  const diff = Date.now() / 1000 - unix
  if (diff < 60) return '방금'
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}일 전`
  const d = new Date(unix * 1000)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
