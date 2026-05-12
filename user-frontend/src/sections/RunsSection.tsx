import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  Cpu,
  GitBranch,
  RefreshCw,
  Sparkles,
  Workflow as WorkflowIcon,
  Wrench,
  X,
} from 'lucide-react'
import { fetchRunDetail, fetchRuns } from '@/api/runs'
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
import { cn } from '@/lib/cn'
import type { RunDetail, RunEvent, RunStatus, RunSummary } from '@/types'

type Filter = 'all' | 'complete' | 'error' | 'running'

export function RunsSection() {
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<RunDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const load = async () => {
    setRefreshing(true)
    try {
      const list = await fetchRuns({ limit: 200 })
      setRuns(list)
      setError(null)
    } catch (e) {
      const err = e as Error
      if (err.name !== 'AbortError') setError(err.message)
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  useEffect(() => {
    if (!openId) {
      setDetail(null)
      return
    }
    setDetailLoading(true)
    const ac = new AbortController()
    fetchRunDetail(openId, ac.signal)
      .then((d) => {
        setDetail(d)
        setDetailLoading(false)
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setDetailLoading(false)
      })
    return () => ac.abort()
  }, [openId])

  const list = runs ?? []

  const filtered = useMemo(() => {
    return list.filter((r) => {
      if (filter !== 'all' && r.status !== filter) return false
      if (query) {
        const q = query.toLowerCase()
        if (
          !r.user_message.toLowerCase().includes(q) &&
          !r.agent.toLowerCase().includes(q)
        )
          return false
      }
      return true
    })
  }, [list, filter, query])

  const counts = useMemo(() => {
    const out = { all: list.length, complete: 0, error: 0, running: 0 }
    for (const r of list) {
      if (r.status === 'complete') out.complete++
      else if (r.status === 'error') out.error++
      else if (r.status === 'running') out.running++
    }
    return out
  }, [list])

  return (
    <PageShell>
      <PageHeader
        title="실행 이력"
        subtitle="지난 대화 한 턴 한 턴이 어떤 모델로, 얼마의 토큰·시간으로, 어느 노드를 거쳐 끝났는지 한 곳에서."
        right={
          <button
            onClick={() => void load()}
            disabled={refreshing}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)]',
              'transition-colors hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
              refreshing && 'opacity-60',
            )}
          >
            <RefreshCw
              className={cn('h-3 w-3 stroke-[1.75]', refreshing && 'spin-slow')}
            />
            새로고침
          </button>
        }
      />

      <Toolbar>
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="메시지·에이전트 검색"
          width="w-[320px]"
        />
        <FilterTabs
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: '전체', count: counts.all },
            { value: 'complete', label: '완료', count: counts.complete },
            { value: 'running', label: '진행 중', count: counts.running },
            { value: 'error', label: '오류', count: counts.error },
          ]}
        />
      </Toolbar>

      {error && (
        <div className="mt-4 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2 text-[12px] text-[var(--color-stop)]">
          실행 이력을 불러오지 못했습니다: {error}
        </div>
      )}

      <div className="mt-5">
        {!runs ? (
          <p className="px-1 text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
        ) : filtered.length === 0 ? (
          <EmptyHero
            icon={<Activity className="h-5 w-5 stroke-[1.5]" />}
            title="조건에 맞는 실행 이력이 없습니다"
            hint="대화를 보내면 매 턴이 자동으로 기록됩니다."
          />
        ) : (
          <Directory>
            {filtered.map((r) => (
              <RunRow key={r.id} info={r} onClick={() => setOpenId(r.id)} />
            ))}
          </Directory>
        )}
      </div>

      {openId && (
        <RunDetailPanel
          open={!!openId}
          loading={detailLoading}
          detail={detail}
          onClose={() => setOpenId(null)}
        />
      )}
    </PageShell>
  )
}

/* ─────────────────── row ─────────────────── */

function RunRow({ info, onClick }: { info: RunSummary; onClick: () => void }) {
  return (
    <DirectoryRow onClick={onClick}>
      <StatusGlyph status={info.status} />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className={cn('truncate', TYPE.rowTitle)}>
            {info.user_message || '(메시지 없음)'}
          </h3>
          <AgentTag name={info.agent} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
          <Metric icon={<Clock className="h-3 w-3 stroke-[1.75]" />}>
            {formatRelative(info.started_at)}
          </Metric>
          <Metric icon={<Cpu className="h-3 w-3 stroke-[1.75]" />}>
            {info.duration_ms ? `${formatMs(info.duration_ms)}` : '—'}
          </Metric>
          <Metric icon={<Coins className="h-3 w-3 stroke-[1.75]" />}>
            <span className="tabular-nums">{info.input_tokens + info.output_tokens}</span>
            <span className="text-[var(--color-ink-ghost)]"> tok</span>
          </Metric>
          <Metric icon={<Wrench className="h-3 w-3 stroke-[1.75]" />}>
            <span className="tabular-nums">{info.tool_calls}</span>
            <span className="text-[var(--color-ink-ghost)]"> 호출</span>
          </Metric>
          <Metric icon={<GitBranch className="h-3 w-3 stroke-[1.75]" />}>
            <span className="tabular-nums">{info.node_visits}</span>
            <span className="text-[var(--color-ink-ghost)]"> 노드</span>
          </Metric>
        </div>
      </div>

      <ChevronRight className="h-3 w-3 flex-shrink-0 stroke-[1.75] text-[var(--color-ink-ghost)]" />
    </DirectoryRow>
  )
}

function StatusGlyph({ status }: { status: RunStatus }) {
  const cfg =
    status === 'running'
      ? { icon: Activity, cls: 'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]', pulse: true }
      : status === 'error'
        ? { icon: AlertTriangle, cls: 'bg-[var(--color-stop)]/10 text-[var(--color-stop)]', pulse: false }
        : status === 'aborted'
          ? { icon: X, cls: 'bg-[var(--color-mute)] text-[var(--color-ink-faint)]', pulse: false }
          : { icon: CheckCircle2, cls: 'bg-[var(--color-go)]/10 text-[var(--color-go)]', pulse: false }
  const Icon = cfg.icon
  return (
    <span
      className={cn(
        'grid h-9 w-9 flex-shrink-0 place-items-center rounded-md',
        cfg.cls,
      )}
    >
      <Icon
        className={cn('h-4 w-4 stroke-[1.75]', cfg.pulse && 'spin-slow')}
        style={cfg.pulse ? { animationDuration: '1.6s' } : undefined}
      />
    </span>
  )
}

function AgentTag({ name }: { name: string }) {
  return (
    <span className="font-mono inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-ink-faint)]">
      <WorkflowIcon className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
      {name}
    </span>
  )
}

function Metric({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-ink-faint)]">
      <span className="text-[var(--color-ink-ghost)]">{icon}</span>
      <span>{children}</span>
    </span>
  )
}

/* ─────────────────── detail panel ─────────────────── */

function RunDetailPanel({
  open,
  loading,
  detail,
  onClose,
}: {
  open: boolean
  loading: boolean
  detail: RunDetail | null
  onClose: () => void
}) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-40 flex items-stretch justify-end">
      <div
        className="absolute inset-0 bg-[var(--color-ink)]/30 backdrop-blur-[2px] fade-up"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="relative flex h-full w-[520px] flex-col border-l border-[var(--color-line)] bg-[var(--color-surface)] shadow-pop"
        role="dialog"
        aria-label="실행 이력 상세"
      >
        <header className="flex h-12 items-center justify-between border-b border-[var(--color-line)] px-4">
          <div className="flex items-center gap-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
              실행 ID
            </span>
            <code className="font-mono text-[11px] text-[var(--color-ink-soft)]">
              {detail ? short(detail.id) : '—'}
            </code>
          </div>
          <button
            onClick={onClose}
            className="grid h-7 w-7 place-items-center rounded-md text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
            aria-label="닫기"
            title="닫기"
          >
            <X className="h-3.5 w-3.5 stroke-[1.75]" />
          </button>
        </header>

        {loading || !detail ? (
          <div className="flex flex-1 items-center justify-center">
            <span className="text-[11px] text-[var(--color-ink-faint)]">불러오는 중…</span>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto scrollbar-thin">
            <DetailHeader detail={detail} />
            <DetailMetrics detail={detail} />
            <Timeline events={detail.events} />
          </div>
        )}
      </aside>
    </div>
  )
}

function DetailHeader({ detail }: { detail: RunDetail }) {
  return (
    <section className="border-b border-[var(--color-line)] px-5 py-4">
      <div className="flex items-center gap-2">
        <StatusGlyph status={detail.status} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-bold text-[var(--color-ink)]">
              {agentTitle(detail.status)}
            </h2>
            <AgentTag name={detail.agent} />
          </div>
          <div className="font-mono mt-0.5 text-[10.5px] text-[var(--color-ink-faint)]">
            {formatAbsolute(detail.started_at)}
          </div>
        </div>
      </div>
      <p className="break-keep mt-3 rounded-md bg-[var(--color-rail)] px-3 py-2 text-[12.5px] leading-[1.55] text-[var(--color-ink-soft)]">
        {detail.user_message}
      </p>
      {detail.error && (
        <div className="mt-2 flex items-start gap-2 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2">
          <AlertTriangle className="mt-0.5 h-3 w-3 flex-shrink-0 stroke-[1.75] text-[var(--color-stop)]" />
          <code className="font-mono break-all text-[11px] text-[var(--color-stop)]">
            {detail.error}
          </code>
        </div>
      )}
    </section>
  )
}

function DetailMetrics({ detail }: { detail: RunDetail }) {
  return (
    <dl className="grid grid-cols-2 gap-px bg-[var(--color-line)] sm:grid-cols-4">
      <Stat label="지연" value={detail.duration_ms ? formatMs(detail.duration_ms) : '—'} />
      <Stat label="입력" value={`${detail.input_tokens} tok`} />
      <Stat label="출력" value={`${detail.output_tokens} tok`} />
      <Stat label="툴 호출" value={String(detail.tool_calls)} />
    </dl>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[var(--color-surface)] px-4 py-3">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </dt>
      <dd className="font-mono mt-0.5 text-[14px] font-bold tabular-nums text-[var(--color-ink)]">
        {value}
      </dd>
    </div>
  )
}

function Timeline({ events }: { events: RunEvent[] }) {
  if (events.length === 0) {
    return (
      <p className="px-5 py-4 text-[11.5px] text-[var(--color-ink-faint)]">
        타임라인 데이터가 없습니다.
      </p>
    )
  }
  return (
    <section className="px-5 py-4">
      <header className="mb-3 flex items-center gap-1.5">
        <Sparkles className="h-3 w-3 stroke-[2] text-[var(--color-brand)]" />
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
          타임라인
        </span>
        <span className="font-mono text-[10.5px] text-[var(--color-ink-ghost)]">
          {events.length} 이벤트
        </span>
      </header>
      <ol className="relative ml-1 border-l border-[var(--color-line)] pl-4">
        {events.map((e, i) => (
          <TimelineItem key={i} event={e} />
        ))}
      </ol>
    </section>
  )
}

function TimelineItem({ event }: { event: RunEvent }) {
  const meta = describeEvent(event)
  return (
    <li className="relative -ml-[18px] flex items-start gap-2 pb-3 pl-4 last:pb-0">
      <span
        className="mt-1 h-2 w-2 flex-shrink-0 rounded-full"
        style={{ background: meta.dot }}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className={cn('text-[11.5px] font-bold', meta.titleCls)}>{meta.title}</span>
          {event.n && (
            <code className="font-mono text-[10.5px] text-[var(--color-brand-ink)]">
              {event.n}
            </code>
          )}
          <span className="font-mono ml-auto text-[10px] text-[var(--color-ink-ghost)]">
            +{formatT(event.t)}
          </span>
        </div>
        {meta.line && (
          <p className="font-mono break-all mt-0.5 text-[10.5px] leading-snug text-[var(--color-ink-faint)]">
            {meta.line}
          </p>
        )}
      </div>
    </li>
  )
}

function describeEvent(e: RunEvent): {
  title: string
  titleCls: string
  dot: string
  line: string | null
} {
  switch (e.k) {
    case 'agent_step':
      return {
        title: '에이전트 전환',
        titleCls: 'text-[var(--color-brand-ink)]',
        dot: 'var(--color-brand)',
        line: null,
      }
    case 'node':
      return {
        title: '노드 진입',
        titleCls: 'text-[var(--color-ink)]',
        dot: 'var(--color-brand-soft-2)',
        line: null,
      }
    case 'tool':
      return {
        title: `툴 호출 · ${e.name ?? ''}`,
        titleCls: 'text-[var(--color-ink)]',
        dot: 'var(--color-warn)',
        line: e.args ?? null,
      }
    case 'tool_done':
      return {
        title: `툴 결과 · ${e.name ?? ''}`,
        titleCls: 'text-[var(--color-ink-soft)]',
        dot: 'rgba(217, 158, 58, 0.4)',
        line: e.result ?? null,
      }
    case 'tokens':
      return {
        title: '모델 응답 완료',
        titleCls: 'text-[var(--color-ink-soft)]',
        dot: 'var(--color-go)',
        line: `입력 ${e.in ?? 0} · 출력 ${e.out ?? 0}`,
      }
    default:
      return {
        title: e.k,
        titleCls: 'text-[var(--color-ink-soft)]',
        dot: 'var(--color-ink-ghost)',
        line: null,
      }
  }
}

/* ─────────────────── helpers ─────────────────── */

function formatRelative(unix: number): string {
  const diff = Date.now() / 1000 - unix
  if (diff < 60) return '방금'
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}일 전`
  const d = new Date(unix * 1000)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function formatAbsolute(unix: number): string {
  const d = new Date(unix * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.floor((ms % 60_000) / 1000)}s`
}

function formatT(t: number): string {
  if (t < 1) return `${Math.round(t * 1000)}ms`
  return `${t.toFixed(2)}s`
}

function short(id: string): string {
  if (id.length <= 12) return id
  return `${id.slice(0, 8)}…${id.slice(-4)}`
}

function agentTitle(status: RunStatus): string {
  switch (status) {
    case 'running':
      return '진행 중'
    case 'error':
      return '오류'
    case 'aborted':
      return '중단됨'
    default:
      return '완료'
  }
}

