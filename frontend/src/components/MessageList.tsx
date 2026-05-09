import { useEffect, useRef } from 'react'
import { Code2, Lightbulb, MessageSquare, Sparkles } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Message } from './Message'
import type { ChatMessage } from '@/types'

interface MessageListProps {
  messages: ChatMessage[]
  agent: string | null
  onPromptClick: (prompt: string) => void
}

const examplePrompts = [
  {
    icon: MessageSquare,
    title: '이름 브레인스토밍',
    text: '에이전트 워크플로우를 시각화하는 SaaS 제품의 고유한 이름 10개를 함께 브레인스토밍해줘.',
  },
  {
    icon: Code2,
    title: '함수 작성',
    text: 'fetch 응답에서 SSE 스트림을 파싱하고 이벤트를 yield하는 Python async generator 함수를 작성해줘.',
  },
  {
    icon: Lightbulb,
    title: '개념 설명',
    text: 'LangGraph 상태 머신을 설명해줘. 파이썬 기본은 알지만 그래프 런타임을 다뤄본 적은 없어.',
  },
  {
    icon: Sparkles,
    title: '메모리 테스트',
    text: '내 이름은 알렉스고 에이전트 플랫폼을 만들고 있어. 기억해둬 — 다음 메시지에서 퀴즈 낼게.',
  },
] as const

export function MessageList({ messages, agent, onPromptClick }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  if (messages.length === 0) {
    return <Empty agent={agent} onPromptClick={onPromptClick} />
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
  onPromptClick,
}: {
  agent: string | null
  onPromptClick: (p: string) => void
}) {
  const greeting = useGreeting()
  return (
    <div className="relative h-full w-full">
      <div className="hero-glow" aria-hidden="true" />
      <div className="relative mx-auto flex h-full w-full max-w-3xl flex-col items-start justify-center gap-9 px-6 py-12">
        <div className="space-y-3">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full',
              'border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1',
              'text-[11px] font-semibold text-[var(--color-brand-ink)]',
              'shadow-card',
            )}
          >
            <Sparkles className="h-3 w-3 stroke-[2.25] text-[var(--color-brand)]" />
            준비됐습니다
          </span>
          <h1 className="break-keep text-[42px] font-bold leading-[1.08] tracking-[-0.022em] text-[var(--color-ink)]">
            {greeting}
            <span className="text-[var(--color-brand)]">.</span>
          </h1>
          <p className="break-keep max-w-lg text-[14.5px] leading-[1.65] text-[var(--color-ink-soft)]">
            <span className="font-semibold text-[var(--color-ink)]">{agent ?? '—'}</span>
            {' '}와 대화 중입니다. 멀티턴 컨텍스트는 프로세스 메모리에 보관되며 현재 스레드에 묶입니다.
          </p>
        </div>

        <div className="grid w-full max-w-2xl grid-cols-1 gap-2.5 stagger sm:grid-cols-2">
          {examplePrompts.map((p) => (
            <button
              key={p.title}
              onClick={() => onPromptClick(p.text)}
              className={cn(
                'group flex items-start gap-3 rounded-lg border border-[var(--color-line)]',
                'bg-[var(--color-surface)] p-3.5 text-left shadow-card',
                'transition-all duration-150',
                'hover:-translate-y-0.5 hover:border-[var(--color-brand)]/50 hover:shadow-card-hover',
              )}
            >
              <div
                className={cn(
                  'grid h-8 w-8 flex-shrink-0 place-items-center rounded-md',
                  'bg-[var(--color-brand-soft)] text-[var(--color-brand)]',
                  'transition-colors duration-150',
                  'group-hover:bg-[var(--color-brand)] group-hover:text-white',
                )}
              >
                <p.icon className="h-3.5 w-3.5 stroke-[1.75]" />
              </div>
              <div className="min-w-0">
                <div className="break-keep text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
                  {p.title}
                </div>
                <div className="break-keep mt-0.5 line-clamp-2 text-[12px] leading-[1.55] text-[var(--color-ink-faint)]">
                  {p.text}
                </div>
              </div>
            </button>
          ))}
        </div>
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
