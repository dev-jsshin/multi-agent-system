import { useMemo, useRef, useState } from 'react'
import { ArrowRightLeft, ChevronDown, Square } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { OrchestrationItem } from '@/lib/catalog'
import { runnableIcon } from '@/lib/runnable-icons'
import type { AgentInfo, ThreadSummary } from '@/types'
import { CatalogPopover } from './CatalogPopover'

interface ChatHeaderProps {
  agent: string | null
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  threads: ThreadSummary[]
  threadId: string | null
  busy: boolean
  isStreaming?: (id: string) => boolean
  onSelectAgent: (name: string) => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
  onStop: () => void
}

type Kind = 'agent' | 'supervisor' | 'orchestrator' | 'workflow'

/**
 * 챗 헤더 — Dify/ChatGPT 패턴.
 * 좌측 thread rail 이 활성 runnable 의 대화 이력을 담당하므로 헤더는
 * "현재 어떤 runnable 이냐 + 다른 걸로 점프" 만 책임진다.
 */
export function ChatHeader({
  agent,
  agents,
  orchestrations,
  threads,
  threadId,
  busy,
  isStreaming,
  onSelectAgent,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
  onStop,
}: ChatHeaderProps) {
  const kindByName = useMemo(() => {
    const m = new Map<string, Kind>()
    for (const a of agents) m.set(a.name, a.kind)
    for (const o of orchestrations) m.set(o.name, o.kind)
    return m
  }, [agents, orchestrations])

  const activeKind: Kind = agent ? (kindByName.get(agent) ?? 'agent') : 'agent'
  const Icon = agent ? runnableIcon(agent, activeKind) : null
  const kindLabel = labelForKind(activeKind)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  return (
    <header className="mx-auto mt-3 flex h-12 w-[min(540px,80%)] flex-shrink-0 items-center justify-between gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 shadow-card">
      <div className="flex min-w-0 items-center gap-2">
        {agent && Icon ? (
          <>
            <span className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]">
              <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
            </span>
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="break-keep truncate text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
                {agent}
              </span>
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--color-ink-faint)]">
                {kindLabel}
              </span>
            </div>
          </>
        ) : (
          <span className="break-keep text-[12.5px] font-semibold text-[var(--color-ink-faint)]">
            에이전트 또는 워크플로우를 선택하세요.
          </span>
        )}
      </div>

      <div className="flex flex-shrink-0 items-center gap-1.5">
        {busy && <BusyIndicator />}
        {busy && <StopButton onStop={onStop} />}
        <button
          ref={triggerRef}
          onClick={() => setOpen((v) => !v)}
          title="다른 runnable 로 이동"
          className={cn(
            'inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11.5px] font-semibold transition-colors',
            open
              ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
              : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
          )}
        >
          <ArrowRightLeft className="h-3 w-3 stroke-[1.75]" />
          전환
          <ChevronDown
            className={cn(
              'h-2.5 w-2.5 stroke-[2] transition-transform',
              open && 'rotate-180',
            )}
          />
        </button>
      </div>

      {open && (
        <CatalogPopover
          anchor={triggerRef.current}
          activeName={agent}
          agents={agents}
          orchestrations={orchestrations}
          threads={threads}
          threadId={threadId}
          isStreaming={isStreaming}
          onSelectAgent={onSelectAgent}
          onSelectThread={onSelectThread}
          onDeleteThread={onDeleteThread}
          onRenameThread={onRenameThread}
          onClose={() => setOpen(false)}
        />
      )}
    </header>
  )
}

function labelForKind(kind: Kind): string {
  switch (kind) {
    case 'workflow':
      return 'workflow'
    case 'supervisor':
      return 'supervisor'
    case 'orchestrator':
      return 'orchestrator'
    default:
      return 'agent'
  }
}

function BusyIndicator() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-brand-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-brand-ink)]">
      <span className="ping-dot" aria-hidden="true" />
      생성 중
    </span>
  )
}

function StopButton({ onStop }: { onStop: () => void }) {
  return (
    <button
      onClick={onStop}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border bg-[var(--color-surface)]',
        'border-[var(--color-stop)]/30 px-2 py-1 text-[11px] font-semibold',
        'text-[var(--color-stop)] transition-colors duration-150',
        'hover:bg-[var(--color-stop)] hover:text-white',
      )}
    >
      <Square className="h-3 w-3 fill-current" />
      중지
    </button>
  )
}
