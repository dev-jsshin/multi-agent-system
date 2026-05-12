import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Check, LogIn, ShieldAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { APP_NAME } from '@/lib/config'
import { useAuth } from '@/hooks/useAuth'

const SAVED_EMAIL_KEY = 'saved-email'

export function LoginSection() {
  const { me, login, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [remember, setRemember] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const loc = useLocation()
  const next = (loc.state as { from?: string } | null)?.from || '/'

  // 저장된 이메일 prefill (마운트 1회).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SAVED_EMAIL_KEY)
      if (saved) {
        setEmail(saved)
        setRemember(true)
      }
    } catch {
      /* incognito 등 */
    }
  }, [])

  if (loading) return null
  if (me) return <Navigate to={next} replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const trimmed = email.trim()
      await login(trimmed, pw)
      try {
        if (remember) localStorage.setItem(SAVED_EMAIL_KEY, trimmed)
        else localStorage.removeItem(SAVED_EMAIL_KEY)
      } catch {
        /* noop */
      }
      navigate(next, { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <LoginShell subtitle="사용자 콘솔">
      <LoginForm
        email={email}
        setEmail={setEmail}
        pw={pw}
        setPw={setPw}
        remember={remember}
        setRemember={setRemember}
        submitting={submitting}
        error={error}
        onSubmit={submit}
      />
    </LoginShell>
  )
}

// ─────────── shared blocks ─────────── //
// 두 앱이 같은 디자인이라 한 파일에 LoginShell + LoginForm 을 같이 두고
// 다른 앱 (admin) 은 이 모듈을 import 안 하므로 같은 컴포넌트를 자기 쪽에 복사.

export function LoginShell({
  subtitle,
  children,
}: {
  subtitle: string
  children: React.ReactNode
}) {
  return (
    <div className="relative grid min-h-screen w-full place-items-center overflow-hidden bg-[var(--color-canvas)] px-4">
      <BackgroundDecor />
      <div className="relative w-full max-w-sm">
        <header className="mb-6 flex items-center gap-3">
          <BrandMark />
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[var(--color-ink-faint)]">
              {subtitle}
            </div>
            <h1 className="break-keep text-[18px] font-bold tracking-tight text-[var(--color-ink)]">
              {APP_NAME}
            </h1>
          </div>
        </header>
        {children}
        <p className="mt-4 text-center text-[10.5px] text-[var(--color-ink-ghost)]">
          © {new Date().getFullYear()} {APP_NAME}
        </p>
      </div>
    </div>
  )
}

export function LoginForm({
  email,
  setEmail,
  pw,
  setPw,
  remember,
  setRemember,
  submitting,
  error,
  onSubmit,
}: {
  email: string
  setEmail: (v: string) => void
  pw: string
  setPw: (v: string) => void
  remember: boolean
  setRemember: (v: boolean) => void
  submitting: boolean
  error: string | null
  onSubmit: (e: React.FormEvent) => void
}) {
  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 shadow-card-hover"
    >
      <Field
        label="이메일"
        type="email"
        value={email}
        onChange={setEmail}
        autoFocus
        autoComplete="email"
        placeholder="you@company.com"
      />
      <Field
        label="비밀번호"
        type="password"
        value={pw}
        onChange={setPw}
        autoComplete="current-password"
        placeholder="••••••••"
      />
      <RememberCheckbox checked={remember} onChange={setRemember} />
      {error && (
        <div className="flex items-start gap-2 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-2.5 py-2 text-[11.5px] text-[var(--color-stop)]">
          <ShieldAlert className="mt-0.5 h-3 w-3 flex-shrink-0 stroke-[1.75]" />
          <span className="break-keep">{error}</span>
        </div>
      )}
      <button
        type="submit"
        disabled={submitting || !email || !pw}
        className={cn(
          'inline-flex w-full items-center justify-center gap-2 rounded-md px-3 py-2.5 text-[13px] font-bold',
          'transition-all duration-150',
          submitting || !email || !pw
            ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
            : 'bg-[var(--color-brand)] text-white shadow-brand-glow hover:-translate-y-0.5 hover:bg-[var(--color-brand-hover)]',
        )}
      >
        <LogIn className="h-3.5 w-3.5 stroke-[1.75]" />
        {submitting ? '로그인 중…' : '로그인'}
      </button>
    </form>
  )
}

function Field({
  label,
  type,
  value,
  onChange,
  ...rest
}: {
  label: string
  type: string
  value: string
  onChange: (v: string) => void
  autoFocus?: boolean
  autoComplete?: string
  placeholder?: string
}) {
  return (
    <label className="block">
      <span className="block pb-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-faint)]">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
        className={cn(
          'block w-full rounded-md border border-[var(--color-line)] bg-white px-3 py-2',
          'text-[13.5px] text-[var(--color-ink)] outline-none transition-colors',
          'placeholder:text-[var(--color-ink-ghost)]',
          'focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20',
        )}
      />
    </label>
  )
}

function RememberCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 select-none pt-0.5">
      <span
        role="checkbox"
        aria-checked={checked}
        tabIndex={0}
        onClick={() => onChange(!checked)}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            onChange(!checked)
          }
        }}
        className={cn(
          'grid h-4 w-4 flex-shrink-0 place-items-center rounded border transition-colors',
          checked
            ? 'border-[var(--color-brand)] bg-[var(--color-brand)] text-white'
            : 'border-[var(--color-line-strong)] bg-white text-transparent hover:border-[var(--color-brand)]/50',
        )}
      >
        <Check className="h-3 w-3 stroke-[2.5]" />
      </span>
      <span className="text-[12px] font-semibold text-[var(--color-ink-soft)]">이메일 기억하기</span>
    </label>
  )
}

function BrandMark() {
  return (
    <div
      aria-hidden="true"
      className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl bg-[var(--color-brand)] text-white shadow-brand-glow"
    >
      <svg width="20" height="20" viewBox="0 0 16 16" fill="none">
        <path
          d="M3 12 V 5 L 8 10 L 13 5 V 12"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
}

function BackgroundDecor() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -right-20 h-[420px] w-[420px] rounded-full"
        style={{
          background:
            'radial-gradient(closest-side, var(--color-brand-soft) 0%, transparent 70%)',
          opacity: 0.7,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -left-24 h-[440px] w-[440px] rounded-full"
        style={{
          background:
            'radial-gradient(closest-side, var(--color-brand-soft) 0%, transparent 70%)',
          opacity: 0.5,
        }}
      />
    </>
  )
}
