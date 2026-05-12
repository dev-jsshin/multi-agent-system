import { useEffect, useRef, useState } from 'react'
import { History, Pencil, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import { runnableIcon } from '@/lib/runnable-icons'
import type { ThreadSummary } from '@/types'

interface Props {
  threads: ThreadSummary[]
  threadId: string | null
  kindByAgent: Map<string, 'agent' | 'supervisor' | 'orchestrator' | 'workflow'>
  isStreaming?: (id: string) => boolean
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onRename: (id: string, title: string) => void
}

/**
 * 챗 우측 상단의 "최근 대화" 드롭다운. 좌측 사이드바를 없앤 뒤 스레드 접근 경로.
 *   - 버튼: 아이콘 + (현재 활성 스레드의 짧은 제목 또는 카운트)
 *   - 패널: 320px, 최근 스레드 리스트 (icon + title + agent + time)
 *   - hover 시 ✏ rename / 🗑 delete 노출
 */
export function ThreadsDropdown({
  threads,
  threadId,
  kindByAgent,
  isStreaming,
  onSelect,
  onDelete,
  onRename,
}: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const current = threads.find((t) => t.id === threadId)

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        title="최근 대화"
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-semibold',
          'transition-colors duration-150',
          open
            ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
            : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
        )}
      >
        <History className="h-3 w-3 stroke-[1.75]" />
        <span className="break-keep max-w-[180px] truncate">
          {current ? current.title || '(제목 없음)' : '최근 대화'}
        </span>
        <span className="font-mono ml-0.5 text-[9.5px] tabular-nums text-[var(--color-ink-faint)]">
          {threads.length}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+6px)] z-40 w-80 max-h-[60vh] overflow-y-auto scrollbar-thin rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-1.5 shadow-card-hover"
        >
          <div className="px-2 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-faint)]">
            최근 대화 ({threads.length})
          </div>
          {threads.length === 0 ? (
            <p className="px-2 py-3 text-[11.5px] text-[var(--color-ink-faint)]">
              아직 대화가 없습니다.
            </p>
          ) : (
            <ul>
              {threads.map((t) => (
                <ThreadRow
                  key={t.id}
                  info={t}
                  active={t.id === threadId}
                  streaming={isStreaming?.(t.id) ?? false}
                  kind={kindByAgent.get(t.agent) ?? 'agent'}
                  onClick={() => {
                    setOpen(false)
                    onSelect(t.id)
                  }}
                  onDelete={() => onDelete(t.id)}
                  onRename={(title) => onRename(t.id, title)}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function ThreadRow({
  info,
  active,
  streaming,
  kind,
  onClick,
  onDelete,
  onRename,
}: {
  info: ThreadSummary
  active: boolean
  streaming: boolean
  kind: 'agent' | 'supervisor' | 'orchestrator' | 'workflow'
  onClick: () => void
  onDelete: () => void
  onRename: (title: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(info.title || '')
  const inputRef = useRef<HTMLInputElement>(null)
  const Icon = runnableIcon(info.agent, kind)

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
        <div className="flex items-center gap-1.5 px-2 py-1">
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
              'min-w-0 flex-1 rounded border border-[var(--color-brand)] bg-white px-1.5 py-0.5',
              'text-[12px] text-[var(--color-ink)] outline-none ring-2 ring-[var(--color-brand)]/20',
            )}
          />
        </div>
      </li>
    )
  }

  return (
    <li>
      <div
        className={cn(
          'group/row relative flex items-start gap-2 rounded-md px-2 py-1.5 transition-colors duration-100',
          active ? 'bg-[var(--color-mute-2)]' : 'hover:bg-[var(--color-mute)]/60',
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
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
          title={info.first_message || info.title || '(제목 없음)'}
        >
          <span
            className={cn(
              'mt-0.5 grid h-4 w-4 flex-shrink-0 place-items-center rounded',
              active ? 'text-[var(--color-brand)]' : 'text-[var(--color-ink-faint)]',
            )}
          >
            <Icon className="h-3 w-3 stroke-[1.75]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span
                className={cn(
                  'break-keep block truncate text-[12px] font-semibold',
                  active
                    ? 'text-[var(--color-ink)]'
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
            <span className="font-mono mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--color-ink-faint)]">
              <span className="truncate">{info.agent}</span>
              <span className="text-[var(--color-ink-ghost)]">·</span>
              <span>{streaming ? '생성 중…' : relativeTime(info.updated_at)}</span>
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
      </div>
    </li>
  )
}

function relativeTime(unix: number): string {
  const diff = Date.now() / 1000 - unix
  if (diff < 60) return '방금'
  if (diff < 3600) return `${Math.floor(diff / 60)}분`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}일`
  const d = new Date(unix * 1000)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
