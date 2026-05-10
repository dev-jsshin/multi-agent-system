import { useEffect, useRef, useState } from 'react'
import { Bot, Check, ChevronDown, GitBranch, Lock, Workflow } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { OrchestrationItem } from '@/lib/catalog'
import type { AgentInfo } from '@/types'

interface AgentPickerProps {
  agent: string | null
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  onSelect: (name: string) => void
  /** When true, picker is read-only (e.g. viewing an existing thread). */
  locked?: boolean
}

export function AgentPicker({ agent, agents, orchestrations, onSelect, locked }: AgentPickerProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const currentOrchestration = orchestrations.find((o) => o.name === agent)
  const Icon = currentOrchestration
    ? currentOrchestration.kind === 'supervisor'
      ? GitBranch
      : Workflow
    : Bot

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => !locked && setOpen((v) => !v)}
        className={cn(
          'inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-semibold',
          'transition-colors duration-150',
          locked
            ? 'cursor-default text-[var(--color-ink)]'
            : 'cursor-pointer text-[var(--color-ink)] hover:bg-[var(--color-mute)]',
        )}
        disabled={locked}
      >
        <span
          className={cn(
            'grid h-5 w-5 place-items-center rounded',
            'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]',
          )}
        >
          <Icon className="h-3 w-3 stroke-[1.75]" />
        </span>
        <span className="truncate">{agent ?? '에이전트 선택'}</span>
        {locked ? (
          <Lock className="h-3 w-3 stroke-[1.75] text-[var(--color-ink-faint)]" />
        ) : (
          <ChevronDown
            className={cn(
              'h-3 w-3 stroke-[2] text-[var(--color-ink-faint)] transition-transform',
              open && 'rotate-180',
            )}
          />
        )}
      </button>

      {open && !locked && (
        <div
          role="menu"
          className={cn(
            'absolute left-0 top-full z-30 mt-1 w-[300px] overflow-hidden rounded-lg',
            'border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card-hover',
          )}
        >
          {orchestrations.length > 0 && (
            <PickerGroup label="워크플로우">
              {orchestrations.map((o) => (
                <PickerItem
                  key={`${o.kind}:${o.name}`}
                  active={o.name === agent}
                  icon={
                    o.kind === 'supervisor' ? (
                      <GitBranch className="h-3.5 w-3.5 stroke-[1.75]" />
                    ) : (
                      <Workflow className="h-3.5 w-3.5 stroke-[1.75]" />
                    )
                  }
                  title={o.name}
                  hint={o.description ?? ''}
                  onClick={() => {
                    onSelect(o.name)
                    setOpen(false)
                  }}
                />
              ))}
            </PickerGroup>
          )}
          {agents.length > 0 && (
            <PickerGroup label="에이전트">
              {agents.map((a) => (
                <PickerItem
                  key={a.name}
                  active={a.name === agent}
                  icon={<Bot className="h-3.5 w-3.5 stroke-[1.75]" />}
                  title={a.name}
                  hint={a.description ?? ''}
                  onClick={() => {
                    onSelect(a.name)
                    setOpen(false)
                  }}
                />
              ))}
            </PickerGroup>
          )}
        </div>
      )}
    </div>
  )
}

function PickerGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-[var(--color-line)] last:border-b-0 py-1">
      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </div>
      {children}
    </div>
  )
}

function PickerItem({
  active,
  icon,
  title,
  hint,
  onClick,
}: {
  active: boolean
  icon: React.ReactNode
  title: string
  hint: string
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'group flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors',
        active ? 'bg-[var(--color-brand-soft)]/40' : 'hover:bg-[var(--color-mute)]',
      )}
    >
      <span
        className={cn(
          'mt-0.5 grid h-6 w-6 flex-shrink-0 place-items-center rounded-md',
          active
            ? 'bg-[var(--color-brand)] text-white'
            : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)] group-hover:bg-[var(--color-brand-soft)] group-hover:text-[var(--color-brand)]',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-semibold text-[var(--color-ink)]">{title}</span>
        {hint && (
          <span className="break-keep mt-0.5 block text-[11px] leading-snug text-[var(--color-ink-faint)]">
            {hint}
          </span>
        )}
      </span>
      {active && (
        <Check className="mt-1 h-3.5 w-3.5 flex-shrink-0 stroke-[2.25] text-[var(--color-brand)]" />
      )}
    </button>
  )
}
