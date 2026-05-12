import { useEffect, useRef, useState } from 'react'
import { ExternalLink, KeyRound, LogOut, ShieldAlert, User } from 'lucide-react'
import { cn } from '@/lib/cn'
import { changeMyPassword } from '@/api/auth'
import { useAuth } from '@/hooks/useAuth'

/**
 * IconRail 하단의 사용자 메뉴 — 아바타 클릭 시 작은 popover 로 본인 정보 +
 * 비밀번호 변경 + 로그아웃 + (admin 일 때만) 관리자 콘솔 링크.
 */
export function UserMenu() {
  const { me, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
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

  if (!me) return null

  // 관리자 콘솔 URL — dev 환경에선 vite 별 포트 (5175), 운영에선 동일 host /admin 마운트.
  // 환경변수로 override 가능. 단순화: window.location.host 의 5173 → 5175 치환.
  const adminUrl =
    typeof window !== 'undefined' && window.location.hostname
      ? `http://${window.location.hostname}:5175/`
      : '/admin/'

  const initial = me.email.slice(0, 1).toUpperCase()

  return (
    <div ref={ref} className="relative pb-3">
      <button
        onClick={() => setOpen((v) => !v)}
        title={me.email}
        className={cn(
          'grid h-9 w-9 place-items-center rounded-full text-[12px] font-bold transition-colors',
          open
            ? 'bg-[var(--color-brand)] text-white'
            : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)] hover:bg-[var(--color-brand)] hover:text-white',
        )}
      >
        {initial}
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            'absolute bottom-0 left-[calc(100%+8px)] w-64 rounded-lg border border-[var(--color-line)]',
            'bg-[var(--color-surface)] p-2 shadow-card-hover z-50',
          )}
        >
          <div className="border-b border-[var(--color-line)] px-2 py-2">
            <div className="flex items-center gap-2">
              <User className="h-3 w-3 stroke-[1.75] text-[var(--color-ink-faint)]" />
              <span className="truncate text-[12px] font-bold text-[var(--color-ink)]">
                {me.email}
              </span>
            </div>
            <div className="font-mono mt-1 text-[10px] uppercase tracking-wider text-[var(--color-ink-faint)]">
              role: {me.role}
            </div>
          </div>
          <div className="py-1">
            {me.role === 'admin' && (
              <a
                href={adminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-brand-soft)] hover:text-[var(--color-brand-deep)]"
              >
                <ShieldAlert className="h-3 w-3 stroke-[1.75]" />
                관리자 콘솔
                <ExternalLink className="ml-auto h-3 w-3 stroke-[1.75] opacity-60" />
              </a>
            )}
            <button
              onClick={() => {
                setOpen(false)
                setPwOpen(true)
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
            >
              <KeyRound className="h-3 w-3 stroke-[1.75]" />
              비밀번호 변경
            </button>
            <button
              onClick={() => void logout()}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]"
            >
              <LogOut className="h-3 w-3 stroke-[1.75]" />
              로그아웃
            </button>
          </div>
        </div>
      )}
      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  )
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    setBusy(true)
    try {
      await changeMyPassword(current, next)
      setDone(true)
      window.setTimeout(onClose, 1200)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 px-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 shadow-card-hover"
      >
        <h2 className="mb-3 text-[14px] font-bold tracking-tight text-[var(--color-ink)]">
          비밀번호 변경
        </h2>
        <form onSubmit={submit} className="space-y-3">
          <Field
            label="현재 비밀번호"
            type="password"
            value={current}
            onChange={setCurrent}
            autoFocus
          />
          <Field label="새 비밀번호 (8자 이상)" type="password" value={next} onChange={setNext} />
          {err && (
            <p className="rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-2 py-1.5 text-[11.5px] text-[var(--color-stop)]">
              {err}
            </p>
          )}
          {done && (
            <p className="rounded-md border border-[var(--color-go)]/30 bg-[var(--color-go)]/10 px-2 py-1.5 text-[11.5px] text-[var(--color-go)]">
              변경 완료.
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)]"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={busy || !current || next.length < 8}
              className={cn(
                'rounded-md px-3 py-1.5 text-[12px] font-bold',
                busy || !current || next.length < 8
                  ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
                  : 'bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)]',
              )}
            >
              {busy ? '변경 중…' : '변경'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function Field({
  label,
  type,
  value,
  onChange,
  autoFocus,
}: {
  label: string
  type: string
  value: string
  onChange: (v: string) => void
  autoFocus?: boolean
}) {
  return (
    <label className="block">
      <span className="block pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoFocus={autoFocus}
        className={cn(
          'block w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5',
          'text-[13px] text-[var(--color-ink)] outline-none transition-colors',
          'focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20',
        )}
      />
    </label>
  )
}
