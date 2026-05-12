import { useEffect, useRef } from 'react'
import { Sparkles } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Message } from './Message'
import type { OrchestrationItem } from '@/lib/catalog'
import { runnableIcon, type RunnableKind } from '@/lib/runnable-icons'
import type { AgentInfo, ChatMessage } from '@/types'

interface MessageListProps {
  messages: ChatMessage[]
  agent: string | null
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  onSelectAgent: (name: string) => void
  onPromptClick: (prompt: string) => void
}

// 에이전트별 quick-start prompts. 향후 agents/<name>/config.yaml 의
// example_prompts 필드로 옮기면 데이터-driven 으로 확장 가능 — 지금은 인라인 맵.
const PROMPTS_BY_AGENT: Record<string, string[]> = {
  workspace_assistant: [
    '내일 오후 4시에 30분 회의 잡아줘',
    '6개월 안 건든 내 PDF 보여줘',
    '이번 주 일정 정리해줘',
  ],
  scheduler: [
    '내일 오후 4시에 30분 회의 잡아줘',
    '이번 주 일정 보여줘',
    '회의실 비어있는 시간 찾아줘',
  ],
  drive_keeper: [
    '6개월 안 건든 내 파일 보여줘',
    '공유드라이브 목록 보여줘',
    '휴지통에 뭐 있어?',
  ],
}

export function MessageList({
  messages,
  agent,
  agents,
  orchestrations,
  onPromptClick,
}: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  if (messages.length === 0) {
    return (
      <Empty
        agent={agent}
        agents={agents}
        orchestrations={orchestrations}
        onPromptClick={onPromptClick}
      />
    )
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-8 space-y-7">
      {messages.map((m) => (
        <Message key={m.id} msg={m} />
      ))}
      <div ref={endRef} className="h-1" />
    </div>
  )
}

function Empty({
  agent,
  agents,
  orchestrations,
  onPromptClick,
}: {
  agent: string | null
  agents: AgentInfo[]
  orchestrations: OrchestrationItem[]
  onPromptClick: (p: string) => void
}) {
  const greeting = useGreeting()
  const prompts = (agent && PROMPTS_BY_AGENT[agent]) || []

  // 현재 선택된 runnable 의 metadata — 인사 옆에 어떤 도구로 시작할지 보여줌.
  const currentAgent = agent ? agents.find((a) => a.name === agent) : null
  const currentOrch = agent ? orchestrations.find((o) => o.name === agent) : null
  const currentName = currentAgent?.name ?? currentOrch?.name ?? agent
  const currentDesc = currentAgent?.description ?? currentOrch?.description ?? null
  const currentKind: RunnableKind | null =
    currentAgent?.kind ?? currentOrch?.kind ?? null
  const Icon = currentName && currentKind ? runnableIcon(currentName, currentKind) : null

  return (
    <div className="relative h-full w-full">
      <div className="hero-glow" aria-hidden="true" />
      <div className="relative mx-auto flex h-full w-full max-w-3xl flex-col justify-center gap-7 px-6 py-12">
        <header className="space-y-3">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full',
              'border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1',
              'text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-ink)]',
              'shadow-card',
            )}
          >
            <Sparkles className="h-3 w-3 stroke-[2.25] text-[var(--color-brand)]" />
            새 대화
          </span>
          <h1 className="break-keep text-[30px] font-bold leading-[1.1] tracking-[-0.018em] text-[var(--color-ink)]">
            {greeting}
            <span className="text-[var(--color-brand)]">.</span>
          </h1>
          {currentName && Icon && (
            <div className="flex items-start gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 shadow-card">
              <div className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
                <Icon className="h-4 w-4 stroke-[1.75]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
                  {currentName}
                </div>
                <p
                  className="break-keep mt-0.5 text-[12px] leading-[1.55] text-[var(--color-ink-soft)]"
                  title={currentDesc ?? ''}
                >
                  {currentDesc ?? '왼쪽 카탈로그에서 다른 워크플로우/에이전트를 선택할 수 있어요.'}
                </p>
              </div>
            </div>
          )}
        </header>

        {prompts.length > 0 && (
          <section className="space-y-2.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-faint)]">
              예시로 시작
            </div>
            <div className="flex flex-wrap gap-2 stagger">
              {prompts.map((p) => (
                <button
                  key={p}
                  onClick={() => onPromptClick(p)}
                  className={cn(
                    'break-keep rounded-full border border-[var(--color-line)]',
                    'bg-[var(--color-surface)] px-3 py-1.5 text-[12px] text-[var(--color-ink-soft)]',
                    'shadow-card transition-all duration-150',
                    'hover:-translate-y-0.5 hover:border-[var(--color-brand)]/45 hover:text-[var(--color-ink)] hover:shadow-card-hover',
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function useGreeting(): string {
  const h = new Date().getHours()
  if (h < 5) return '밤이 깊었네요'
  if (h < 12) return '좋은 아침이에요'
  if (h < 18) return '좋은 오후예요'
  return '좋은 저녁이에요'
}
