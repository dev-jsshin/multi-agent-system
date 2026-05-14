import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/cn'

type Status = 'connecting' | 'streaming' | 'idle' | 'error'

/**
 * RPA 디자이너 전용 우측 패널 — backend `/api/rpa/streams/current` 의 SSE 로
 * 사용자의 현재 활성 Playwright 세션을 CDP screencast 로 라이브 스트림.
 *
 * 한 프레임은 base64 인코딩된 JPEG (≈30KB). EventSource 메시지마다 `<img>` 의
 * src 를 `data:image/jpeg;base64,...` 로 교체. LLM 입력으로는 흘려보내지 않아
 * 토큰 비용 0 — 사용자 눈만을 위한 stream.
 */
export function RpaLivePreview() {
  const imgRef = useRef<HTMLImageElement | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const [paused, setPaused] = useState(false)

  // 한 번이라도 'idle' 이벤트를 받았으면 transport 자체는 정상. 이후 onerror
  // (reconnect 시도) 가 떠도 "연결 실패" 로 표시하지 않고 idle 그대로 유지.
  const sawIdleRef = useRef(false)

  useEffect(() => {
    if (paused) return
    let cancelled = false
    let es: EventSource | null = null

    const connect = () => {
      if (cancelled) return
      setStatus(sawIdleRef.current ? 'idle' : 'connecting')
      es = new EventSource('/api/rpa/streams/current')
      es.onmessage = (ev) => {
        if (cancelled || !imgRef.current) return
        // ev.data 는 base64 JPEG (헤더 없음). data URL 로 감싸 src 에.
        imgRef.current.src = `data:image/jpeg;base64,${ev.data}`
        setStatus('streaming')
      }
      es.addEventListener('idle', () => {
        sawIdleRef.current = true
        setStatus('idle')
      })
      es.addEventListener('error', () => {
        if (cancelled) return
        // backend 가 정상이면 EventSource 가 자동 재연결. 이미 idle 받은 적
        // 있으면 transport 는 살아있다는 뜻 → idle 로 표기. 첫 연결부터 실패면
        // error 로.
        setStatus(sawIdleRef.current ? 'idle' : 'error')
      })
    }

    connect()
    return () => {
      cancelled = true
      es?.close()
    }
  }, [paused])

  return (
    <div className="flex h-full flex-col bg-[var(--color-canvas)]">
      <header className="flex flex-shrink-0 items-center justify-between gap-2 border-b border-[var(--color-line)] px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="break-keep text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--color-ink-faint)]">
            라이브 프리뷰
          </span>
          <StatusBadge status={status} />
        </div>
        <button
          onClick={() => setPaused((p) => !p)}
          title={paused ? '스트림 재개' : '일시 정지 (대역폭 절약)'}
          className={cn(
            'inline-flex items-center gap-1 rounded px-1.5 py-0.5',
            'text-[10px] font-semibold',
            'text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink-soft)]',
          )}
        >
          {paused ? (
            <>
              <Eye className="h-2.5 w-2.5 stroke-[2]" />
              재개
            </>
          ) : (
            <>
              <EyeOff className="h-2.5 w-2.5 stroke-[2]" />
              정지
            </>
          )}
        </button>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden bg-black/90">
        <img
          ref={imgRef}
          alt="RPA 라이브 프리뷰"
          className="absolute inset-0 h-full w-full object-contain"
        />
        {status !== 'streaming' && (
          <div className="absolute inset-0 grid place-items-center bg-[var(--color-canvas)]">
            <Placeholder status={status} paused={paused} />
          </div>
        )}
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: Status }) {
  const cfg = {
    connecting: { dot: 'bg-[var(--color-warn)]', label: '연결 중' },
    streaming: { dot: 'bg-[var(--color-go)]', label: '재생 중' },
    idle: { dot: 'bg-[var(--color-ink-ghost)]', label: '대기 중' },
    error: { dot: 'bg-[var(--color-stop)]', label: '연결 실패' },
  }[status]
  return (
    <span className="inline-flex items-center gap-1 text-[10px] text-[var(--color-ink-faint)]">
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          cfg.dot,
          status === 'streaming' && 'animate-pulse',
        )}
      />
      {cfg.label}
    </span>
  )
}

function Placeholder({ status, paused }: { status: Status; paused: boolean }) {
  if (paused) {
    return (
      <p className="break-keep px-6 text-center text-[12.5px] text-[var(--color-ink-soft)]">
        스트림 일시 정지됨.
        <br />
        <span className="text-[var(--color-ink-faint)]">재개 버튼으로 다시 연결.</span>
      </p>
    )
  }
  if (status === 'idle') {
    return (
      <p className="break-keep px-6 text-center text-[12.5px] text-[var(--color-ink-soft)]">
        현재 동작 중인 자동화 세션이 없습니다.
      </p>
    )
  }
  if (status === 'error') {
    return (
      <p className="break-keep px-6 text-center text-[12.5px] text-[var(--color-stop)]">
        스트림 연결 실패.
        <br />
        <span className="text-[var(--color-ink-faint)]">
          잠시 후 다시 시도되거나, 페이지를 새로고침 해보세요.
        </span>
      </p>
    )
  }
  return (
    <p className="break-keep px-6 text-center text-[12.5px] text-[var(--color-ink-faint)]">
      연결 중…
    </p>
  )
}
