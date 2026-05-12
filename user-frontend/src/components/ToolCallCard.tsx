import { useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Wrench,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import type { ToolCall } from '@/types'

interface ToolCallCardProps {
  call: ToolCall
}

/**
 * Inline "tool used" card rendered inside the assistant message body.
 *
 * Shows the tool name + status pill in the header (always visible) and
 * an expandable section with the JSON arguments and result. Mirrors
 * Dify / Cursor conventions for tool-call traces.
 */
export function ToolCallCard({ call }: ToolCallCardProps) {
  const [open, setOpen] = useState(false)
  const status = call.status

  return (
    <div
      className={cn(
        'my-1.5 rounded-lg border bg-[var(--color-canvas)] transition-colors',
        status === 'running' &&
          'border-[var(--color-brand)]/45 shadow-brand-glow',
        status === 'success' &&
          'border-[var(--color-line)]',
        status === 'error' &&
          'border-[var(--color-stop)]/45 bg-[var(--color-stop-soft)]',
      )}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex w-full items-center gap-2 px-2.5 py-1.5 text-left',
          'text-[12px] transition-colors',
          'hover:bg-[var(--color-mute)]/50 rounded-lg',
        )}
      >
        <span
          className={cn(
            'grid h-5 w-5 flex-shrink-0 place-items-center rounded',
            status === 'running'
              ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand)]'
              : status === 'success'
                ? 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]'
                : 'bg-[var(--color-stop-soft)] text-[var(--color-stop)]',
          )}
        >
          <Wrench className="h-2.5 w-2.5 stroke-[2]" />
        </span>
        <span className="flex-1 min-w-0 truncate">
          <code
            className={cn(
              'font-mono text-[11.5px] font-semibold',
              status === 'running'
                ? 'text-[var(--color-brand-deep)]'
                : 'text-[var(--color-ink)]',
            )}
          >
            {call.name}
          </code>
          {call.node && (
            <span className="font-mono ml-1.5 text-[10px] text-[var(--color-ink-faint)]">
              · {call.node}
            </span>
          )}
        </span>
        <StatusBadge status={status} />
        <ChevronDown
          className={cn(
            'h-3 w-3 flex-shrink-0 stroke-[1.75] text-[var(--color-ink-faint)] transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div className="border-t border-[var(--color-line)] px-3 py-2 space-y-2">
          <KVBlock label="요청" value={call.args} />
          {call.result !== undefined && (
            <KVBlock label="응답" value={extractToolResult(call.result)} />
          )}
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: ToolCall['status'] }) {
  if (status === 'running') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--color-brand)]">
        <Loader2 className="h-2.5 w-2.5 stroke-[2.5] spin-slow" />
        실행
      </span>
    )
  }
  if (status === 'success') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--color-go)]">
        <CheckCircle2 className="h-2.5 w-2.5 stroke-[2.5]" />
        완료
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--color-stop)]">
      <AlertCircle className="h-2.5 w-2.5 stroke-[2.5]" />
      오류
    </span>
  )
}

function KVBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <div className="font-mono mb-0.5 text-[9.5px] uppercase tracking-[0.16em] text-[var(--color-ink-faint)]">
        {label}
      </div>
      <pre className="scrollbar-thin font-mono max-h-48 overflow-auto rounded bg-[var(--color-rail)] px-2 py-1.5 text-[11px] leading-snug text-[var(--color-ink-soft)]">
        {formatJSON(value)}
      </pre>
    </div>
  )
}

/**
 * LangChain often hands us a wrapped tool message (or a message dict
 * with `content: [{type: "text", text: "..."}]`). Surface the actual
 * payload when we recognize that shape; otherwise show the raw value.
 */
function extractToolResult(value: unknown): unknown {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'content' in value) {
    const content = (value as { content: unknown }).content
    if (Array.isArray(content)) {
      const texts = content
        .map((c) =>
          c && typeof c === 'object' && 'text' in c
            ? (c as { text: string }).text
            : null,
        )
        .filter((t): t is string => typeof t === 'string')
      if (texts.length) return texts.join('\n')
    }
  }
  return value
}

function formatJSON(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}
