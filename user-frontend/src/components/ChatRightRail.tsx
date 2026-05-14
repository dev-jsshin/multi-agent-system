import { Plus } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { ThreadSummary } from '@/types'
import { RpaLivePreview } from './RpaLivePreview'
import { ThreadRow } from './ThreadRow'
import { TraceInspector } from './TraceInspector'

interface Props {
  runnable: string
  activeNode: string | null
  busy: boolean
  threads: ThreadSummary[]
  threadId: string | null
  isStreaming?: (id: string) => boolean
  /** true 면 상단 패널을 RPA 라이브 프리뷰 (CDP screencast) 로. category='rpa'
   *  에이전트 (현재 rpa_designer) 일 때만. 그래프 인스펙터는 LLM 의사결정용
   *  툴이라 RPA 디자이너엔 의미 없음 — 같은 자리에 사용자가 더 자주 보는
   *  브라우저 프리뷰를 노출. */
  livePreview?: boolean
  onNewChat: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
}

/**
 * 챗 우측 340px 통합 패널.
 *   상단 (flex-1) — 트레이스/그래프 인스펙터.
 *   하단 (h-[280px]) — 활성 runnable 의 최근 대화 + 새 대화 버튼.
 */
export function ChatRightRail({
  runnable,
  activeNode,
  busy,
  threads,
  threadId,
  isStreaming,
  livePreview,
  onNewChat,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
}: Props) {
  return (
    <aside className="flex h-full w-[340px] flex-shrink-0 flex-col border-l border-[var(--color-line)] bg-[var(--color-canvas)]">
      <div className="min-h-0 flex-1 overflow-hidden">
        {livePreview ? (
          <RpaLivePreview />
        ) : (
          <TraceInspector
            runnable={runnable}
            activeNode={activeNode}
            busy={busy}
            variant="embedded"
          />
        )}
      </div>
      <ThreadsPanel
        threads={threads}
        threadId={threadId}
        isStreaming={isStreaming}
        onNewChat={onNewChat}
        onSelectThread={onSelectThread}
        onDeleteThread={onDeleteThread}
        onRenameThread={onRenameThread}
      />
    </aside>
  )
}

function ThreadsPanel({
  threads,
  threadId,
  isStreaming,
  onNewChat,
  onSelectThread,
  onDeleteThread,
  onRenameThread,
}: {
  threads: ThreadSummary[]
  threadId: string | null
  isStreaming?: (id: string) => boolean
  onNewChat: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onRenameThread: (id: string, title: string) => void
}) {
  return (
    <section className="flex h-[280px] flex-shrink-0 flex-col border-t border-[var(--color-line)] bg-[var(--color-surface)]">
      <header className="flex flex-shrink-0 items-center justify-between gap-2 px-3 py-2">
        <span className="break-keep text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--color-ink-faint)]">
          최근 대화
          <span className="font-mono ml-1.5 tabular-nums text-[var(--color-ink-ghost)]">
            {threads.length}
          </span>
        </span>
        <button
          onClick={onNewChat}
          title="새 대화 시작 (⌘N)"
          className={cn(
            'inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] font-bold',
            'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]',
            'hover:bg-[var(--color-brand)] hover:text-white transition-colors',
          )}
        >
          <Plus className="h-2.5 w-2.5 stroke-[2.5]" />새 대화
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-1.5 pb-2">
        {threads.length === 0 ? (
          <p className="px-2 py-3 text-[11px] leading-relaxed text-[var(--color-ink-faint)]">
            아직 대화가 없습니다. 입력창에서 메시지를 보내보세요.
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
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
        )}
      </div>
    </section>
  )
}
