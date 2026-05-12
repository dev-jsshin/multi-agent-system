import { useEffect } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'

export function Modal({
  title,
  subtitle,
  onClose,
  width = 'md',
  children,
  footer,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  width?: 'sm' | 'md' | 'lg' | 'xl'
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const widthClass =
    width === 'sm' ? 'max-w-sm' : width === 'lg' ? 'max-w-2xl' : width === 'xl' ? 'max-w-4xl' : 'max-w-lg'

  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-black/30 px-4 py-8"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'flex max-h-full w-full flex-col overflow-hidden rounded-xl border border-[var(--color-line)]',
          'bg-[var(--color-surface)] shadow-card-hover',
          widthClass,
        )}
      >
        <header className="flex flex-shrink-0 items-start justify-between gap-3 border-b border-[var(--color-line)] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="break-keep truncate text-[14px] font-bold tracking-tight text-[var(--color-ink)]">
              {title}
            </h2>
            {subtitle && (
              <p className="break-keep mt-0.5 text-[11.5px] text-[var(--color-ink-faint)]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="닫기"
            className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-md text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
          >
            <X className="h-3.5 w-3.5 stroke-[1.75]" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-5 py-4">{children}</div>
        {footer && (
          <footer className="flex flex-shrink-0 items-center justify-end gap-2 border-t border-[var(--color-line)] bg-[var(--color-canvas)] px-5 py-3">
            {footer}
          </footer>
        )}
      </div>
    </div>
  )
}
