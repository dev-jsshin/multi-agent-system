import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { LogIn, ShieldAlert, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useAuth } from '@/hooks/useAuth'

export function LoginPage() {
  const { me, login, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const loc = useLocation()
  const next = (loc.state as { from?: string } | null)?.from || '/agents'

  if (loading) return null
  if (me) {
    // 이미 로그인 — admin 이면 콘솔로, 아니면 권한 경고는 Protected 가 처리.
    return <Navigate to={next} replace />
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const u = await login(email.trim(), pw)
      if (u.role !== 'admin') {
        setError('관리자 권한이 없는 계정입니다.')
        return
      }
      navigate(next, { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid min-h-screen w-full place-items-center bg-[var(--color-canvas)] px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-md bg-[var(--color-brand)] text-white shadow-brand-glow">
            <ShieldCheck className="h-4 w-4 stroke-[1.75]" />
          </div>
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--color-ink-faint)]">
              관리자 콘솔
            </div>
            <div className="text-[15px] font-bold tracking-tight text-[var(--color-ink)]">
              Multi-Agent
            </div>
          </div>
        </div>

        <form
          onSubmit={submit}
          className="space-y-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 shadow-card"
        >
          <Field
            label="이메일"
            type="email"
            value={email}
            onChange={setEmail}
            autoFocus
            autoComplete="email"
            placeholder="admin@company.com"
          />
          <Field
            label="비밀번호"
            type="password"
            value={pw}
            onChange={setPw}
            autoComplete="current-password"
            placeholder="••••••••"
          />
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
              'inline-flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-[13px] font-bold',
              'transition-colors duration-150',
              submitting || !email || !pw
                ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
                : 'bg-[var(--color-brand)] text-white shadow-brand-glow hover:bg-[var(--color-brand-hover)]',
            )}
          >
            <LogIn className="h-3.5 w-3.5 stroke-[1.75]" />
            {submitting ? '로그인 중…' : '로그인'}
          </button>
          <p className="break-keep text-center text-[10.5px] text-[var(--color-ink-faint)]">
            로그인 정보를 모르시면 시스템 관리자에게 문의하세요.
          </p>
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
      <span className="block pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
        className={cn(
          'block w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5',
          'text-[13px] text-[var(--color-ink)] outline-none transition-colors',
          'focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20',
        )}
      />
    </label>
  )
}
