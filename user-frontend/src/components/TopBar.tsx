import { useState } from 'react'
import { Check, Copy, Square } from 'lucide-react'
import { cn } from '@/lib/cn'

interface TopBarProps {
  threadId: string | null
  busy: boolean
  onStop: () => void
}

/**
 * 채팅 TopBar — 스레드 ID 복사 + 생성중 표시 + 중지 버튼.
 * 에이전트/워크플로우 선택은 바로 아래 RunnableStrip 에서 처리하므로
 * 여기엔 picker 없음.
 */
export function TopBar({ threadId, busy, onStop }: TopBarProps) {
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
    <header className="flex h-12 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-canvas)] px-4">
      <div className="flex min-w-0 items-center gap-3">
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
      </div>
    </header>
  )
}

function short(id: string): string {
  if (id.length <= 10) return id
  return `${id.slice(0, 8)}…`
}
