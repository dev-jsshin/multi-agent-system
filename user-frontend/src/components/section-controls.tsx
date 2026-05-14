import { Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/* ─────────────────────────────────────────────────────────────────
   Section primitives — one typography scale, one spacing rhythm.
   Used by every full-page section (/agents, /workflows, /tools,
   /knowledge, /runs, /analytics) so the platform reads as a single
   product surface, not a stack of demos.

   TYPE SCALE
   ─ pageTitle          22 / bold / -0.012em       ← page H1
   ─ pageSubtitle       13 / regular / 1.6         ← page sub
   ─ sectionTitle       13 / bold / tracking-tight ← in-page section H2
   ─ rowTitle           14 / bold / tracking-tight ← directory row name
   ─ rowDesc            12.5 / regular / 1.55      ← row description
   ─ meta               10.5 / mono / uppercase    ← labels
   ─ metaValue          11.5 / mono                ← inline counters
   ─ caption            11.5 / regular             ← in-flow captions
   ─ badge              10.5 / mono / bold / upper ← chip text
   ─ kpiLabel           10.5 / semibold / upper    ← KPI label
   ─ kpiValue           24 / mono / bold / tabular ← KPI number

   SPACING RHYTHM
   ─ Page  px-8 py-8
   ─ Section gap mt-8
   ─ Toolbar gap mt-5
   ─ Row vertical py-3.5
   ─ Inline gap-2 / gap-3 (tight) / gap-4 (loose)
   ───────────────────────────────────────────────────────────────── */

export const TYPE = {
  pageTitle: 'text-[22px] font-bold tracking-[-0.012em] text-[var(--color-ink)]',
  pageSubtitle: 'text-[13px] leading-relaxed text-[var(--color-ink-soft)]',
  sectionTitle: 'text-[13px] font-bold tracking-tight text-[var(--color-ink)]',
  rowTitle: 'text-[13px] font-bold tracking-tight text-[var(--color-ink)]',
  rowDesc: 'text-[12.5px] leading-[1.55] text-[var(--color-ink-soft)]',
  meta: 'text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]',
  metaValue: 'font-mono text-[11.5px] text-[var(--color-ink-faint)]',
  caption: 'text-[11.5px] text-[var(--color-ink-faint)]',
  badge:
    'font-mono text-[10.5px] font-bold uppercase tracking-[0.06em]',
  kpiLabel:
    'text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-faint)]',
  kpiValue:
    'font-mono text-[24px] font-bold tabular-nums leading-none tracking-[-0.01em] text-[var(--color-ink)]',
}

export function PageShell({
  children,
  wide,
}: {
  children: ReactNode
  /** wide=true 면 max-width 제한 해제 — 시각 에디터처럼 큰 캔버스가 필요한 페이지용. */
  wide?: boolean
}) {
  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div
        className={cn(
          'mx-auto w-full px-8 py-8',
          wide ? 'max-w-[1600px]' : 'max-w-6xl',
        )}
      >
        {children}
      </div>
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

/* ─────────────── KPI strip — sits under PageHeader on data-rich pages. */

export interface StatStripItem {
  label: string
  value: ReactNode
  hint?: ReactNode
  accent?: 'brand' | 'go' | 'stop' | 'mute'
}

export function StatStrip({ items }: { items: StatStripItem[] }) {
  return (
    <dl className="mt-5 grid grid-cols-2 divide-x divide-[var(--color-line)] overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card sm:grid-cols-4">
      {items.map((it) => (
        <StatBlock key={it.label} {...it} />
      ))}
    </dl>
  )
}

function StatBlock({ label, value, hint, accent = 'mute' }: StatStripItem) {
  const accentBar =
    accent === 'brand'
      ? 'bg-[var(--color-brand)]'
      : accent === 'go'
        ? 'bg-[var(--color-go)]'
        : accent === 'stop'
          ? 'bg-[var(--color-stop)]'
          : 'bg-[var(--color-line-strong)]'
  return (
    <div className="relative flex flex-col gap-1.5 px-5 py-4">
      <span aria-hidden="true" className={cn('absolute left-0 top-0 h-full w-[3px]', accentBar)} />
      <dt className={TYPE.kpiLabel}>{label}</dt>
      <dd className="flex items-baseline gap-1.5">
        <span className={TYPE.kpiValue}>{value}</span>
        {hint && (
          <span className="text-[11px] text-[var(--color-ink-faint)]">{hint}</span>
        )}
      </dd>
    </div>
  )
}

export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2.5">{children}</div>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  width = 'w-[280px]',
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
 * Wraps a list of `<DirectoryRow>` (or any `<li>` children) in a single
 * bordered surface with hairline row separators.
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
          'flex items-center gap-4 px-5 py-3.5 transition-colors',
          active && 'bg-[var(--color-mute)]',
          onClick && 'cursor-pointer hover:bg-[var(--color-mute)]',
        )}
      >
        {children}
      </div>
    </li>
  )
}

/* ─────────────── Section heading inside a page (above lists, etc.) */

export function SectionHeading({
  title,
  count,
  hint,
  right,
}: {
  title: string
  count?: number
  hint?: ReactNode
  right?: ReactNode
}) {
  return (
    <div className="mt-7 mb-3 flex items-center justify-between gap-2">
      <div className="flex items-baseline gap-2">
        <h2 className={TYPE.sectionTitle}>{title}</h2>
        {count !== undefined && (
          <span className={TYPE.metaValue}>
            <span className="tabular-nums">{count}</span>
          </span>
        )}
        {hint && <span className={TYPE.caption}>{hint}</span>}
      </div>
      {right}
    </div>
  )
}

/* ─────────────── Inline status dot — used in many rows */

export function StatusDot({
  on,
  size = 'sm',
}: {
  on: boolean
  size?: 'xs' | 'sm'
}) {
  const cls =
    size === 'xs' ? 'h-1.5 w-1.5' : 'h-2 w-2'
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block flex-shrink-0 rounded-full', cls)}
      style={{ background: on ? 'var(--color-go)' : 'var(--color-stop)' }}
    />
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
