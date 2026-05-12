import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'

/**
 * Generic modal shell. Centered dialog on a dimmed scrim. ESC + scrim
 * click both close. Body scroll locks while open.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 'max-w-xl',
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  width?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/35 px-4 py-10 backdrop-blur-[2px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        className={cn(
          'relative w-full overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-pop',
          'fade-up',
          width,
        )}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-[var(--color-line)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="break-keep text-[15px] font-bold tracking-tight text-[var(--color-ink)]">
              {title}
            </h2>
            {subtitle && (
              <p className="break-keep mt-0.5 text-[12px] leading-snug text-[var(--color-ink-soft)]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="grid h-7 w-7 place-items-center rounded-md text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
            aria-label="닫기"
            title="닫기 (Esc)"
          >
            <X className="h-3.5 w-3.5 stroke-[1.75]" />
          </button>
        </header>

        <div className="max-h-[70vh] overflow-y-auto px-5 py-5 scrollbar-thin">
          {children}
        </div>

        {footer && (
          <footer className="flex items-center justify-end gap-2 border-t border-[var(--color-line)] bg-[var(--color-canvas)] px-5 py-3">
            {footer}
          </footer>
        )}
      </div>
    </div>
  )
}
