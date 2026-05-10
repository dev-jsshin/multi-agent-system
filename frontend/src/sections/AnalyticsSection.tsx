import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Coins,
  RefreshCw,
  TrendingUp,
  Workflow as WorkflowIcon,
  Zap,
} from 'lucide-react'
import { fetchRuns } from '@/api/runs'
import { PageHeader, PageShell } from '@/components/section-controls'
import { cn } from '@/lib/cn'
import type { RunSummary } from '@/types'

/* ─────────────────────────────────────────────────────────────────
   Analytics — derived 100% from the local `runs` table.
   Buckets the last 30 days, surfaces agent / model usage, p50 / p95
   latency, top errors. Pure SVG charts, no charting library.
   ───────────────────────────────────────────────────────────────── */

export function AnalyticsSection() {
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setRefreshing(true)
    try {
      const list = await fetchRuns({ limit: 1000 })
      setRuns(list)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <PageShell>
      <PageHeader
        title="분석"
        subtitle="지난 30일 실행 이력에서 도출한 사용량·지연·에러 추이. 데이터는 모두 로컬 SQLite 의 runs 테이블에서 직접 계산됩니다."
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
            <RefreshCw className={cn('h-3 w-3 stroke-[1.75]', refreshing && 'spin-slow')} />
            새로고침
          </button>
        }
      />

      {error && (
        <div className="mt-4 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2 text-[12px] text-[var(--color-stop)]">
          분석 데이터를 불러오지 못했습니다: {error}
        </div>
      )}

      {!runs ? (
        <p className="mt-5 text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      ) : runs.length === 0 ? (
        <EmptyAnalytics />
      ) : (
        <AnalyticsBody runs={runs} />
      )}
    </PageShell>
  )
}

/* ─────────────────── empty ─────────────────── */

function EmptyAnalytics() {
  return (
    <div className="mt-5 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/40 py-16 text-center">
      <BarChart3 className="h-5 w-5 stroke-[1.5] text-[var(--color-ink-ghost)]" />
      <p className="text-[13px] font-semibold text-[var(--color-ink-soft)]">
        아직 분석할 실행 이력이 없습니다
      </p>
      <p className="break-keep max-w-xs text-[11.5px] leading-snug text-[var(--color-ink-faint)]">
        대화를 보내면 매 턴이 자동으로 기록되고, 그 데이터가 여기 차트로 집계됩니다.
      </p>
    </div>
  )
}

/* ─────────────────── body ─────────────────── */

function AnalyticsBody({ runs }: { runs: RunSummary[] }) {
  const stats = useMemo(() => computeStats(runs), [runs])

  return (
    <div className="mt-5 space-y-4">
      <KpiStrip stats={stats} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8" title="일별 사용량" hint="최근 30일">
          <DailyUsage buckets={stats.daily} />
        </Card>
        <Card className="lg:col-span-4" title="상태 분포" hint={`${runs.length} 회`}>
          <StatusDonut stats={stats.status} />
        </Card>

        <Card className="lg:col-span-7" title="에이전트별 사용량" hint="실행 횟수 기준">
          <AgentBars items={stats.byAgent} />
        </Card>
        <Card className="lg:col-span-5" title="지연 분포" hint="p50 / p95">
          <LatencyStats stats={stats.latency} />
        </Card>

        <Card className="lg:col-span-12" title="자주 발생한 오류" hint={`${stats.errors.length} 종`}>
          {stats.errors.length === 0 ? (
            <p className="text-[12px] text-[var(--color-ink-faint)]">
              최근 30일 동안 발생한 오류가 없습니다.
            </p>
          ) : (
            <ErrorTable items={stats.errors} />
          )}
        </Card>
      </div>
    </div>
  )
}

/* ─────────────────── stats compute ─────────────────── */

interface DailyBucket {
  day: string // YYYY-MM-DD
  runs: number
  tokens: number
}

interface AgentBucket {
  agent: string
  runs: number
  tokens: number
  avg_ms: number
}

interface ErrorBucket {
  message: string
  count: number
  last_seen: number
  agents: string[]
}

interface Stats {
  total_runs: number
  total_tokens: number
  total_tool_calls: number
  avg_ms: number
  daily: DailyBucket[]
  byAgent: AgentBucket[]
  latency: { p50: number; p95: number; max: number; samples: number }
  status: Record<string, number>
  errors: ErrorBucket[]
}

function computeStats(runs: RunSummary[]): Stats {
  const now = Date.now() / 1000
  const cutoff = now - 30 * 86400
  const recent = runs.filter((r) => r.started_at >= cutoff)

  const daily = bucketByDay(recent)
  const byAgent = bucketByAgent(recent)
  const latency = computeLatency(recent)
  const status: Record<string, number> = {}
  for (const r of recent) status[r.status] = (status[r.status] ?? 0) + 1
  const errors = bucketErrors(recent)

  const total_tokens = recent.reduce((s, r) => s + r.input_tokens + r.output_tokens, 0)
  const total_tool_calls = recent.reduce((s, r) => s + r.tool_calls, 0)
  const completed = recent.filter((r) => r.duration_ms !== null)
  const avg_ms =
    completed.length === 0
      ? 0
      : Math.round(
          completed.reduce((s, r) => s + (r.duration_ms ?? 0), 0) / completed.length,
        )

  return {
    total_runs: recent.length,
    total_tokens,
    total_tool_calls,
    avg_ms,
    daily,
    byAgent,
    latency,
    status,
    errors,
  }
}

function bucketByDay(runs: RunSummary[]): DailyBucket[] {
  const days: DailyBucket[] = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const map = new Map<string, DailyBucket>()
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const key = ymd(d)
    const bucket: DailyBucket = { day: key, runs: 0, tokens: 0 }
    days.push(bucket)
    map.set(key, bucket)
  }
  for (const r of runs) {
    const d = new Date(r.started_at * 1000)
    d.setHours(0, 0, 0, 0)
    const key = ymd(d)
    const b = map.get(key)
    if (!b) continue
    b.runs++
    b.tokens += r.input_tokens + r.output_tokens
  }
  return days
}

function bucketByAgent(runs: RunSummary[]): AgentBucket[] {
  const acc = new Map<string, { runs: number; tokens: number; total_ms: number; n_ms: number }>()
  for (const r of runs) {
    const cur = acc.get(r.agent) ?? { runs: 0, tokens: 0, total_ms: 0, n_ms: 0 }
    cur.runs++
    cur.tokens += r.input_tokens + r.output_tokens
    if (r.duration_ms !== null) {
      cur.total_ms += r.duration_ms
      cur.n_ms++
    }
    acc.set(r.agent, cur)
  }
  const out: AgentBucket[] = []
  for (const [agent, v] of acc.entries()) {
    out.push({
      agent,
      runs: v.runs,
      tokens: v.tokens,
      avg_ms: v.n_ms === 0 ? 0 : Math.round(v.total_ms / v.n_ms),
    })
  }
  out.sort((a, b) => b.runs - a.runs)
  return out
}

function computeLatency(runs: RunSummary[]) {
  const samples = runs
    .map((r) => r.duration_ms)
    .filter((x): x is number => x !== null)
    .sort((a, b) => a - b)
  if (samples.length === 0) return { p50: 0, p95: 0, max: 0, samples: 0 }
  const p = (q: number) => samples[Math.min(samples.length - 1, Math.floor(samples.length * q))]!
  return { p50: p(0.5), p95: p(0.95), max: samples[samples.length - 1]!, samples: samples.length }
}

function bucketErrors(runs: RunSummary[]): ErrorBucket[] {
  const acc = new Map<string, ErrorBucket>()
  for (const r of runs) {
    if (!r.error) continue
    // Normalize: trim long stack traces / payloads to first colon-bounded line
    const msg = r.error.split('\n')[0]!.slice(0, 200)
    const cur = acc.get(msg) ?? { message: msg, count: 0, last_seen: 0, agents: [] }
    cur.count++
    cur.last_seen = Math.max(cur.last_seen, r.started_at)
    if (!cur.agents.includes(r.agent)) cur.agents.push(r.agent)
    acc.set(msg, cur)
  }
  return Array.from(acc.values()).sort((a, b) => b.count - a.count)
}

function ymd(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${da}`
}

/* ─────────────────── KPI strip ─────────────────── */

function KpiStrip({ stats }: { stats: Stats }) {
  return (
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-[var(--color-line)] sm:grid-cols-4">
      <Kpi
        icon={<Zap className="h-3.5 w-3.5 stroke-[1.75]" />}
        label="실행"
        value={stats.total_runs}
        suffix="건"
      />
      <Kpi
        icon={<Coins className="h-3.5 w-3.5 stroke-[1.75]" />}
        label="토큰"
        value={formatNum(stats.total_tokens)}
      />
      <Kpi
        icon={<Clock className="h-3.5 w-3.5 stroke-[1.75]" />}
        label="평균 지연"
        value={formatMs(stats.avg_ms)}
      />
      <Kpi
        icon={<TrendingUp className="h-3.5 w-3.5 stroke-[1.75]" />}
        label="툴 호출"
        value={stats.total_tool_calls}
        suffix="회"
      />
    </section>
  )
}

function Kpi({
  icon,
  label,
  value,
  suffix,
}: {
  icon: React.ReactNode
  label: string
  value: number | string
  suffix?: string
}) {
  return (
    <div className="bg-[var(--color-surface)] px-4 py-4">
      <div className="flex items-center gap-1.5 text-[var(--color-ink-faint)]">
        <span className="text-[var(--color-brand-ink)]">{icon}</span>
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em]">
          {label}
        </span>
      </div>
      <div className="font-mono mt-1 flex items-baseline gap-1 text-[22px] font-bold tabular-nums text-[var(--color-ink)]">
        {value}
        {suffix && (
          <span className="text-[12px] font-semibold text-[var(--color-ink-faint)]">
            {suffix}
          </span>
        )}
      </div>
    </div>
  )
}

/* ─────────────────── card ─────────────────── */

function Card({
  title,
  hint,
  className,
  children,
}: {
  title: string
  hint?: string
  className?: string
  children: React.ReactNode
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

/* ─────────────────── daily usage chart ─────────────────── */

function DailyUsage({ buckets }: { buckets: DailyBucket[] }) {
  const W = 720
  const H = 160
  const padL = 32
  const padR = 8
  const padT = 12
  const padB = 24
  const innerW = W - padL - padR
  const innerH = H - padT - padB
  const maxRuns = Math.max(1, ...buckets.map((b) => b.runs))
  const maxTokens = Math.max(1, ...buckets.map((b) => b.tokens))
  const barW = innerW / buckets.length

  return (
    <div className="overflow-x-auto scrollbar-thin">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[160px] w-full min-w-[640px]">
        {/* y grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((q) => (
          <line
            key={q}
            x1={padL}
            x2={W - padR}
            y1={padT + innerH * (1 - q)}
            y2={padT + innerH * (1 - q)}
            stroke="var(--color-line)"
            strokeDasharray={q === 0 ? undefined : '2 3'}
          />
        ))}

        {/* bars: runs */}
        {buckets.map((b, i) => {
          const h = (b.runs / maxRuns) * innerH
          const x = padL + i * barW + barW * 0.18
          const y = padT + innerH - h
          const w = barW * 0.64
          return (
            <g key={b.day}>
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={2}
                fill="var(--color-brand-soft-2)"
              />
            </g>
          )
        })}

        {/* tokens line (overlaid, normalized to maxTokens) */}
        <polyline
          points={buckets
            .map((b, i) => {
              const x = padL + i * barW + barW / 2
              const y = padT + innerH - (b.tokens / maxTokens) * innerH
              return `${x.toFixed(1)},${y.toFixed(1)}`
            })
            .join(' ')}
          fill="none"
          stroke="var(--color-brand)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {buckets.map((b, i) => {
          const x = padL + i * barW + barW / 2
          const y = padT + innerH - (b.tokens / maxTokens) * innerH
          if (b.tokens === 0) return null
          return <circle key={b.day + '-d'} cx={x} cy={y} r={1.6} fill="var(--color-brand)" />
        })}

        {/* x labels (every 5th) */}
        {buckets.map((b, i) => {
          if (i % 5 !== 0 && i !== buckets.length - 1) return null
          const x = padL + i * barW + barW / 2
          return (
            <text
              key={b.day + '-l'}
              x={x}
              y={H - 8}
              textAnchor="middle"
              className="fill-[var(--color-ink-ghost)]"
              style={{ fontSize: 9, fontFamily: 'var(--font-mono)' }}
            >
              {b.day.slice(5)}
            </text>
          )
        })}

        {/* y axis labels */}
        <text
          x={padL - 4}
          y={padT + 4}
          textAnchor="end"
          className="fill-[var(--color-ink-faint)]"
          style={{ fontSize: 9, fontFamily: 'var(--font-mono)' }}
        >
          {maxRuns}
        </text>
        <text
          x={padL - 4}
          y={padT + innerH + 4}
          textAnchor="end"
          className="fill-[var(--color-ink-faint)]"
          style={{ fontSize: 9, fontFamily: 'var(--font-mono)' }}
        >
          0
        </text>
      </svg>
      <div className="mt-2 flex items-center gap-4 text-[10.5px] text-[var(--color-ink-faint)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-3 rounded-sm bg-[var(--color-brand-soft-2)]" />
          실행 수 (좌)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-[2px] w-3 rounded bg-[var(--color-brand)]" />
          토큰 사용 (정규화)
        </span>
      </div>
    </div>
  )
}

/* ─────────────────── status donut ─────────────────── */

function StatusDonut({ stats }: { stats: Record<string, number> }) {
  const entries = Object.entries(stats)
  const total = entries.reduce((s, [, v]) => s + v, 0) || 1
  const palette: Record<string, string> = {
    complete: 'var(--color-go)',
    running: 'var(--color-brand)',
    error: 'var(--color-stop)',
    aborted: 'var(--color-ink-ghost)',
  }
  const labels: Record<string, string> = {
    complete: '완료',
    running: '진행',
    error: '오류',
    aborted: '중단',
  }
  let acc = 0
  const segments = entries.map(([k, v]) => {
    const start = acc / total
    acc += v
    const end = acc / total
    return { key: k, start, end, value: v }
  })

  const R = 60
  const W = 160
  return (
    <div className="flex items-center gap-4">
      <svg viewBox={`0 0 ${W} ${W}`} className="h-[140px] w-[140px] flex-shrink-0">
        <g transform={`translate(${W / 2} ${W / 2})`}>
          {segments.map((s) => (
            <DonutArc
              key={s.key}
              r={R}
              start={s.start}
              end={s.end}
              color={palette[s.key] ?? 'var(--color-ink-ghost)'}
            />
          ))}
          <circle r={R - 18} fill="var(--color-surface)" />
          <text
            textAnchor="middle"
            dy="-2"
            className="fill-[var(--color-ink)]"
            style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--font-mono)' }}
          >
            {total}
          </text>
          <text
            textAnchor="middle"
            dy="14"
            className="fill-[var(--color-ink-faint)]"
            style={{ fontSize: 9, letterSpacing: '0.08em', textTransform: 'uppercase' }}
          >
            전체
          </text>
        </g>
      </svg>
      <ul className="space-y-1.5 text-[11.5px]">
        {segments.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: palette[s.key] }}
            />
            <span className="text-[var(--color-ink-soft)]">{labels[s.key] ?? s.key}</span>
            <span className="font-mono ml-auto tabular-nums text-[var(--color-ink)]">
              {s.value}
            </span>
            <span className="font-mono text-[var(--color-ink-ghost)]">
              {((s.value / total) * 100).toFixed(0)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function DonutArc({
  r,
  start,
  end,
  color,
}: {
  r: number
  start: number
  end: number
  color: string
}) {
  const TAU = Math.PI * 2
  const a0 = start * TAU - Math.PI / 2
  const a1 = end * TAU - Math.PI / 2
  if (end - start <= 0) return null
  if (end - start >= 0.999) {
    return <circle r={r} fill="none" stroke={color} strokeWidth={18} />
  }
  const largeArc = end - start > 0.5 ? 1 : 0
  const x0 = Math.cos(a0) * r
  const y0 = Math.sin(a0) * r
  const x1 = Math.cos(a1) * r
  const y1 = Math.sin(a1) * r
  return (
    <path
      d={`M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`}
      fill="none"
      stroke={color}
      strokeWidth={18}
      strokeLinecap="butt"
    />
  )
}

/* ─────────────────── agent bars ─────────────────── */

function AgentBars({ items }: { items: AgentBucket[] }) {
  const max = Math.max(1, ...items.map((b) => b.runs))
  return (
    <ul className="space-y-2">
      {items.slice(0, 8).map((b) => (
        <li key={b.agent} className="text-[12px]">
          <div className="mb-1 flex items-baseline justify-between">
            <span className="flex items-center gap-1.5">
              <WorkflowIcon className="h-3 w-3 stroke-[1.75] text-[var(--color-brand)]" />
              <span className="font-semibold text-[var(--color-ink)]">{b.agent}</span>
            </span>
            <span className="font-mono flex items-center gap-3 tabular-nums text-[10.5px] text-[var(--color-ink-faint)]">
              <span>
                <span className="text-[var(--color-ink)]">{b.runs}</span> 회
              </span>
              <span>{formatNum(b.tokens)} tok</span>
              <span>{formatMs(b.avg_ms)}</span>
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-mute)]">
            <div
              className="h-full rounded-full bg-[var(--color-brand)]"
              style={{ width: `${(b.runs / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

/* ─────────────────── latency ─────────────────── */

function LatencyStats({ stats }: { stats: Stats['latency'] }) {
  if (stats.samples === 0) {
    return (
      <p className="text-[12px] text-[var(--color-ink-faint)]">
        지연 데이터를 계산할 실행이 아직 부족합니다.
      </p>
    )
  }
  const max = Math.max(stats.p95, stats.max)
  return (
    <div className="space-y-3">
      <LatencyBar label="p50" value={stats.p50} max={max} tone="brand" />
      <LatencyBar label="p95" value={stats.p95} max={max} tone="warn" />
      <LatencyBar label="max" value={stats.max} max={max} tone="strong" />
      <p className="font-mono text-[10.5px] text-[var(--color-ink-ghost)]">
        샘플 {stats.samples}개 (완료된 실행만)
      </p>
    </div>
  )
}

function LatencyBar({
  label,
  value,
  max,
  tone,
}: {
  label: string
  value: number
  max: number
  tone: 'brand' | 'warn' | 'strong'
}) {
  const colors = {
    brand: 'var(--color-brand)',
    warn: 'var(--color-warn)',
    strong: 'var(--color-brand-deep)',
  }
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
          {label}
        </span>
        <span className="font-mono text-[12px] font-bold tabular-nums text-[var(--color-ink)]">
          {formatMs(value)}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-mute)]">
        <div
          className="h-full rounded-full"
          style={{ width: `${(value / max) * 100}%`, background: colors[tone] }}
        />
      </div>
    </div>
  )
}

/* ─────────────────── error table ─────────────────── */

function ErrorTable({ items }: { items: ErrorBucket[] }) {
  return (
    <ul className="divide-y divide-[var(--color-line)]">
      {items.slice(0, 10).map((it) => (
        <li key={it.message} className="py-2 first:pt-0 last:pb-0">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3 w-3 flex-shrink-0 stroke-[1.75] text-[var(--color-stop)]" />
            <div className="min-w-0 flex-1">
              <code className="font-mono break-all text-[11.5px] text-[var(--color-ink)]">
                {it.message}
              </code>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-[var(--color-ink-faint)]">
                <span>
                  <span className="font-mono tabular-nums text-[var(--color-stop)]">
                    {it.count}
                  </span>{' '}
                  회 발생
                </span>
                <span>마지막 {formatRelative(it.last_seen)}</span>
                <span className="flex flex-wrap items-center gap-1">
                  {it.agents.map((a) => (
                    <span
                      key={a}
                      className="font-mono inline-flex rounded bg-[var(--color-mute)] px-1 py-0 text-[10px] text-[var(--color-ink-soft)]"
                    >
                      {a}
                    </span>
                  ))}
                </span>
              </div>
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

/* ─────────────────── helpers ─────────────────── */

function formatNum(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}

function formatMs(ms: number): string {
  if (ms === 0) return '—'
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.floor((ms % 60_000) / 1000)}s`
}

function formatRelative(unix: number): string {
  const diff = Date.now() / 1000 - unix
  if (diff < 60) return '방금'
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}일 전`
  const d = new Date(unix * 1000)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
