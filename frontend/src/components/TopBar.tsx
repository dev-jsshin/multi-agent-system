import { useState } from 'react'
import { Check, Copy, PanelRightClose, PanelRightOpen, Square } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { AgentInfo } from '@/types'
import type { OrchestrationItem } from '@/lib/catalog'
import { AgentPicker } from './AgentPicker'

interface TopBarProps {
  agent: string | null
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  threadId: string | null
  busy: boolean
  onSelectAgent: (name: string) => void
  onStop: () => void
  inspectorOpen: boolean
  onToggleInspector: () => void
}

export function TopBar({
  agent,
  agents,
  orchestrations,
  threadId,
  busy,
  onSelectAgent,
  onStop,
  inspectorOpen,
  onToggleInspector,
}: TopBarProps) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    if (!threadId) return
    try {
      await navigator.clipboard.writeText(threadId)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      /* clipboard refused — silent */
    }
  }

  return (
    <header className="flex h-14 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-canvas)] px-4">
      <div className="flex min-w-0 items-center gap-3">
        <AgentPicker
          agent={agent}
          agents={agents}
          orchestrations={orchestrations}
          onSelect={onSelectAgent}
          locked={!!threadId}
        />
        {busy && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-brand-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-brand-ink)]">
            <span className="ping-dot" aria-hidden="true" />
            생성 중
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {threadId && (
          <button
            onClick={copy}
            className={cn(
              'inline-flex items-center gap-2 rounded-md border border-[var(--color-line)]',
              'bg-[var(--color-surface)] px-2.5 py-1.5 text-[11.5px] text-[var(--color-ink-soft)]',
              'transition-colors duration-150',
              'hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
            )}
            title="스레드 ID 복사"
          >
            <span className="text-[10px] font-semibold tracking-[0.06em] text-[var(--color-ink-faint)]">
              스레드
            </span>
            <code className="font-mono">{short(threadId)}</code>
            {copied ? (
              <Check className="h-3 w-3 stroke-[2.25] text-[var(--color-go)]" />
            ) : (
              <Copy className="h-3 w-3 stroke-[1.75]" />
            )}
          </button>
        )}
        {busy && (
          <button
            onClick={onStop}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border bg-[var(--color-surface)]',
              'border-[var(--color-stop)]/30 px-2.5 py-1.5 text-[11.5px] font-semibold',
              'text-[var(--color-stop)] transition-colors duration-150',
              'hover:bg-[var(--color-stop)] hover:text-white',
            )}
          >
            <Square className="h-3 w-3 fill-current" />
            중지
          </button>
        )}
        <button
          onClick={onToggleInspector}
          className={cn(
            'inline-flex h-7 w-7 items-center justify-center rounded-md',
            'text-[var(--color-ink-faint)] transition-colors',
            'hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
            inspectorOpen && 'bg-[var(--color-mute)] text-[var(--color-ink)]',
          )}
          aria-label={inspectorOpen ? '트레이스 닫기' : '트레이스 열기'}
          title={inspectorOpen ? '트레이스 닫기' : '트레이스 열기'}
        >
          {inspectorOpen ? (
            <PanelRightClose className="h-3.5 w-3.5 stroke-[1.75]" />
          ) : (
            <PanelRightOpen className="h-3.5 w-3.5 stroke-[1.75]" />
          )}
        </button>
      </div>
    </header>
  )
}

function short(id: string): string {
  if (id.length <= 10) return id
  return `${id.slice(0, 8)}…`
}
