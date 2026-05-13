import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, Check, Copy, ShieldAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { ChatMessage } from '@/types'
import { Avatar } from './Avatar'
import { Markdown } from './Markdown'
import { ToolCallCard } from './ToolCallCard'

export function Message({ msg }: { msg: ChatMessage }) {
  if (msg.role === 'user') return <UserMessage msg={msg} />
  return <AssistantMessage msg={msg} />
}

/**
 * User message — right-aligned with a sky-soft bubble.
 * The bottom-right corner is reduced to suggest the sender side.
 */
function UserMessage({ msg }: { msg: ChatMessage }) {
  return (
    <div className="fade-up flex justify-end">
      <div className="max-w-[78%]">
        <div
          className={cn(
            'rounded-2xl rounded-br-md border border-[var(--color-line)]',
            'bg-[var(--color-surface)] px-4 py-2.5',
            'shadow-card',
          )}
        >
          <div className="break-keep whitespace-pre-wrap text-[14.5px] leading-[1.7] text-[var(--color-ink)]">
            {msg.content}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Assistant message — left-aligned with avatar + agent name + bubble.
 * The top-left corner is reduced as a soft tail toward the avatar.
 */
function AssistantMessage({ msg }: { msg: ChatMessage }) {
  const [copied, setCopied] = useState(false)
  const empty = msg.content.length === 0 && msg.status === 'streaming'
  const showActions = msg.status === 'complete' && msg.content.length > 0
  // 사전 체크 차단 메시지 — 말풍선 본문 자리에 직접 카드를 렌더해 빈 말풍선 + 외부
  // 알림 분리 패턴을 피한다. live SSE 와 replay 양쪽 모두 동일 필드.
  const authRequired = msg.authRequired

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="fade-up flex gap-3">
      <Avatar name={msg.agent ?? 'A'} role="agent" size="sm" />

      <div className="group min-w-0 flex-1">
        <div className="mb-1 flex items-baseline gap-2 px-1">
          <span className="text-[11.5px] font-bold tracking-tight text-[var(--color-ink-soft)]">
            {msg.agent ?? 'agent'}
          </span>
          {msg.status === 'streaming' && !empty && (
            <span className="text-[10.5px] text-[var(--color-ink-faint)]">
              생성 중…
            </span>
          )}
        </div>

        <div
          className={cn(
            'w-fit max-w-[88%] min-w-0 rounded-2xl rounded-tl-md',
            'border border-[var(--color-line)] bg-[var(--color-surface)]',
            'shadow-card transition-[max-width] duration-200',
            empty && msg.toolCalls.length === 0 ? 'px-3 py-2' : 'px-4 py-2.5',
          )}
        >
          {msg.toolCalls.length > 0 && (
            <div className="mb-1 -mx-1.5 space-y-0.5">
              {msg.toolCalls.map((tc) => (
                <ToolCallCard key={tc.id} call={tc} />
              ))}
            </div>
          )}

          {authRequired ? (
            <div className="flex items-start gap-2" role="alert">
              <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0 stroke-[1.75] text-[var(--color-warn)]" />
              <div className="break-keep min-w-0 flex-1">
                <div className="text-[12.5px] font-bold text-[var(--color-warn)]">
                  인증 필요
                </div>
                <p className="mt-0.5 text-[13px] leading-snug text-[var(--color-ink-soft)]">
                  {authRequired.message}
                </p>
                <Link
                  to={authRequired.redirect}
                  className={cn(
                    'mt-2 inline-flex items-center gap-1 rounded-md',
                    'bg-[var(--color-brand)] px-2.5 py-1 text-[11.5px] font-bold text-white',
                    'shadow-brand-glow transition-colors',
                    'hover:bg-[var(--color-brand-hover)]',
                  )}
                >
                  인증 센터로 이동
                </Link>
              </div>
            </div>
          ) : empty && msg.toolCalls.length === 0 ? (
            <TypingDots />
          ) : msg.content.length > 0 ? (
            <div className="min-w-0 text-[14.5px] leading-[1.7] text-[var(--color-ink)]">
              <Markdown>{msg.content}</Markdown>
              {msg.status === 'streaming' && (
                <span className="caret -ml-0.5 align-text-bottom" aria-hidden="true" />
              )}
            </div>
          ) : msg.status === 'streaming' ? (
            <div className="-mt-0.5">
              <TypingDots />
            </div>
          ) : null}
        </div>

        {msg.status === 'error' && msg.error && !authRequired && (
          <div
            className={cn(
              'mt-2 inline-flex max-w-full items-start gap-2 rounded-md',
              'border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)]',
              'px-3 py-2 text-[12.5px] leading-snug',
            )}
            role="alert"
          >
            <AlertCircle className="mt-px h-4 w-4 flex-shrink-0 stroke-[1.75] text-[var(--color-stop)]" />
            <span className="break-keep">
              <span className="font-bold text-[var(--color-stop)]">오류 · </span>
              <span className="text-[var(--color-ink-soft)]">{msg.error}</span>
            </span>
          </div>
        )}

        {showActions && (
          <div className="mt-1.5 flex items-center gap-1 px-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <button
              onClick={copy}
              className={cn(
                'inline-flex items-center gap-1.5 rounded px-2 py-1 text-[11px]',
                'text-[var(--color-ink-faint)] transition-colors',
                'hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
              )}
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 stroke-[2.25] text-[var(--color-go)]" />
                  <span>복사됨</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 stroke-[1.75]" />
                  <span>복사</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1.5 py-1" aria-label="응답 생성 중">
      <span className="typing-dot" />
      <span className="typing-dot" style={{ animationDelay: '160ms' }} />
      <span className="typing-dot" style={{ animationDelay: '320ms' }} />
    </div>
  )
}
