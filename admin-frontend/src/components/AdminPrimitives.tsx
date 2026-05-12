import { Construction } from 'lucide-react'
import { cn } from '@/lib/cn'

export function PageHeader({ title, hint }: { title: string; hint?: string }) {
  return (
    <header className="border-b border-[var(--color-line)] px-6 py-4">
      <h1 className="text-[18px] font-bold tracking-tight text-[var(--color-ink)]">{title}</h1>
      {hint && (
        <p className="break-keep mt-0.5 max-w-2xl text-[12px] text-[var(--color-ink-faint)]">
          {hint}
        </p>
      )}
    </header>
  )
}

export function ComingSoonNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-[var(--color-warn)]/30 bg-[var(--color-warn-soft)] px-3 py-2.5">
      <Construction className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 stroke-[1.75] text-[var(--color-warn)]" />
      <p className="break-keep text-[11.5px] leading-snug text-[var(--color-warn)]">{children}</p>
    </div>
  )
}

export function RowCard({
  icon,
  title,
  badge,
  badgeTone = 'mute',
  description,
  meta,
  source,
}: {
  icon: React.ReactNode
  title: string
  badge: string
  badgeTone?: 'mute' | 'brand' | 'go' | 'stop'
  description?: string | null
  meta?: string | null
  source?: 'yaml' | 'db'
}) {
  const tone = {
    mute: 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]',
    brand: 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]',
    go: 'bg-[var(--color-go)]/15 text-[var(--color-go)]',
    stop: 'bg-[var(--color-stop)]/15 text-[var(--color-stop)]',
  }[badgeTone]

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 border-t border-[var(--color-line)] px-5 py-3.5 first:border-t-0 hover:bg-[var(--color-mute)]/60">
      <div className="grid h-9 w-9 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="break-keep truncate text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
            {title}
          </span>
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider',
              tone,
            )}
          >
            {badge}
          </span>
          {source && (
            <span className="font-mono rounded bg-[var(--color-mute-2)] px-1.5 py-0.5 text-[9.5px] text-[var(--color-ink-faint)]">
              {source}
            </span>
          )}
        </div>
        {description && (
          <p
            className="break-keep mt-1 line-clamp-2 text-[12px] leading-snug text-[var(--color-ink-soft)]"
            title={description}
          >
            {description}
          </p>
        )}
        {meta && (
          <p className="break-keep mt-1 text-[10.5px] text-[var(--color-ink-faint)]">{meta}</p>
        )}
      </div>
    </li>
  )
}
