import { Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/* ─────────────────────────────────────────────────────────────────
   Shared section primitives — page header, search, filter tabs,
   and the directory list pattern that replaces the previous card
   grids. One typography scale, one spacing rhythm, used uniformly
   across /agents, /workflows, /tools.
   ───────────────────────────────────────────────────────────────── */

export const TYPE = {
  pageTitle: 'text-[22px] font-bold tracking-[-0.012em] text-[var(--color-ink)]',
  pageSubtitle: 'text-[13px] leading-relaxed text-[var(--color-ink-soft)]',
  rowTitle: 'text-[13px] font-bold tracking-tight text-[var(--color-ink)]',
  rowDesc: 'text-[12.5px] leading-[1.55] text-[var(--color-ink-soft)]',
  meta: 'text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]',
  metaValue: 'font-mono text-[11.5px] text-[var(--color-ink-faint)]',
  caption: 'text-[11.5px] text-[var(--color-ink-faint)]',
}

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="mx-auto w-full max-w-6xl px-8 py-8">{children}</div>
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string
  subtitle?: string
  right?: ReactNode
}) {
  return (
    <header className="flex items-end justify-between gap-4 border-b border-[var(--color-line)] pb-5">
      <div className="min-w-0">
        <h1 className={cn('break-keep', TYPE.pageTitle)}>{title}</h1>
        {subtitle && (
          <p className={cn('break-keep mt-1.5 max-w-2xl', TYPE.pageSubtitle)}>{subtitle}</p>
        )}
      </div>
      {right && <div className="flex-shrink-0">{right}</div>}
    </header>
  )
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-wrap items-center gap-2.5">{children}</div>
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  width = 'w-[260px]',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  width?: string
}) {
  return (
    <div className={cn('relative', width)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 stroke-[1.75] text-[var(--color-ink-faint)]" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          'h-8 w-full rounded-md border border-[var(--color-line)] bg-[var(--color-surface)]',
          'pl-8 pr-3 text-[12.5px] text-[var(--color-ink)]',
          'placeholder:text-[var(--color-ink-ghost)]',
          'transition-colors',
          'focus:outline-none focus:border-[var(--color-brand)]/45 focus:ring-2 focus:ring-[var(--color-brand-soft)]',
        )}
      />
    </div>
  )
}

export function FilterTabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; count: number }[]
}) {
  return (
    <div
      role="tablist"
      className="inline-flex h-8 items-center rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] p-0.5"
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-[12px] font-semibold transition-colors',
              active
                ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-card'
                : 'text-[var(--color-ink-faint)] hover:text-[var(--color-ink-soft)]',
            )}
          >
            {o.label}
            <span
              className={cn(
                'font-mono rounded px-1 text-[10px] tabular-nums',
                active
                  ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]'
                  : 'text-[var(--color-ink-ghost)]',
              )}
            >
              {o.count}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Wraps a list of `<DirectoryRow>` (or any `<li>` children) in a
 * single bordered surface with hairline row separators. Replaces the
 * previous card-grid pattern.
 */
export function Directory({ children }: { children: ReactNode }) {
  return (
    <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
      {children}
    </ul>
  )
}

export function DirectoryRow({
  onClick,
  children,
  active,
}: {
  onClick?: () => void
  children: ReactNode
  active?: boolean
}) {
  return (
    <li className="border-t border-[var(--color-line)] first:border-t-0">
      <div
        onClick={onClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        className={cn(
          'flex items-center gap-4 px-5 py-4 transition-colors',
          active && 'bg-[var(--color-mute)]',
          onClick && 'cursor-pointer hover:bg-[var(--color-mute)]',
        )}
      >
        {children}
      </div>
    </li>
  )
}

export function EmptyHero({
  icon,
  title,
  hint,
}: {
  icon: ReactNode
  title: string
  hint?: ReactNode
}) {
  return (
    <div className="mt-4 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/40 py-16 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-lg bg-[var(--color-mute)] text-[var(--color-ink-ghost)]">
        {icon}
      </span>
      <p className="mt-1 text-[13px] font-semibold text-[var(--color-ink-soft)]">{title}</p>
      {hint && (
        <p className="break-keep max-w-xs text-[11.5px] leading-snug text-[var(--color-ink-faint)]">
          {hint}
        </p>
      )}
    </div>
  )
}
