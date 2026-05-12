import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Pencil, Square, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { OrchestrationItem } from '@/lib/catalog'
import { runnableIcon } from '@/lib/runnable-icons'
import type { AgentInfo, ThreadSummary } from '@/types'

interface ChatHeaderProps {
  agent: string | null
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  threads: ThreadSummary[]
  threadId: string | null
  busy: boolean
  isStreaming?: (id: string) => boolean
  onSelectAgent: (name: string) => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
  onStop: () => void
}

type Kind = 'agent' | 'supervisor' | 'orchestrator' | 'workflow'

/**
 * 챗 상단 카탈로그.
 *   - 워크플로우 / 에이전트 를 그룹화된 가로 리스트로 노출.
 *   - 본체 클릭 = 그 runnable 로 새 대화 시작.
 *   - 우측의 카운트 칩 클릭 = 그 runnable 의 최근 대화 popover.
 */
export function ChatHeader({
  agent,
  agents,
  orchestrations,
  threads,
  threadId,
  busy,
  isStreaming,
  onSelectAgent,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
  onStop,
}: ChatHeaderProps) {
  const groups: Array<{ label: string; items: Array<{ name: string; kind: Kind; description: string | null }> }> = [
    {
      label: '워크플로우',
      items: orchestrations.map((o) => ({ name: o.name, kind: o.kind, description: o.description })),
    },
    {
      label: '에이전트',
      items: agents.map((a) => ({ name: a.name, kind: a.kind, description: a.description })),
    },
  ]

  return (
    <header className="flex flex-shrink-0 items-start gap-3 border-b border-[var(--color-line)] bg-[var(--color-canvas)] px-4 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {groups.map(
          (g) =>
            g.items.length > 0 && (
              <Group
                key={g.label}
                label={g.label}
                items={g.items}
                activeName={agent}
                threads={threads}
                threadId={threadId}
                isStreaming={isStreaming}
                onSelectAgent={onSelectAgent}
                onSelectThread={onSelectThread}
                onDeleteThread={onDeleteThread}
                onRenameThread={onRenameThread}
              />
            ),
        )}
      </div>
      <div className="flex flex-shrink-0 items-center gap-1.5 pt-0.5">
        {busy && <BusyIndicator />}
        {busy && <StopButton onStop={onStop} />}
      </div>
    </header>
  )
}

function Group({
  label,
  items,
  activeName,
  threads,
  threadId,
  isStreaming,
  onSelectAgent,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
}: {
  label: string
  items: Array<{ name: string; kind: Kind; description: string | null }>
  activeName: string | null
  threads: ThreadSummary[]
  threadId: string | null
  isStreaming?: (id: string) => boolean
  onSelectAgent: (name: string) => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="break-keep w-[60px] flex-shrink-0 text-[9.5px] font-bold uppercase tracking-[0.12em] text-[var(--color-ink-faint)]">
        {label}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {items.map((it) => (
          <RunnablePill
            key={it.name}
            name={it.name}
            kind={it.kind}
            description={it.description}
            active={it.name === activeName}
            threads={threads.filter((t) => t.agent === it.name)}
            threadId={threadId}
            isStreaming={isStreaming}
            onSelect={() => onSelectAgent(it.name)}
            onSelectThread={onSelectThread}
            onDeleteThread={onDeleteThread}
            onRenameThread={onRenameThread}
          />
        ))}
      </div>
    </div>
  )
}

function RunnablePill({
  name,
  kind,
  description,
  active,
  threads,
  threadId,
  isStreaming,
  onSelect,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
}: {
  name: string
  kind: Kind
  description: string | null
  active: boolean
  threads: ThreadSummary[]
  threadId: string | null
  isStreaming?: (id: string) => boolean
  onSelect: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
}) {
  const Icon = runnableIcon(name, kind)
  const [popOpen, setPopOpen] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)
  const count = threads.length

  return (
    <>
      <div
        ref={anchorRef}
        className={cn(
          'group/pill inline-flex items-stretch overflow-hidden rounded-md border transition-all duration-150',
          active
            ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)] shadow-brand-glow'
            : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-line-strong)] hover:shadow-card',
        )}
      >
        <button
          onClick={onSelect}
          title={description ? `${name} — ${description}\n클릭: 새 대화 시작` : `${name} — 새 대화 시작`}
          className={cn(
            'inline-flex items-center gap-1.5 px-2 py-1 transition-colors',
            active
              ? 'text-[var(--color-brand-deep)]'
              : 'text-[var(--color-ink) ] hover:bg-[var(--color-mute)]/40',
          )}
        >
          <span
            className={cn(
              'grid h-4 w-4 flex-shrink-0 place-items-center rounded',
              active
                ? 'bg-[var(--color-brand)] text-white'
                : 'bg-[var(--color-mute-2)] text-[var(--color-ink-soft)] group-hover/pill:bg-[var(--color-brand-soft)] group-hover/pill:text-[var(--color-brand-deep)]',
            )}
          >
            <Icon className="h-2.5 w-2.5 stroke-[2]" />
          </span>
          <span
            className={cn(
              'break-keep text-[11.5px] font-bold tracking-tight',
              active ? 'text-[var(--color-brand-deep)]' : 'text-[var(--color-ink)]',
            )}
          >
            {name}
          </span>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            if (count === 0) return
            setPopOpen((v) => !v)
          }}
          disabled={count === 0}
          title={count === 0 ? '대화 이력 없음' : `대화 이력 ${count}건`}
          className={cn(
            'inline-flex items-center gap-0.5 border-l px-1.5 py-1 transition-colors',
            active ? 'border-[var(--color-brand)]/25' : 'border-[var(--color-line)]',
            count === 0
              ? 'cursor-default text-[var(--color-ink-ghost)]'
              : popOpen
                ? 'bg-[var(--color-mute)] text-[var(--color-ink)]'
                : 'text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
          )}
        >
          <span
            className={cn(
              'font-mono text-[10px] font-bold tabular-nums',
              count === 0 ? 'text-[var(--color-ink-ghost)]' : active ? 'text-[var(--color-brand-deep)]' : '',
            )}
          >
            {count}
          </span>
          {count > 0 && (
            <ChevronDown
              className={cn(
                'h-2.5 w-2.5 stroke-[2] transition-transform duration-150',
                popOpen && 'rotate-180',
              )}
            />
          )}
        </button>
      </div>

      {popOpen && (
        <ThreadsPopover
          anchor={anchorRef.current}
          runnable={name}
          threads={threads}
          threadId={threadId}
          isStreaming={isStreaming}
          onClose={() => setPopOpen(false)}
          onSelect={(id) => {
            setPopOpen(false)
            onSelectThread(id)
          }}
          onDelete={onDeleteThread}
          onRename={onRenameThread}
        />
      )}
    </>
  )
}

function ThreadsPopover({
  anchor,
  runnable,
  threads,
  threadId,
  isStreaming,
  onClose,
  onSelect,
  onDelete,
  onRename,
}: {
  anchor: HTMLElement | null
  runnable: string
  threads: ThreadSummary[]
  threadId: string | null
  isStreaming?: (id: string) => boolean
  onClose: () => void
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onRename: (id: string, title: string) => void
}) {
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  useLayoutEffect(() => {
    if (!anchor) return
    const compute = () => {
      const r = anchor.getBoundingClientRect()
      const width = 288 // w-72
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
      setPos({ top: r.bottom + 6, left })
    }
    compute()
    window.addEventListener('resize', compute)
    window.addEventListener('scroll', compute, true)
    return () => {
      window.removeEventListener('resize', compute)
      window.removeEventListener('scroll', compute, true)
    }
  }, [anchor])

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node
      if (popRef.current?.contains(target)) return
      if (anchor?.contains(target)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [anchor, onClose])

  if (!pos) return null

  return createPortal(
    <div
      ref={popRef}
      role="menu"
      style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 60 }}
      className="w-72 max-h-[55vh] overflow-y-auto scrollbar-thin rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-1.5 shadow-card-hover"
    >
      <div className="flex items-center justify-between px-2 py-1.5">
        <span className="break-keep text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--color-ink-faint)]">
          {runnable}
        </span>
        <span className="font-mono text-[10px] tabular-nums text-[var(--color-ink-ghost)]">
          {threads.length}
        </span>
      </div>
      <ul className="flex flex-col gap-0.5">
        {threads.map((t) => (
          <ThreadRow
            key={t.id}
            info={t}
            active={t.id === threadId}
            streaming={isStreaming?.(t.id) ?? false}
            onClick={() => onSelect(t.id)}
            onDelete={() => onDelete(t.id)}
            onRename={(title) => onRename(t.id, title)}
          />
        ))}
      </ul>
    </div>,
    document.body,
  )
}

function ThreadRow({
  info,
  active,
  streaming,
  onClick,
  onDelete,
  onRename,
}: {
  info: ThreadSummary
  active: boolean
  streaming: boolean
  onClick: () => void
  onDelete: () => void
  onRename: (title: string) => void
}) {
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
    <li>
      <div
        className={cn(
          'group/row relative flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors duration-100',
          active ? 'bg-[var(--color-brand-soft)]/60' : 'hover:bg-[var(--color-mute)]/60',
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
      </div>
    </li>
  )
}

function BusyIndicator() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-brand-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-brand-ink)]">
      <span className="ping-dot" aria-hidden="true" />
      생성 중
    </span>
  )
}

function StopButton({ onStop }: { onStop: () => void }) {
  return (
    <button
      onClick={onStop}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border bg-[var(--color-surface)]',
        'border-[var(--color-stop)]/30 px-2 py-1 text-[11px] font-semibold',
        'text-[var(--color-stop)] transition-colors duration-150',
        'hover:bg-[var(--color-stop)] hover:text-white',
      )}
    >
      <Square className="h-3 w-3 fill-current" />
      중지
    </button>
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
