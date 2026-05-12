import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Info, Pencil, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { OrchestrationItem } from '@/lib/catalog'
import { runnableIcon } from '@/lib/runnable-icons'
import type { AgentInfo, ConnectionState, HealthResponse, ThreadSummary } from '@/types'

interface ChatSidebarProps {
  threads: ThreadSummary[]
  threadsLoading: boolean
  threadId: string | null
  agent: string | null
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  connection: ConnectionState
  health: HealthResponse | null
  onNewConversation: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
  onSelectAgent: (name: string) => void
  isThreadStreaming?: (id: string) => boolean
}

type CatalogTab = 'workflow' | 'agent'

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
  onSelectAgent,
  isThreadStreaming,
}: ChatSidebarProps) {
  // expanded[name] === true 일 때만 펼침. 진입 시 모두 접힘 상태.
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({})
  const toggle = (name: string) =>
    setExpandedMap((c) => ({ ...c, [name]: !c[name] }))

  // 탭 디폴트: 현재 선택된 runnable 의 종류로 자동 매칭.
  const currentIsAgent = agents.some((a) => a.name === agent)
  const [tab, setTab] = useState<CatalogTab>(currentIsAgent ? 'agent' : 'workflow')

  // 스레드를 소속 runnable 별로 묶기.
  const byAgent = new Map<string, ThreadSummary[]>()
  for (const t of threads) {
    const arr = byAgent.get(t.agent) ?? []
    arr.push(t)
    byAgent.set(t.agent, arr)
  }

  const renderGroup = (item: RunnableNode) => {
    const myThreads = byAgent.get(item.name) ?? []
    const expanded = expandedMap[item.name] === true
    const anyStreaming = myThreads.some((t) => isThreadStreaming?.(t.id))
    return (
      <RunnableGroup
        key={item.name}
        item={item}
        threads={myThreads}
        expanded={expanded}
        active={item.name === agent}
        streamingActive={anyStreaming}
        threadId={threadId}
        onToggle={() => toggle(item.name)}
        onSelectAgent={() => {
          if (item.name === agent && !threadId) return
          if (threadId) onNewConversation()
          onSelectAgent(item.name)
        }}
        onSelectThread={onSelectThread}
        onDeleteThread={onDeleteThread}
        onRenameThread={onRenameThread}
        isThreadStreaming={isThreadStreaming}
      />
    )
  }

  return (
    <>
      <div className="px-4 pb-2 pt-4">
        <div className="flex items-center justify-between px-1 pb-2">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-faint)]">
            카탈로그
          </span>
          <span className="text-[10px] text-[var(--color-ink-ghost)]">
            이름 클릭 = 새 대화
          </span>
        </div>
        <Tabs tab={tab} onChange={setTab} workflowCount={orchestrations.length} agentCount={agents.length} />
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin pb-4">
        {tab === 'workflow' &&
          (orchestrations.length === 0 ? (
            <CatalogEmpty kind="workflow" />
          ) : (
            <ul>
              {orchestrations.map((o) =>
                renderGroup({
                  name: o.name,
                  kind: o.kind,
                  variant: 'workflow',
                  description: o.description,
                }),
              )}
            </ul>
          ))}
        {tab === 'agent' &&
          (agents.length === 0 ? (
            <CatalogEmpty kind="agent" />
          ) : (
            <ul>
              {agents.map((a) =>
                renderGroup({
                  name: a.name,
                  kind: a.kind,
                  variant: 'agent',
                  description: a.description,
                }),
              )}
            </ul>
          ))}

        {threadsLoading && orchestrations.length === 0 && agents.length === 0 && (
          <div className="px-5 py-3 text-[11.5px] text-[var(--color-ink-faint)]">
            불러오는 중…
          </div>
        )}
      </div>

      <div className="border-t border-[var(--color-line)] px-5 py-2.5">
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

function Tabs({
  tab,
  onChange,
  workflowCount,
  agentCount,
}: {
  tab: CatalogTab
  onChange: (t: CatalogTab) => void
  workflowCount: number
  agentCount: number
}) {
  return (
    <div
      role="tablist"
      className="flex items-center gap-1 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] p-0.5"
    >
      <TabButton active={tab === 'workflow'} count={workflowCount} onClick={() => onChange('workflow')}>
        워크플로우
      </TabButton>
      <TabButton active={tab === 'agent'} count={agentCount} onClick={() => onChange('agent')}>
        에이전트
      </TabButton>
    </div>
  )
}

function TabButton({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean
  count: number
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'flex-1 inline-flex items-center justify-center gap-1.5 rounded-[5px] px-2 py-1 text-[11.5px] font-semibold transition-colors duration-150',
        active
          ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-card'
          : 'text-[var(--color-ink-faint)] hover:text-[var(--color-ink-soft)]',
      )}
    >
      {children}
      <span
        className={cn(
          'font-mono text-[9.5px] tabular-nums',
          active ? 'text-[var(--color-ink-faint)]' : 'text-[var(--color-ink-ghost)]',
        )}
      >
        {count}
      </span>
    </button>
  )
}

function CatalogEmpty({ kind }: { kind: CatalogTab }) {
  const label = kind === 'workflow' ? '워크플로우' : '에이전트'
  return (
    <div className="mx-4 mt-2 rounded-md border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)]/50 px-3 py-3 text-[11px] text-[var(--color-ink-faint)]">
      등록된 {label}가 없습니다.
    </div>
  )
}

interface RunnableNode {
  name: string
  kind: 'agent' | 'supervisor' | 'orchestrator' | 'workflow'
  variant: 'workflow' | 'agent'
  description: string | null
}

function RunnableGroup({
  item,
  threads,
  expanded,
  active,
  streamingActive,
  threadId,
  onToggle,
  onSelectAgent,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
  isThreadStreaming,
}: {
  item: RunnableNode
  threads: ThreadSummary[]
  expanded: boolean
  active: boolean
  streamingActive: boolean
  threadId: string | null
  onToggle: () => void
  onSelectAgent: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
  isThreadStreaming?: (id: string) => boolean
}) {
  const Icon = runnableIcon(item.name, item.kind)
  const isWorkflow = item.variant === 'workflow'
  return (
    <li className="mb-0.5 last:mb-0">
      <div className="group/header relative flex items-center">
        {active && (
          <span
            aria-hidden="true"
            className="absolute left-2 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[var(--color-brand)]"
          />
        )}
        <button
          onClick={onSelectAgent}
          title={`${item.name} 로 새 대화 시작`}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2.5 rounded-md py-2 pl-6 pr-1.5 text-left',
            'transition-colors duration-100',
            'hover:bg-[var(--color-mute)]/60',
          )}
        >
          {/* 워크플로우: 채워진 brand 박스. 에이전트: 비워진 outline 박스. */}
          <span
            className={cn(
              'grid h-5 w-5 flex-shrink-0 place-items-center rounded',
              isWorkflow
                ? active
                  ? 'bg-[var(--color-brand)] text-white'
                  : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
                : active
                  ? 'border border-[var(--color-brand)] text-[var(--color-brand)] bg-white'
                  : 'border border-[var(--color-line-strong)] text-[var(--color-ink-soft)] bg-white',
            )}
          >
            <Icon className="h-3 w-3 stroke-[1.75]" />
          </span>
          <span
            className={cn(
              'break-keep min-w-0 flex-1 truncate text-[13px] font-bold tracking-tight',
              active ? 'text-[var(--color-ink)]' : 'text-[var(--color-ink)]',
            )}
          >
            {item.name}
          </span>
          {streamingActive && (
            <span
              title="응답 생성 중"
              className="inline-block h-1.5 w-1.5 flex-shrink-0 animate-pulse rounded-full bg-[var(--color-brand)]"
            />
          )}
          {threads.length > 0 && (
            <span className="font-mono text-[10px] tabular-nums text-[var(--color-ink-faint)]">
              {threads.length}
            </span>
          )}
          {item.description && <InfoPopover description={item.description} name={item.name} />}
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onToggle()
          }}
          className={cn(
            'mr-2 grid h-6 w-6 flex-shrink-0 place-items-center rounded',
            'text-[var(--color-ink-ghost)] transition-colors',
            'hover:bg-[var(--color-mute)] hover:text-[var(--color-ink-soft)]',
          )}
          aria-label={expanded ? '접기' : '펼치기'}
          title={expanded ? '접기' : '펼치기'}
        >
          <ChevronDown
            className={cn(
              'h-3 w-3 stroke-[2] transition-transform duration-150',
              !expanded && '-rotate-90',
            )}
          />
        </button>
      </div>

      {expanded && threads.length > 0 && (
        <ul className="mb-1.5 ml-[2.25rem] mt-0.5 space-y-0.5 border-l border-[var(--color-line)] pl-2">
          {threads.map((t) => (
            <ThreadRow
              key={t.id}
              info={t}
              active={t.id === threadId}
              streaming={isThreadStreaming?.(t.id) ?? false}
              onClick={() => onSelectThread(t.id)}
              onDelete={() => onDeleteThread(t.id)}
              onRename={(title) => onRenameThread(t.id, title)}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

function InfoPopover({ description, name }: { description: string; name: string }) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  // 위치 재계산 — 사이드바 우측 가장자리 옆에 사선처럼 붙여서 사이드바 클리핑 회피.
  // open 토글 + 윈도우 resize + 스크롤에 반응.
  const recompute = () => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const PANEL_W = 280
    const GAP = 8
    // 가능하면 트리거 우측 (사이드바 바깥 = 채팅 영역) 으로. viewport 끝 못 넘게 클램프.
    let left = rect.right + GAP
    if (left + PANEL_W > window.innerWidth - 8) {
      left = Math.max(8, rect.left - GAP - PANEL_W) // 자리가 없으면 좌측으로 뒤집기
    }
    const top = Math.max(8, rect.top - 4)
    setPos({ top, left })
  }

  useLayoutEffect(() => {
    if (!open) return
    recompute()
    const handler = () => recompute()
    window.addEventListener('resize', handler)
    window.addEventListener('scroll', handler, true) // capture: 사이드바 내부 스크롤도
    return () => {
      window.removeEventListener('resize', handler)
      window.removeEventListener('scroll', handler, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node
      if (
        triggerRef.current?.contains(t) ||
        panelRef.current?.contains(t)
      )
        return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <>
      <span
        ref={triggerRef}
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            setOpen((v) => !v)
          }
        }}
        title={description}
        aria-label={`${name} 설명 보기`}
        aria-expanded={open}
        className={cn(
          'grid h-4 w-4 cursor-pointer place-items-center rounded transition-colors',
          open
            ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
            : 'text-[var(--color-ink-ghost)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink-soft)]',
        )}
      >
        <Info className="h-3 w-3 stroke-[1.75]" />
      </span>
      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            onClick={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left, width: 280 }}
            className={cn(
              'fixed z-[60] rounded-lg border border-[var(--color-line)]',
              'bg-[var(--color-surface)] p-3 shadow-card-hover',
            )}
          >
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
              {name}
            </div>
            <div className="mt-1 break-keep text-[12px] leading-[1.55] text-[var(--color-ink)]">
              {description}
            </div>
          </div>,
          document.body,
        )}
    </>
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
          'group/row relative flex items-center gap-1.5 rounded py-1.5 pl-2 pr-2 text-left',
          'transition-colors duration-100',
          'hover:bg-[var(--color-mute)]/50',
        )}
      >
        <button
          onClick={onClick}
          onDoubleClick={(e) => {
            e.preventDefault()
            setEditing(true)
          }}
          className="min-w-0 flex-1 truncate text-left"
          title={info.first_message || info.title || '(제목 없음)'}
        >
          <span
            className={cn(
              'block truncate text-[12px] leading-tight',
              active
                ? 'font-semibold text-[var(--color-brand-deep)]'
                : 'text-[var(--color-ink-soft)] group-hover/row:text-[var(--color-ink)]',
            )}
          >
            {info.title || '(제목 없음)'}
          </span>
        </button>
        {streaming ? (
          <span
            title="응답 생성 중"
            className="inline-block h-1.5 w-1.5 flex-shrink-0 animate-pulse rounded-full bg-[var(--color-brand)]"
          />
        ) : (
          <span className="font-mono flex-shrink-0 text-[10px] text-[var(--color-ink-ghost)] group-hover/row:hidden">
            {relativeTime(info.updated_at)}
          </span>
        )}
        <div className="flex flex-shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100">
          <button
            aria-label="이름 변경"
            title="이름 변경"
            onClick={(e) => {
              e.stopPropagation()
              setEditing(true)
            }}
            className={cn(
              'grid h-4 w-4 place-items-center rounded',
              'text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
            )}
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
            className={cn(
              'grid h-4 w-4 place-items-center rounded',
              'text-[var(--color-ink-faint)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]',
            )}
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
