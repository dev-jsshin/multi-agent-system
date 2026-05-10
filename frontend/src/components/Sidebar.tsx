import {
  Bot,
  ChevronRight,
  MessagesSquare,
  Plus,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import type {
  AgentInfo,
  ConnectionState,
  HealthResponse,
  WorkflowInfo,
} from '@/types'
import { Avatar } from './Avatar'
import { Brand } from './Brand'

interface SidebarProps {
  agents: AgentInfo[]
  workflows: WorkflowInfo[]
  selectedAgent: string | null
  onSelectAgent: (a: string) => void
  onNewConversation: () => void
  health: HealthResponse | null
  connection: ConnectionState
  threadId: string | null
}

export function Sidebar({
  agents,
  workflows,
  selectedAgent,
  onSelectAgent,
  onNewConversation,
  health,
  connection,
  threadId,
}: SidebarProps) {
  const ctaDisabled = !selectedAgent || connection === 'offline'

  return (
    <aside
      className="flex h-full w-[268px] flex-col border-r border-[var(--color-line)] bg-[var(--color-rail)]"
      aria-label="사이드바"
    >
      <div className="px-4 pt-4 pb-3">
        <Brand />
      </div>

      <div className="px-3 pb-3">
        <button
          onClick={onNewConversation}
          disabled={ctaDisabled}
          className={cn(
            'group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-all duration-150',
            ctaDisabled
              ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
              : 'bg-[var(--color-brand)] text-white shadow-brand-glow hover:bg-[var(--color-brand-hover)]',
          )}
        >
          <span
            className={cn(
              'grid h-6 w-6 flex-shrink-0 place-items-center rounded-md',
              ctaDisabled ? 'bg-[var(--color-mute-2)]' : 'bg-white/15',
            )}
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.25]" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] font-bold leading-tight">
              새 대화
            </span>
            <span
              className={cn(
                'mt-0.5 block truncate text-[11px] leading-tight',
                ctaDisabled ? 'text-[var(--color-ink-ghost)]' : 'text-white/75',
              )}
            >
              {selectedAgent ? `${selectedAgent} 와 시작` : '에이전트 미선택'}
            </span>
          </span>
          <kbd
            className={cn(
              'rounded px-1.5 py-0.5 text-[10px] font-medium tracking-wider',
              ctaDisabled
                ? 'bg-[var(--color-mute-2)] text-[var(--color-ink-ghost)]'
                : 'bg-white/15 text-white/85',
            )}
          >
            ⌘N
          </kbd>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin">
        {/* USER-OWNED — the user's own activity */}
        <Group title="내 작업" hint="개인">
          <Section
            label="최근 대화"
            right={
              <span className="font-mono text-[10px] text-[var(--color-ink-ghost)]">
                0
              </span>
            }
          >
            <RecentEmpty />
          </Section>
        </Group>

        {/* ADMIN-OWNED — pre-built catalog the user picks from */}
        <Group title="카탈로그" hint="관리자 정의">
          <Section
            label="워크플로우"
            right={
              <span className="font-mono text-[10px] text-[var(--color-ink-ghost)]">
                {workflows.length}
              </span>
            }
          >
            {workflows.length === 0 ? (
              <WorkflowEmpty />
            ) : (
              <ul>
                {workflows.map((w) => (
                  <WorkflowRow
                    key={w.name}
                    info={w}
                    active={selectedAgent === w.name}
                    onClick={() => onSelectAgent(w.name)}
                  />
                ))}
              </ul>
            )}
          </Section>

          <Section
            label="에이전트"
            right={
              <span className="font-mono text-[10px] text-[var(--color-ink-ghost)]">
                {agents.length}
              </span>
            }
          >
            {agents.length === 0 ? (
              <AgentsEmpty connection={connection} />
            ) : (
              <ul>
                {agents.map((a) => (
                  <AgentRow
                    key={a.name}
                    info={a}
                    active={selectedAgent === a.name}
                    onClick={() => onSelectAgent(a.name)}
                  />
                ))}
              </ul>
            )}
          </Section>
        </Group>
      </div>

      <div className="border-t border-[var(--color-line)] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <ConnectionPill state={connection} />
          <span className="font-mono text-[10px] text-[var(--color-ink-faint)]">
            {health ? `${health.models.length} 모델` : '—'}
          </span>
        </div>
        {threadId && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--color-ink-faint)]">
              thread
            </span>
            <code className="font-mono truncate text-[10.5px] text-[var(--color-ink-soft)]">
              {short(threadId)}
            </code>
          </div>
        )}
      </div>
    </aside>
  )
}

function Group({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="pt-3">
      <header className="mb-0.5 flex items-baseline gap-2 px-5">
        <span className="text-[11px] font-bold tracking-tight text-[var(--color-ink)]">
          {title}
        </span>
        {hint && (
          <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--color-ink-ghost)]">
            {hint}
          </span>
        )}
      </header>
      {children}
    </section>
  )
}

function Section({
  label,
  right,
  children,
}: {
  label: string
  right?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="px-3 pt-2 pb-1">
      <div className="mb-1 flex items-center justify-between px-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
          {label}
        </span>
        {right}
      </div>
      {children}
    </div>
  )
}

function RecentEmpty() {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/50 px-3 py-2.5">
      <MessagesSquare className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 stroke-[1.5] text-[var(--color-ink-ghost)]" />
      <p className="break-keep text-[11.5px] leading-snug text-[var(--color-ink-faint)]">
        대화 내역은 다음 단계에서 영속 저장이 추가되면 여기에 표시됩니다.
      </p>
    </div>
  )
}

function WorkflowEmpty() {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/50 px-3 py-2.5">
      <Workflow className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 stroke-[1.5] text-[var(--color-ink-ghost)]" />
      <p className="break-keep text-[11.5px] leading-snug text-[var(--color-ink-faint)]">
        backend/workflows/*.yaml 에 워크플로우를 추가하면 여기에 표시됩니다.
      </p>
    </div>
  )
}

function WorkflowRow({
  info,
  active,
  onClick,
}: {
  info: WorkflowInfo
  active: boolean
  onClick: () => void
}) {
  return (
    <li>
      <button
        onClick={onClick}
        className={cn(
          'group relative flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left',
          'transition-colors duration-100',
          active ? 'bg-[var(--color-mute-2)]' : 'hover:bg-[var(--color-mute)]',
        )}
      >
        {active && (
          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-sm bg-[var(--color-brand)]" />
        )}
        <div
          className={cn(
            'mt-0.5 grid h-6 w-6 flex-shrink-0 place-items-center rounded-md',
            active
              ? 'bg-[var(--color-brand)] text-white'
              : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)] group-hover:bg-[var(--color-brand-soft)] group-hover:text-[var(--color-brand)]',
          )}
        >
          <Workflow className="h-3 w-3 stroke-[1.75]" />
        </div>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block truncate text-[12.5px] font-semibold',
              active
                ? 'text-[var(--color-ink)]'
                : 'text-[var(--color-ink-soft)] group-hover:text-[var(--color-ink)]',
            )}
          >
            {info.name}
          </span>
          {info.description && (
            <span className="break-keep mt-0.5 block truncate text-[10.5px] leading-tight text-[var(--color-ink-faint)]">
              {info.description}
            </span>
          )}
        </span>
        {active ? (
          <span className="font-mono mt-0.5 text-[9.5px] uppercase tracking-wider text-[var(--color-brand)]">
            현재
          </span>
        ) : (
          <ChevronRight className="mt-1 h-3 w-3 stroke-[1.75] text-[var(--color-ink-ghost)] opacity-0 group-hover:opacity-100" />
        )}
      </button>
    </li>
  )
}

function AgentRow({
  info,
  active,
  onClick,
}: {
  info: AgentInfo
  active: boolean
  onClick: () => void
}) {
  const isTeam = info.kind === 'supervisor'
  return (
    <li>
      <button
        onClick={onClick}
        className={cn(
          'group relative flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left',
          'transition-colors duration-100',
          active ? 'bg-[var(--color-mute-2)]' : 'hover:bg-[var(--color-mute)]',
        )}
      >
        {active && (
          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-sm bg-[var(--color-brand)]" />
        )}
        <Avatar name={info.name} role="agent" size="xs" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span
              className={cn(
                'truncate text-[12.5px] font-semibold',
                active
                  ? 'text-[var(--color-ink)]'
                  : 'text-[var(--color-ink-soft)] group-hover:text-[var(--color-ink)]',
              )}
            >
              {info.name}
            </span>
            {isTeam && (
              <span
                title={`팀: ${info.delegates_to.join(', ')}`}
                className="inline-flex items-center gap-0.5 rounded-sm border border-[var(--color-brand)]/30 bg-[var(--color-brand-soft)] px-1 py-0 text-[9px] font-bold uppercase tracking-wider text-[var(--color-brand-ink)]"
              >
                <Users className="h-2.5 w-2.5 stroke-[2]" />
                팀
              </span>
            )}
          </span>
          {info.description && (
            <span className="break-keep mt-0.5 block truncate text-[10.5px] leading-tight text-[var(--color-ink-faint)]">
              {info.description}
            </span>
          )}
        </span>
        {active ? (
          <span className="font-mono mt-0.5 text-[9.5px] uppercase tracking-wider text-[var(--color-brand)]">
            현재
          </span>
        ) : (
          <ChevronRight className="mt-1 h-3 w-3 stroke-[1.75] text-[var(--color-ink-ghost)] opacity-0 group-hover:opacity-100" />
        )}
      </button>
    </li>
  )
}

function AgentsEmpty({ connection }: { connection: ConnectionState }) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-md border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/50 px-3 py-4 text-center">
      {connection === 'offline' ? (
        <Sparkles className="h-4 w-4 stroke-[1.5] text-[var(--color-ink-ghost)]" />
      ) : (
        <Bot className="h-4 w-4 stroke-[1.5] text-[var(--color-ink-ghost)]" />
      )}
      <p className="break-keep text-[11.5px] text-[var(--color-ink-faint)]">
        {connection === 'offline'
          ? '백엔드 오프라인'
          : '등록된 에이전트가 없습니다'}
      </p>
    </div>
  )
}

function ConnectionPill({ state }: { state: ConnectionState }) {
  const cfg = {
    online: { color: 'var(--color-go)', label: '온라인' },
    connecting: { color: 'var(--color-warn)', label: '연결 중' },
    offline: { color: 'var(--color-stop)', label: '오프라인' },
  }[state]
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold"
      style={{ color: cfg.color }}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ background: cfg.color }}
      />
      {cfg.label}
    </span>
  )
}

function short(id: string): string {
  if (id.length <= 12) return id
  return `${id.slice(0, 8)}…${id.slice(-4)}`
}
