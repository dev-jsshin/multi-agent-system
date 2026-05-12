import { Check } from 'lucide-react'
import { cn } from '@/lib/cn'

const LABEL = 'block pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]'
const HINT = 'mt-1 text-[10.5px] text-[var(--color-ink-faint)]'
const INPUT =
  'block w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20'

export function Field({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string
  hint?: string
  error?: string | null
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className={LABEL}>
        {label}
        {required && <span className="ml-1 text-[var(--color-stop)]">*</span>}
      </span>
      {children}
      {error ? (
        <p className="mt-1 text-[10.5px] text-[var(--color-stop)]">{error}</p>
      ) : hint ? (
        <p className={HINT}>{hint}</p>
      ) : null}
    </label>
  )
}

export function TextInput({
  value,
  onChange,
  placeholder,
  disabled,
  autoFocus,
  type = 'text',
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  disabled?: boolean
  autoFocus?: boolean
  type?: string
  className?: string
}) {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      className={cn(INPUT, disabled && 'cursor-not-allowed bg-[var(--color-mute)]/50', className)}
    />
  )
}

export function NumberInput({
  value,
  onChange,
  step,
  min,
  max,
  disabled,
}: {
  value: number
  onChange: (v: number) => void
  step?: number
  min?: number
  max?: number
  disabled?: boolean
}) {
  return (
    <input
      type="number"
      value={value}
      step={step}
      min={min}
      max={max}
      disabled={disabled}
      onChange={(e) => onChange(parseFloat(e.target.value || '0'))}
      className={cn(INPUT, 'font-mono', disabled && 'cursor-not-allowed bg-[var(--color-mute)]/50')}
    />
  )
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  disabled,
}: {
  value: T
  onChange: (v: T) => void
  options: Array<{ value: T; label: string }>
  disabled?: boolean
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
      className={cn(INPUT, disabled && 'cursor-not-allowed bg-[var(--color-mute)]/50')}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Textarea({
  value,
  onChange,
  placeholder,
  rows = 6,
  mono,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
  mono?: boolean
}) {
  return (
    <textarea
      value={value}
      placeholder={placeholder}
      rows={rows}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'block w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5',
        'text-[12.5px] text-[var(--color-ink)] outline-none transition-colors',
        'focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20',
        mono && 'font-mono text-[12px]',
      )}
    />
  )
}

/** 토글식 다중 선택 (체크박스 chips). */
export function MultiSelectChips({
  options,
  value,
  onChange,
  emptyLabel = '선택 가능한 항목이 없습니다.',
}: {
  options: Array<{ value: string; label: string; hint?: string }>
  value: string[]
  onChange: (next: string[]) => void
  emptyLabel?: string
}) {
  if (options.length === 0) {
    return <p className="text-[11.5px] text-[var(--color-ink-faint)]">{emptyLabel}</p>
  }
  const set = new Set(value)
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = set.has(o.value)
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => {
              const next = new Set(set)
              if (on) next.delete(o.value)
              else next.add(o.value)
              onChange(options.filter((opt) => next.has(opt.value)).map((opt) => opt.value))
            }}
            title={o.hint || o.label}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-semibold transition-colors',
              on
                ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
            )}
          >
            {on && <Check className="h-2.5 w-2.5 stroke-[2.5]" />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function PrimaryButton({
  type = 'button',
  onClick,
  disabled,
  children,
}: {
  type?: 'button' | 'submit'
  onClick?: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'rounded-md px-3 py-1.5 text-[12px] font-bold transition-colors',
        disabled
          ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
          : 'bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)]',
      )}
    >
      {children}
    </button>
  )
}

export function GhostButton({
  type = 'button',
  onClick,
  disabled,
  tone = 'mute',
  children,
}: {
  type?: 'button' | 'submit'
  onClick?: () => void
  disabled?: boolean
  tone?: 'mute' | 'stop'
  children: React.ReactNode
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors',
        disabled && 'cursor-not-allowed opacity-50',
        tone === 'stop'
          ? 'text-[var(--color-stop)] hover:bg-[var(--color-stop-soft)]'
          : 'text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)]',
      )}
    >
      {children}
    </button>
  )
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p className="rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-2.5 py-1.5 text-[11.5px] text-[var(--color-stop)]">
      {message}
    </p>
  )
}
