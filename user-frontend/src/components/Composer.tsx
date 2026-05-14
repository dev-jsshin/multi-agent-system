import { useEffect, useRef, type KeyboardEvent } from 'react'
import { ArrowUp, Square } from 'lucide-react'
import { cn } from '@/lib/cn'

interface ComposerProps {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  onStop: () => void
  disabled?: boolean
  busy?: boolean
  agent: string | null
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  disabled,
  busy,
  agent,
}: ComposerProps) {
  const taRef = useRef<HTMLTextAreaElement>(null)

  // Auto-grow up to a cap; reflows on prompt-fill from the parent
  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = '0px'
    const next = Math.min(Math.max(ta.scrollHeight, 56), 240)
    ta.style.height = `${next}px`
  }, [value])

  // When a prompt is filled FROM OUTSIDE (e.g. 추천 prompt 클릭), take focus
  // and place cursor at end. activeElement 가 이미 textarea 면 사용자가 직접
  // 타이핑/편집 중 — 이 때 커서를 강제로 이동시키면 중간 backspace 가 엉뚱한
  // 글자를 지움 (실제 발생한 버그). 외부 fill 일 때만 보정.
  useEffect(() => {
    if (!value || !taRef.current) return
    if (document.activeElement === taRef.current) return
    taRef.current.focus()
    const len = taRef.current.value.length
    taRef.current.setSelectionRange(len, len)
  }, [value])

  const submit = () => {
    if (!value.trim() || disabled || busy) return
    onSend()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  const ready = value.trim().length > 0 && !disabled && !busy

  return (
    <div>
      <div className="mx-auto w-full max-w-4xl px-6 pb-5 pt-2">
        <div
          className={cn(
            'group relative rounded-xl border bg-[var(--color-surface)] shadow-card',
            'border-[var(--color-line)] transition-all duration-150',
            'focus-within:border-[var(--color-brand)]/50 focus-within:shadow-brand-glow',
          )}
        >
          <textarea
            ref={taRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              disabled
                ? '에이전트를 선택해 시작하세요'
                : `${agent ?? '—'} 에게 메시지 보내기…`
            }
            disabled={disabled}
            rows={1}
            className={cn(
              'scrollbar-thin w-full bg-transparent px-4 pt-4 pb-2',
              'text-[14.5px] leading-[1.55] text-[var(--color-ink)]',
              'placeholder:text-[var(--color-ink-ghost)]',
              'focus:outline-none',
            )}
            spellCheck={false}
          />
          <div className="flex items-center justify-between px-3 pb-2.5 pt-1">
            <span className="text-[10.5px] text-[var(--color-ink-faint)]">
              <kbd className="mr-1 rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 py-px text-[10px]">
                ↵
              </kbd>
              전송
              <span className="mx-1.5 text-[var(--color-ink-ghost)]">·</span>
              <kbd className="mr-1 rounded border border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 py-px text-[10px]">
                ⇧↵
              </kbd>
              줄바꿈
            </span>
            {busy ? (
              <button
                onClick={onStop}
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-md',
                  'bg-[var(--color-stop)] text-white shadow-card',
                  'transition-colors hover:bg-[var(--color-stop)]/90',
                )}
                aria-label="생성 중지"
                title="중지"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                onClick={submit}
                disabled={!ready}
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-md',
                  'transition-all duration-150',
                  ready
                    ? 'bg-[var(--color-brand)] text-white shadow-brand-glow hover:bg-[var(--color-brand-hover)]'
                    : 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]',
                )}
                aria-label="메시지 전송"
                title="전송"
              >
                <ArrowUp className="h-4 w-4 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
