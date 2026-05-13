import { useEffect, useRef, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { ThreadSummary } from '@/types'

interface Props {
  info: ThreadSummary
  active: boolean
  streaming: boolean
  onClick: () => void
  onDelete: () => void
  onRename: (title: string) => void
}

/** 스레드 한 줄 — popover/리스트 양쪽에서 공용. */
export function ThreadRow({ info, active, streaming, onClick, onDelete, onRename }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(info.title || '')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editing])

  const commit = () => {
    const next = draft.trim()
    setEditing(false)
    if (next && next !== info.title) onRename(next)
  }
  const cancel = () => {
    setDraft(info.title || '')
    setEditing(false)
  }

  if (editing) {
    return (
      <li>
        <div className="px-2 py-1">
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commit()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                cancel()
              }
            }}
            className={cn(
              'w-full rounded border border-[var(--color-brand)] bg-white px-1.5 py-0.5',
              'text-[12px] text-[var(--color-ink)] outline-none ring-2 ring-[var(--color-brand)]/20',
            )}
          />
        </div>
      </li>
    )
  }

  return (
    <li
      className={cn(
        'group/row relative flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors duration-100',
        active
          ? 'bg-[var(--color-brand-soft)]/60'
          : 'odd:bg-[var(--color-mute)]/25 hover:bg-[var(--color-mute)]/70',
      )}
    >
      {active && (
        <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-sm bg-[var(--color-brand)]" />
      )}
        <button
          onClick={onClick}
          onDoubleClick={(e) => {
            e.preventDefault()
            setEditing(true)
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          title={info.first_message || info.title || '(제목 없음)'}
        >
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span
                className={cn(
                  'break-keep block truncate text-[12px] font-semibold',
                  active
                    ? 'text-[var(--color-brand-deep)]'
                    : 'text-[var(--color-ink-soft)] group-hover/row:text-[var(--color-ink)]',
                )}
              >
                {info.title || '(제목 없음)'}
              </span>
              {streaming && (
                <span
                  title="응답 생성 중"
                  className="inline-block h-1.5 w-1.5 flex-shrink-0 animate-pulse rounded-full bg-[var(--color-brand)]"
                />
              )}
            </span>
            <span className="font-mono mt-0.5 block text-[10px] text-[var(--color-ink-faint)]">
              {streaming ? '생성 중…' : relativeTime(info.updated_at)}
            </span>
          </span>
        </button>
        <div className="flex flex-shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100">
          <button
            aria-label="이름 변경"
            title="이름 변경"
            onClick={(e) => {
              e.stopPropagation()
              setEditing(true)
            }}
            className="grid h-4 w-4 place-items-center rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
          >
            <Pencil className="h-2.5 w-2.5 stroke-[1.75]" />
          </button>
          <button
            aria-label="대화 삭제"
            title="대화 삭제"
            onClick={(e) => {
              e.stopPropagation()
              if (window.confirm('이 대화를 삭제할까요?')) onDelete()
            }}
            className="grid h-4 w-4 place-items-center rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]"
          >
            <Trash2 className="h-2.5 w-2.5 stroke-[1.75]" />
          </button>
        </div>
    </li>
  )
}

export function relativeTime(unix: number): string {
  const diff = Date.now() / 1000 - unix
  if (diff < 60) return '방금'
  if (diff < 3600) return `${Math.floor(diff / 60)}분`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}일`
  const d = new Date(unix * 1000)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
