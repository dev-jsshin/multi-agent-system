import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  HardDrive,
  Link2Off,
  Mail,
  RefreshCw,
} from 'lucide-react'
import {
  disconnectGws,
  listGwsStatus,
  startGwsOAuth,
  type GWSServiceKey,
  type GWSServiceStatus,
} from '@/api/gws'
import { PageHeader, PageShell } from '@/components/section-controls'
import { cn } from '@/lib/cn'

const ICONS: Record<GWSServiceKey, React.ComponentType<{ className?: string }>> = {
  mail: Mail,
  calendar: Calendar,
  drive: HardDrive,
  booking: CalendarClock,
}

const HINTS: Record<GWSServiceKey, string> = {
  mail: '메일 핸들러 에이전트가 본인 Gmail 에 접근해 검색·전송·라벨링 등을 수행합니다.',
  calendar: '캘린더 에이전트가 본인 Google Calendar 에 일정 조회·등록·수정합니다.',
  drive: 'Drive 키퍼 에이전트가 본인 Google Drive 의 파일 메타/내용에 접근합니다.',
  booking: '회의실 예약 에이전트가 본인 캘린더 + 회사 회의실 리소스 카탈로그에 접근합니다.',
}

/**
 * 인증 센터 — provider 별 OAuth 동의를 관리하는 곳.
 * 현재 지원: Google Workspace (mail / calendar / drive / booking).
 * 추후: Microsoft 365, Slack, Notion 등이 같은 provider 레벨에서 추가될 수 있다.
 */
export function AuthCenterSection() {
  const [services, setServices] = useState<GWSServiceStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<GWSServiceKey | null>(null)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [providerExpanded, setProviderExpanded] = useState<'google' | null>('google')
  const location = useLocation()
  const navigate = useNavigate()

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setServices(await listGwsStatus())
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const connected = params.get('connected')
    const err = params.get('error')
    const detail = params.get('detail')
    if (!connected && !err) return
    if (connected) setNotice({ kind: 'ok', text: `${connected} 연결 완료.` })
    if (err) setNotice({ kind: 'err', text: `연결 실패: ${err}${detail ? ` — ${detail}` : ''}` })
    navigate(location.pathname, { replace: true })
    void refresh()
  }, [location, navigate, refresh])

  const onConnect = async (key: GWSServiceKey) => {
    setBusyKey(key)
    try {
      const url = await startGwsOAuth(key)
      window.location.href = url
    } catch (e) {
      setNotice({ kind: 'err', text: (e as Error).message })
      setBusyKey(null)
    }
  }

  const onDisconnect = async (key: GWSServiceKey) => {
    if (!window.confirm(`${key} 연결을 해제할까요? 이 서비스를 사용하는 에이전트가 즉시 동작을 멈춥니다.`)) return
    setBusyKey(key)
    try {
      await disconnectGws(key)
      await refresh()
      setNotice({ kind: 'ok', text: `${key} 연결 해제 완료.` })
    } catch (e) {
      setNotice({ kind: 'err', text: (e as Error).message })
    } finally {
      setBusyKey(null)
    }
  }

  const googleStats = useMemo(() => {
    const connected = services.filter((s) => s.connected).length
    return { connected, total: services.length }
  }, [services])

  return (
    <PageShell>
      <PageHeader
        title="인증 센터"
        subtitle="외부 서비스 (Google Workspace 등) 에 본인 계정으로 OAuth 동의를 진행하는 곳입니다. 발급된 토큰은 본인 계정에만 묶이며 다른 사용자와 공유되지 않습니다."
      />

      {notice && (
        <div
          className={cn(
            'mt-3 flex items-center gap-2 rounded-md border px-3 py-2 text-[11.5px]',
            notice.kind === 'ok'
              ? 'border-[var(--color-go)]/30 bg-[var(--color-go)]/10 text-[var(--color-go)]'
              : 'border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] text-[var(--color-stop)]',
          )}
        >
          {notice.kind === 'ok' ? (
            <CheckCircle2 className="h-3.5 w-3.5 stroke-[1.75]" />
          ) : (
            <CircleAlert className="h-3.5 w-3.5 stroke-[1.75]" />
          )}
          {notice.text}
        </div>
      )}

      {error && (
        <p className="mt-3 break-keep rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-2.5 py-1.5 text-[11.5px] text-[var(--color-stop)]">
          {error}
        </p>
      )}

      <div className="mt-5 space-y-3">
        <ProviderCard
          name="Google Workspace"
          logo={<GoogleLogo />}
          stats={`${googleStats.connected} / ${googleStats.total} 연결됨`}
          expanded={providerExpanded === 'google'}
          onToggle={() => setProviderExpanded((cur) => (cur === 'google' ? null : 'google'))}
        >
          {loading ? (
            <p className="px-4 py-3 text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
          ) : (
            <ul>
              {services.map((s) => (
                <ServiceRow
                  key={s.key}
                  info={s}
                  busy={busyKey === s.key}
                  onConnect={() => onConnect(s.key)}
                  onDisconnect={() => onDisconnect(s.key)}
                />
              ))}
            </ul>
          )}
        </ProviderCard>

        {/* 추후 추가 provider 자리. */}
        <p className="break-keep px-1 text-[10.5px] text-[var(--color-ink-faint)]">
          다른 provider (Microsoft 365, Slack, Notion 등) 는 추후 추가될 예정입니다.
        </p>
      </div>
    </PageShell>
  )
}

function ProviderCard({
  name,
  logo,
  stats,
  expanded,
  onToggle,
  children,
}: {
  name: string
  logo: React.ReactNode
  stats: string
  expanded: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
      <button
        onClick={onToggle}
        className={cn(
          'flex w-full items-center gap-3 px-5 py-4 text-left transition-colors',
          'hover:bg-[var(--color-mute)]/50',
        )}
      >
        <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-lg bg-[var(--color-surface)] shadow-card">
          {logo}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-keep text-[14px] font-bold tracking-tight text-[var(--color-ink)]">
            {name}
          </span>
          <span className="font-mono mt-0.5 block text-[10.5px] tracking-wide text-[var(--color-ink-faint)]">
            {stats}
          </span>
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 stroke-[1.75] text-[var(--color-ink-faint)] transition-transform',
            expanded && 'rotate-180',
          )}
        />
      </button>
      {expanded && (
        <div className="border-t border-[var(--color-line)] bg-[var(--color-canvas)]">{children}</div>
      )}
    </section>
  )
}

function ServiceRow({
  info,
  busy,
  onConnect,
  onDisconnect,
}: {
  info: GWSServiceStatus
  busy: boolean
  onConnect: () => void
  onDisconnect: () => void
}) {
  const Icon = ICONS[info.key] ?? Mail
  const expiresAt = info.expires_at
    ? new Date(info.expires_at * 1000).toLocaleString('ko-KR')
    : null

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 border-t border-[var(--color-line)] px-5 py-3.5 first:border-t-0">
      <div
        className={cn(
          'grid h-9 w-9 place-items-center rounded-lg',
          info.connected
            ? 'bg-[var(--color-brand)] text-white shadow-brand-glow'
            : 'bg-[var(--color-mute)] text-[var(--color-ink-faint)]',
        )}
      >
        <Icon className="h-4 w-4 stroke-[1.75]" />
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h3 className="break-keep truncate text-[12.5px] font-bold tracking-tight text-[var(--color-ink)]">
            {info.label}
          </h3>
          <StatusBadge connected={info.connected} />
          <span className="font-mono text-[10px] text-[var(--color-ink-ghost)]">{info.key}</span>
        </div>
        <p className="break-keep mt-1 line-clamp-2 text-[11.5px] leading-snug text-[var(--color-ink-soft)]">
          {HINTS[info.key] ?? ''}
        </p>
        <p className="font-mono break-all mt-1 text-[10px] text-[var(--color-ink-faint)]">
          {info.scopes.join(' · ')}
        </p>
        {expiresAt && (
          <p className="font-mono mt-0.5 text-[10px] text-[var(--color-ink-faint)]">
            access_token expires: {expiresAt}
          </p>
        )}
      </div>

      <div className="flex flex-shrink-0 items-center gap-2">
        {info.connected ? (
          <>
            <button
              onClick={onConnect}
              disabled={busy}
              title="재인증 (스코프 갱신 등)"
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11.5px] font-semibold',
                'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]',
                'hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
                busy && 'cursor-not-allowed opacity-60',
              )}
            >
              <RefreshCw className={cn('h-3 w-3 stroke-[1.75]', busy && 'animate-spin')} />
              재인증
            </button>
            <button
              onClick={onDisconnect}
              disabled={busy}
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11.5px] font-semibold',
                'border-[var(--color-stop)]/30 text-[var(--color-stop)] hover:bg-[var(--color-stop-soft)]',
                busy && 'cursor-not-allowed opacity-60',
              )}
            >
              <Link2Off className="h-3 w-3 stroke-[1.75]" />
              해제
            </button>
          </>
        ) : (
          <button
            onClick={onConnect}
            disabled={busy}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-2.5 py-1.5 text-[11.5px] font-bold text-white shadow-brand-glow',
              'hover:bg-[var(--color-brand-hover)] transition-colors',
              busy && 'cursor-not-allowed opacity-60',
            )}
          >
            {busy ? <RefreshCw className="h-3 w-3 animate-spin stroke-[1.75]" /> : <CheckCircle2 className="h-3 w-3 stroke-[1.75]" />}
            연결
          </button>
        )}
      </div>
    </li>
  )
}

function StatusBadge({ connected }: { connected: boolean }) {
  return (
    <span
      className={cn(
        'rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider',
        connected
          ? 'bg-[var(--color-go)]/15 text-[var(--color-go)]'
          : 'bg-[var(--color-mute)] text-[var(--color-ink-faint)]',
      )}
    >
      {connected ? '연결됨' : '미연결'}
    </span>
  )
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M43.6 22.5H42V22H24v8h11.3c-1.6 4.7-6 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C33.5 7.1 29 5 24 5 13.5 5 5 13.5 5 24s8.5 19 19 19c10.5 0 18.6-7.7 18.6-19 0-1.3-.1-2.4-.3-3.5z"
      />
      <path
        fill="#34A853"
        d="M6.3 14.6 12.8 19c1.8-4.4 6-7.5 11.2-7.5 3.1 0 5.9 1.2 8 3l5.7-5.7C33.5 5.1 29 3 24 3 16.3 3 9.7 7.7 6.3 14.6z"
      />
      <path
        fill="#FBBC05"
        d="M24 43c5 0 9.4-1.9 12.7-5l-5.9-5c-1.9 1.3-4.3 2-6.8 2-5.2 0-9.6-3.3-11.2-8L6.5 31C9.7 38 16.3 43 24 43z"
      />
      <path
        fill="#EA4335"
        d="M43.6 22.5H42V22H24v8h11.3c-.8 2.3-2.2 4.2-4.1 5.5l5.9 5c.4-.4 6.5-4.7 6.5-14 0-1.3-.1-2.4-.3-3.5z"
      />
    </svg>
  )
}
