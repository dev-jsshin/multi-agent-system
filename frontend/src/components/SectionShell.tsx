import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/**
 * Standard layout used by every section: a 268px sidebar + main area.
 * Sections that need an extra right panel (e.g. chat's optional trace
 * inspector) just render it after `<SectionShell>`.
 */
export function SectionShell({
  sidebar,
  main,
  className,
}: {
  sidebar: ReactNode
  main: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex h-full w-full', className)}>
      <aside className="flex h-full w-[268px] flex-col border-r border-[var(--color-line)] bg-[var(--color-rail)]">
        {sidebar}
      </aside>
      <main className="flex h-full flex-1 flex-col overflow-hidden">{main}</main>
    </div>
  )
}

export function SectionHeader({
  title,
  hint,
  right,
}: {
  title: string
  hint?: string
  right?: ReactNode
}) {
  return (
    <header className="flex items-baseline justify-between gap-2 border-b border-[var(--color-line)] px-4 py-3">
      <div className="flex items-baseline gap-2">
        <h1 className="text-[14px] font-bold tracking-tight text-[var(--color-ink)]">
          {title}
        </h1>
        {hint && (
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--color-ink-faint)]">
            {hint}
          </span>
        )}
      </div>
      {right}
    </header>
  )
}
