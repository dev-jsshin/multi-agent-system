import { useEffect, useRef, useState } from 'react'
import { MessagesSquare, Pencil, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { OrchestrationItem } from '@/lib/catalog'
import { runnableIcon } from '@/lib/runnable-icons'
import type { AgentInfo, ConnectionState, HealthResponse, ThreadSummary } from '@/types'

interface ChatSidebarProps {
  threads: ThreadSummary[]
  threadsLoading: boolean
  threadId: string | null
  agent: string | null
  /** thread row 의 runnable 아이콘 매칭에 사용 (표시는 안 함). */
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  connection: ConnectionState
  health: HealthResponse | null
  onNewConversation: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
  /** kept for API compat. 카탈로그는 ChatHeader 로 이동했으므로 사이드바에선 미사용. */
  onSelectAgent?: (name: string) => void
  isThreadStreaming?: (id: string) => boolean
}

/**
 * 좌측 사이드바 — 최근 대화 목록 전용. 카탈로그 (워크플로우/에이전트) 는
 * ChatHeader 로 이동. 스레드 행에는 자기 runnable 의 아이콘이 표시돼서
 * 어느 에이전트와의 대화인지 즉시 식별 가능.
 */
export function ChatSidebar({
  threads,
  threadsLoading,
  threadId,
  agent,
  agents,
  orchestrations,
  connection,
  health,
  onNewConversation,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
  isThreadStreaming,
}: ChatSidebarProps) {
  const kindByName = new Map<string, 'agent' | 'supervisor' | 'orchestrator' | 'workflow'>()
  for (const a of agents) kindByName.set(a.name, a.kind)
  for (const o of orchestrations) kindByName.set(o.name, o.kind)

  return (
    <>
      <div className="px-3 pt-4 pb-2">
        <button
          onClick={onNewConversation}
          disabled={!agent || connection === 'offline'}
          className={cn(
            'group flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-all duration-150',
            !agent || connection === 'offline'
              ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
              : 'bg-[var(--color-brand)] text-white shadow-brand-glow hover:bg-[var(--color-brand-hover)]',
          )}
        >
          <span
            className={cn(
              'grid h-5 w-5 flex-shrink-0 place-items-center rounded',
              !agent || connection === 'offline' ? 'bg-[var(--color-mute-2)]' : 'bg-white/15',
            )}
          >
            <Plus className="h-3 w-3 stroke-[2.25]" />
          </span>
          <span className="flex-1 text-[12.5px] font-bold">새 대화</span>
          <kbd
            className={cn(
              'rounded px-1.5 py-0.5 text-[10px] font-medium tracking-wider',
              !agent || connection === 'offline'
                ? 'bg-[var(--color-mute-2)] text-[var(--color-ink-ghost)]'
                : 'bg-white/15 text-white/85',
            )}
          >
            ⌘N
          </kbd>
        </button>
      </div>

      <div className="px-4 pb-2 pt-1">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-faint)]">
            최근 대화
          </span>
          <span className="font-mono text-[10px] text-[var(--color-ink-ghost)]">
            {threads.length}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin px-2 pb-3">
        {threadsLoading && threads.length === 0 ? (
          <EmptyState loading />
        ) : threads.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="space-y-px">
            {threads.map((t) => (
              <ThreadRow
                key={t.id}
                info={t}
                active={t.id === threadId}
                streaming={isThreadStreaming?.(t.id) ?? false}
                kind={kindByName.get(t.agent) ?? 'agent'}
                onClick={() => onSelectThread(t.id)}
                onDelete={() => onDeleteThread(t.id)}
                onRename={(title) => onRenameThread(t.id, title)}
              />
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-[var(--color-line)] px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <ConnectionPill state={connection} />
          <span className="font-mono text-[10px] text-[var(--color-ink-faint)]">
            {health ? `${health.models.length} 모델` : '—'}
          </span>
        </div>
      </div>
    </>
  )
}

function EmptyState({ loading }: { loading?: boolean }) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/50 px-3 py-2.5">
      <MessagesSquare className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 stroke-[1.5] text-[var(--color-ink-ghost)]" />
      <p className="break-keep text-[11.5px] leading-snug text-[var(--color-ink-faint)]">
        {loading ? '불러오는 중…' : '아직 대화가 없습니다. 메시지를 보내면 여기 저장돼요.'}
      </p>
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
        <div className="flex items-center gap-1.5 py-1 pl-2 pr-2">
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
          'group/row relative flex items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors duration-100',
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
              active
                ? 'text-[var(--color-brand)]'
                : 'text-[var(--color-ink-faint)] group-hover/row:text-[var(--color-brand)]',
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

function ConnectionPill({ state }: { state: ConnectionState }) {
  const cfg = {
    online: { color: 'var(--color-go)', label: '온라인' },
    connecting: { color: 'var(--color-warn)', label: '연결 중' },
    offline: { color: 'var(--color-stop)', label: '오프라인' },
  }[state]
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold"
      style={{ color: cfg.color }}
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: cfg.color }} />
      {cfg.label}
    </span>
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
