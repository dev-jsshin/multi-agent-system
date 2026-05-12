import { useState } from 'react'
import { changeMyPassword } from '@/api/auth'
import { cn } from '@/lib/cn'

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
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
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/30 px-4" onClick={onClose}>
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
