import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Search, Sparkles, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { OrchestrationItem } from '@/lib/catalog'
import { runnableIcon } from '@/lib/runnable-icons'
import type { AgentInfo, ThreadSummary } from '@/types'
import { ThreadRow } from './ThreadRow'

type Kind = 'agent' | 'supervisor' | 'orchestrator' | 'workflow'

interface CatalogItem {
  name: string
  kind: Kind
  description: string | null
}

interface Props {
  anchor: HTMLElement | null
  activeName: string | null
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  threads: ThreadSummary[]
  threadId: string | null
  isStreaming?: (id: string) => boolean
  onSelectAgent: (name: string) => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
  onClose: () => void
}

/**
 * 챗 헤더에서 "변경" 버튼을 누르면 열리는 카탈로그 드로어.
 *   - 상단 검색 → 이름/설명 필터.
 *   - 그룹별 (워크플로우 / 에이전트) 리스트.
 *   - 행 body 클릭 = 그 runnable 로 새 대화 시작 + popover 닫힘.
 *   - 행의 카운트 칩 클릭 = 인라인 아코디언으로 그 runnable 의 최근 대화 노출.
 */
export function CatalogPopover({
  anchor,
  activeName,
  agents,
  orchestrations,
  threads,
  threadId,
  isStreaming,
  onSelectAgent,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
  onClose,
}: Props) {
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null)
  const [query, setQuery] = useState('')
  const [expandedName, setExpandedName] = useState<string | null>(null)

  useLayoutEffect(() => {
    if (!anchor) return
    const compute = () => {
      const r = anchor.getBoundingClientRect()
      const width = 460
      const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8))
      setPos({ top: r.bottom + 6, left, width })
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

  const groups: Array<{ label: string; items: CatalogItem[] }> = useMemo(() => {
    const q = query.trim().toLowerCase()
    const match = (it: CatalogItem) =>
      !q ||
      it.name.toLowerCase().includes(q) ||
      (it.description ?? '').toLowerCase().includes(q)
    return [
      {
        label: '워크플로우',
        items: orchestrations
          .map((o) => ({ name: o.name, kind: o.kind, description: o.description }))
          .filter(match),
      },
      {
        label: '에이전트',
        items: agents
          .map((a) => ({ name: a.name, kind: a.kind, description: a.description }))
          .filter(match),
      },
    ]
  }, [agents, orchestrations, query])

  const total = groups.reduce((acc, g) => acc + g.items.length, 0)

  if (!pos) return null

  return createPortal(
    <div
      ref={popRef}
      role="dialog"
      style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, zIndex: 60 }}
      className="flex max-h-[70vh] flex-col overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card-hover"
    >
      <header className="flex flex-shrink-0 items-center gap-2 border-b border-[var(--color-line)] px-3 py-2.5">
        <Search className="h-3.5 w-3.5 flex-shrink-0 stroke-[1.75] text-[var(--color-ink-faint)]" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="이름 또는 설명 검색"
          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-ghost)]"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            aria-label="검색 지우기"
            className="grid h-5 w-5 place-items-center rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
          >
            <X className="h-3 w-3 stroke-[1.75]" />
          </button>
        )}
        <span className="font-mono text-[10px] tabular-nums text-[var(--color-ink-ghost)]">
          {total}
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        {total === 0 ? (
          <p className="px-3 py-6 text-center text-[11.5px] text-[var(--color-ink-faint)]">
            일치하는 runnable 이 없습니다.
          </p>
        ) : (
          groups.map(
            (g) =>
              g.items.length > 0 && (
                <section key={g.label} className="py-1">
                  <div className="break-keep px-3 py-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-[var(--color-ink-faint)]">
                    {g.label}
                    <span className="font-mono ml-1.5 tabular-nums text-[var(--color-ink-ghost)]">
                      {g.items.length}
                    </span>
                  </div>
                  <ul className="flex flex-col">
                    {g.items.map((it) => (
                      <CatalogRow
                        key={it.name}
                        item={it}
                        active={it.name === activeName}
                        expanded={expandedName === it.name}
                        threads={threads.filter((t) => t.agent === it.name)}
                        threadId={threadId}
                        isStreaming={isStreaming}
                        onSelect={() => {
                          onSelectAgent(it.name)
                          onClose()
                        }}
                        onToggle={() =>
                          setExpandedName((cur) => (cur === it.name ? null : it.name))
                        }
                        onSelectThread={(id) => {
                          onSelectThread(id)
                          onClose()
                        }}
                        onDeleteThread={onDeleteThread}
                        onRenameThread={onRenameThread}
                      />
                    ))}
                  </ul>
                </section>
              ),
          )
        )}
      </div>
    </div>,
    document.body,
  )
}

function CatalogRow({
  item,
  active,
  expanded,
  threads,
  threadId,
  isStreaming,
  onSelect,
  onToggle,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
}: {
  item: CatalogItem
  active: boolean
  expanded: boolean
  threads: ThreadSummary[]
  threadId: string | null
  isStreaming?: (id: string) => boolean
  onSelect: () => void
  onToggle: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
}) {
  const Icon = runnableIcon(item.name, item.kind)
  const count = threads.length
  return (
    <li>
      <div
        className={cn(
          'group/row relative flex items-center gap-2 px-3 py-2 transition-colors',
          active ? 'bg-[var(--color-brand-soft)]/40' : 'hover:bg-[var(--color-mute)]/50',
        )}
      >
        {active && (
          <span className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-r-sm bg-[var(--color-brand)]" />
        )}
        <button
          onClick={onSelect}
          title={item.description ? `${item.name} — ${item.description}` : item.name}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span
            className={cn(
              'grid h-7 w-7 flex-shrink-0 place-items-center rounded-md',
              active
                ? 'bg-[var(--color-brand)] text-white'
                : 'bg-[var(--color-mute-2)] text-[var(--color-ink-soft)] group-hover/row:bg-[var(--color-brand-soft)] group-hover/row:text-[var(--color-brand-deep)]',
            )}
          >
            <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-1.5">
              <span
                className={cn(
                  'break-keep truncate text-[12.5px] font-bold tracking-tight',
                  active ? 'text-[var(--color-brand-deep)]' : 'text-[var(--color-ink)]',
                )}
              >
                {item.name}
              </span>
            </span>
            <span
              className={cn(
                'break-keep mt-0.5 line-clamp-1 text-[10.5px] leading-tight',
                active ? 'text-[var(--color-brand-ink)]' : 'text-[var(--color-ink-faint)]',
              )}
            >
              {item.description || '설명 없음'}
            </span>
          </span>
          <span
            className={cn(
              'flex-shrink-0 hidden items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold opacity-0 transition-opacity group-hover/row:flex group-hover/row:opacity-100',
              active
                ? 'bg-[var(--color-brand)] text-white'
                : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]',
            )}
          >
            <Sparkles className="h-2.5 w-2.5 stroke-[2.25]" />새 대화
          </span>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            if (count === 0) return
            onToggle()
          }}
          disabled={count === 0}
          title={count === 0 ? '대화 이력 없음' : `대화 이력 ${count}건`}
          className={cn(
            'inline-flex flex-shrink-0 items-center gap-0.5 rounded-md border px-1.5 py-1 text-[10px] transition-colors',
            count === 0
              ? 'cursor-default border-transparent text-[var(--color-ink-ghost)]'
              : expanded
                ? 'border-[var(--color-brand)]/30 bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
          )}
        >
          <span className="font-mono font-bold tabular-nums">{count}</span>
          {count > 0 && (
            <ChevronDown
              className={cn(
                'h-2.5 w-2.5 stroke-[2] transition-transform',
                expanded && 'rotate-180',
              )}
            />
          )}
        </button>
      </div>

      {expanded && count > 0 && (
        <div className="border-b border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 pb-1.5">
          <ul className="flex flex-col gap-0.5 px-1.5">
            {threads.map((t) => (
              <ThreadRow
                key={t.id}
                info={t}
                active={t.id === threadId}
                streaming={isStreaming?.(t.id) ?? false}
                onClick={() => onSelectThread(t.id)}
                onDelete={() => onDeleteThread(t.id)}
                onRename={(title) => onRenameThread(t.id, title)}
              />
            ))}
          </ul>
        </div>
      )}
    </li>
  )
}
