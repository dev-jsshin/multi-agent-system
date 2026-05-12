import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  GitBranch,
  MessagesSquare,
  Plus,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { fetchMCP } from '@/api/mcp'
import { cn } from '@/lib/cn'
import { useAgents } from '@/hooks/useAgents'
import { useThreads } from '@/hooks/useThreads'
import { buildOrchestrations, publicSingleAgents, type OrchestrationItem } from '@/lib/catalog'
import { useChatStore } from '@/state/chat-context'
import type { MCPServer, ThreadSummary } from '@/types'

export function HomeSection() {
  const { health } = useAgents()
  const { threads } = useThreads()
  const chat = useChatStore()
  const [mcp, setMcp] = useState<MCPServer[] | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    fetchMCP(ac.signal)
      .then((c) => setMcp(c.servers))
      .catch(() => {
        /* surfaced inside the도구 section instead */
      })
    return () => ac.abort()
  }, [])

  const visibleAgents = publicSingleAgents(health)
  const orchestrations = buildOrchestrations(health)
  const liveThreads = threads.filter((t) => chat.isStreaming(t.id))
  const recent = threads.slice(0, 6)

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="mx-auto w-full max-w-6xl px-8 py-8">
        <Hero
          totals={{
            workflows: orchestrations.length,
            agents: visibleAgents.length,
            servers: mcp?.length ?? 0,
            threads: threads.length,
          }}
        />

        <div className="mt-8 grid grid-cols-12 gap-4">
          <Card className="col-span-12 lg:col-span-8">
            <CardHeader
              title="진행 중인 대화"
              hint={liveThreads.length === 0 ? '없음' : `${liveThreads.length}개 진행 중`}
              right={
                <Link
                  to="/chat"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-brand-ink)] hover:underline"
                >
                  전체 대화 <ArrowRight className="h-3 w-3 stroke-[2]" />
                </Link>
              }
            />
            {liveThreads.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-md border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/50 px-4 py-3">
                <Sparkles className="h-3.5 w-3.5 stroke-[1.5] text-[var(--color-ink-ghost)]" />
                <p className="break-keep text-[12px] text-[var(--color-ink-faint)]">
                  지금 활성 스트림이 없습니다. 대화를 시작하면 여기에 실시간으로 표시됩니다.
                </p>
              </div>
            ) : (
              <ul className="space-y-1">
                {liveThreads.map((t) => (
                  <RecentRow key={t.id} info={t} live />
                ))}
              </ul>
            )}
          </Card>

          <Card className="col-span-12 lg:col-span-4">
            <CardHeader
              title="MCP 도구"
              hint={mcp ? `${countAvailable(mcp)} / ${mcp.length} 연결됨` : '확인 중'}
              right={
                <Link
                  to="/tools"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-brand-ink)] hover:underline"
                >
                  전체 보기 <ArrowRight className="h-3 w-3 stroke-[2]" />
                </Link>
              }
            />
            {!mcp ? (
              <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
            ) : mcp.length === 0 ? (
              <p className="break-keep text-[12px] text-[var(--color-ink-faint)]">
                연결된 MCP 서버가 없습니다.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {mcp.map((s) => (
                  <li
                    key={s.name}
                    className="flex items-center justify-between rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="inline-block h-2 w-2 flex-shrink-0 rounded-full"
                        style={{
                          background: s.available ? 'var(--color-go)' : 'var(--color-stop)',
                        }}
                      />
                      <span className="font-mono truncate text-[12px] font-semibold text-[var(--color-ink)]">
                        {s.name}
                      </span>
                    </div>
                    <span className="font-mono flex-shrink-0 text-[10.5px] text-[var(--color-ink-faint)]">
                      {s.tools.length} 도구
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="col-span-12 lg:col-span-7">
            <CardHeader
              title="에이전트"
              hint={`${visibleAgents.length}명`}
              right={
                <Link
                  to="/agents"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-brand-ink)] hover:underline"
                >
                  전체 보기 <ArrowRight className="h-3 w-3 stroke-[2]" />
                </Link>
              }
            />
            {visibleAgents.length === 0 ? (
              <EmptyLine icon={<Bot className="h-3.5 w-3.5 stroke-[1.5]" />} text="등록된 에이전트가 없습니다." />
            ) : (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {visibleAgents.slice(0, 4).map((a) => (
                  <li key={a.name}>
                    <Link
                      to="/chat"
                      state={{ targetAgent: a.name }}
                      className="group flex items-start gap-2.5 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] p-2.5 transition-all hover:-translate-y-0.5 hover:border-[var(--color-brand)]/40 hover:shadow-card-hover"
                    >
                      <Avatar name={a.name} role="agent" size="sm" kind={a.kind} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[12px] font-bold text-[var(--color-ink)]">
                            {a.name}
                          </span>
                          {a.kind === 'supervisor' && (
                            <span className="inline-flex items-center gap-0.5 rounded-sm border border-[var(--color-brand)]/30 bg-[var(--color-brand-soft)] px-1 py-0 text-[9px] font-bold uppercase tracking-wider text-[var(--color-brand-ink)]">
                              <Users className="h-2.5 w-2.5 stroke-[2]" />팀
                            </span>
                          )}
                        </div>
                        {a.description && (
                          <p className="break-keep mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-[var(--color-ink-faint)]">
                            {a.description}
                          </p>
                        )}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="col-span-12 lg:col-span-5">
            <CardHeader
              title="워크플로우"
              hint={`${orchestrations.length}개`}
              right={
                <Link
                  to="/workflows"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-brand-ink)] hover:underline"
                >
                  전체 보기 <ArrowRight className="h-3 w-3 stroke-[2]" />
                </Link>
              }
            />
            {orchestrations.length === 0 ? (
              <EmptyLine icon={<Workflow className="h-3.5 w-3.5 stroke-[1.5]" />} text="등록된 워크플로우가 없습니다." />
            ) : (
              <ul className="space-y-1.5">
                {orchestrations.slice(0, 4).map((o) => (
                  <OrchestrationPreview key={`${o.kind}:${o.name}`} info={o} />
                ))}
              </ul>
            )}
          </Card>

          <Card className="col-span-12">
            <CardHeader
              title="최근 대화"
              hint={`${threads.length}개`}
              right={
                <Link
                  to="/chat"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-brand-ink)] hover:underline"
                >
                  전체 보기 <ArrowRight className="h-3 w-3 stroke-[2]" />
                </Link>
              }
            />
            {recent.length === 0 ? (
              <EmptyLine
                icon={<MessagesSquare className="h-3.5 w-3.5 stroke-[1.5]" />}
                text="아직 대화가 없습니다. 새 대화를 시작해보세요."
              />
            ) : (
              <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {recent.map((t) => (
                  <RecentRow key={t.id} info={t} live={chat.isStreaming(t.id)} />
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}

function OrchestrationPreview({ info }: { info: OrchestrationItem }) {
  const Icon = info.kind === 'supervisor' ? GitBranch : Workflow
  const trail =
    info.kind === 'supervisor'
      ? `라우터 → [${info.nodes.map((n) => n.label).join(' | ')}]`
      : info.nodes.map((n) => n.label).join(' → ')
  return (
    <li>
      <Link
        to="/chat"
        state={{ targetAgent: info.name }}
        className="group flex items-center gap-2.5 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 transition-all hover:-translate-y-0.5 hover:border-[var(--color-brand)]/40 hover:shadow-card-hover"
      >
        <span className="grid h-6 w-6 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
          <Icon className="h-3 w-3 stroke-[1.75]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] font-bold text-[var(--color-ink)]">{info.name}</div>
          <div className="font-mono truncate text-[10px] text-[var(--color-ink-faint)]">{trail}</div>
        </div>
        <ArrowRight className="h-3 w-3 stroke-[2] text-[var(--color-ink-ghost)] opacity-0 transition-opacity group-hover:opacity-100" />
      </Link>
    </li>
  )
}

function Hero({
  totals,
}: {
  totals: { workflows: number; agents: number; servers: number; threads: number }
}) {
  return (
    <header className="relative overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 shadow-card">
      <div
        className="pointer-events-none absolute right-0 top-0 h-full w-1/2 opacity-60"
        style={{
          background:
            'radial-gradient(ellipse at 80% 20%, var(--color-brand-soft) 0%, transparent 60%)',
        }}
      />
      <div className="relative flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-brand)]/30 bg-[var(--color-brand-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-brand-ink)]">
            <Sparkles className="h-3 w-3 stroke-[2.25] text-[var(--color-brand)]" />
            준비됨
          </span>
          <h1 className="break-keep mt-3 text-[28px] font-bold leading-tight tracking-[-0.02em] text-[var(--color-ink)]">
            안녕하세요. 무엇을 만들어볼까요<span className="text-[var(--color-brand)]">?</span>
          </h1>
          <p className="break-keep mt-1.5 max-w-lg text-[13px] leading-relaxed text-[var(--color-ink-soft)]">
            대화를 시작하거나, 워크플로우를 골라 테스트하거나, 등록된 도구·에이전트를 둘러보세요.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              to="/chat"
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 py-2 text-[12.5px] font-semibold text-white shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.25]" />
              새 대화 시작
            </Link>
            <Link
              to="/workflows"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-[12.5px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]"
            >
              <Workflow className="h-3.5 w-3.5 stroke-[1.75]" />
              워크플로우 둘러보기
            </Link>
          </div>
        </div>
        <dl className="grid flex-shrink-0 grid-cols-4 gap-x-6 gap-y-1">
          <Stat label="워크플로우" value={totals.workflows} />
          <Stat label="에이전트" value={totals.agents} />
          <Stat label="MCP 서버" value={totals.servers} />
          <Stat label="대화" value={totals.threads} />
        </dl>
      </div>
    </header>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-right">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ink-faint)]">
        {label}
      </dt>
      <dd className="font-mono text-[20px] font-bold tabular-nums text-[var(--color-ink)]">
        {value}
      </dd>
    </div>
  )
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section
      className={cn(
        'rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 shadow-card',
        className,
      )}
    >
      {children}
    </section>
  )
}

function CardHeader({
  title,
  hint,
  right,
}: {
  title: string
  hint?: string
  right?: React.ReactNode
}) {
  return (
    <header className="mb-3 flex items-baseline justify-between gap-2">
      <div className="flex items-baseline gap-2">
        <h2 className="text-[13px] font-bold tracking-tight text-[var(--color-ink)]">{title}</h2>
        {hint && (
          <span className="font-mono text-[10.5px] text-[var(--color-ink-faint)]">{hint}</span>
        )}
      </div>
      {right}
    </header>
  )
}

function RecentRow({ info, live }: { info: ThreadSummary; live: boolean }) {
  return (
    <li>
      <Link
        to="/chat"
        state={{ openThreadId: info.id }}
        className="group flex items-start gap-2.5 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 transition-all hover:-translate-y-0.5 hover:border-[var(--color-brand)]/40 hover:shadow-card-hover"
      >
        <MessagesSquare className="mt-0.5 h-3 w-3 flex-shrink-0 stroke-[1.75] text-[var(--color-ink-faint)]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="break-keep block truncate text-[12px] font-semibold text-[var(--color-ink-soft)] group-hover:text-[var(--color-ink)]">
              {info.title || '(제목 없음)'}
            </span>
            {live && (
              <span
                title="응답 생성 중"
                className="inline-block h-1.5 w-1.5 flex-shrink-0 animate-pulse rounded-full bg-[var(--color-brand)]"
              />
            )}
          </div>
          <span className="font-mono mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--color-ink-faint)]">
            <span className="truncate">{info.agent}</span>
            <span className="text-[var(--color-ink-ghost)]">·</span>
            <span>{live ? '생성 중…' : relativeTime(info.updated_at)}</span>
          </span>
        </div>
      </Link>
    </li>
  )
}

function EmptyLine({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/50 px-4 py-3 text-[var(--color-ink-ghost)]">
      {icon}
      <p className="break-keep text-[12px] text-[var(--color-ink-faint)]">{text}</p>
    </div>
  )
}

function countAvailable(servers: MCPServer[]): number {
  return servers.filter((s) => s.available).length
}

function relativeTime(unix: number): string {
  const diff = Date.now() / 1000 - unix
  if (diff < 60) return '방금'
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}일 전`
  const d = new Date(unix * 1000)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
