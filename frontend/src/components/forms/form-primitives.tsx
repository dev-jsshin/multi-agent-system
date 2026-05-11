import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/* ─────────────────────────────────────────────────────────────────
   Form atoms used by AgentForm / MCPForm. Kept locally so the catalog
   form pages stay self-contained — they don't share enough with the
   chat composer to justify global form components.
   ───────────────────────────────────────────────────────────────── */

export function Field({
  label,
  hint,
  required,
  error,
  children,
}: {
  label: string
  hint?: ReactNode
  required?: boolean
  error?: string | null
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
          {label}
          {required && <span className="ml-1 text-[var(--color-stop)]">*</span>}
        </label>
        {hint && (
          <span className="break-keep text-right text-[10.5px] text-[var(--color-ink-ghost)]">
            {hint}
          </span>
        )}
      </div>
      {children}
      {error && (
        <p className="break-keep text-[11px] text-[var(--color-stop)]">{error}</p>
      )}
    </div>
  )
}

export const inputClass = cn(
  'w-full rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)]',
  'px-2.5 py-1.5 text-[12.5px] text-[var(--color-ink)]',
  'placeholder:text-[var(--color-ink-ghost)]',
  'transition-colors',
  'focus:border-[var(--color-brand)]/45 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-soft)]',
)

export const textareaClass = cn(
  inputClass,
  'font-mono py-2 text-[12px] leading-[1.6] resize-y min-h-[120px]',
)

export const selectClass = cn(
  inputClass,
  'pr-7 appearance-none bg-[length:14px] bg-no-repeat',
  '[background-position:right_8px_center]',
  '[background-image:url("data:image/svg+xml;utf8,<svg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 20 20%27 fill=%27%236b7280%27><path fill-rule=%27evenodd%27 d=%27M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z%27 clip-rule=%27evenodd%27/></svg>")]',
)

/**
 * Multi-select rendered as a wrap of toggle chips. For collections
 * that are typically short (≤20 options) this reads better than a
 * `<select multiple>` and stays touch-friendly.
 */
export function ChipPicker({
  options,
  value,
  onChange,
  empty,
}: {
  options: { value: string; label: string; hint?: string; disabled?: boolean }[]
  value: string[]
  onChange: (next: string[]) => void
  empty?: ReactNode
}) {
  if (options.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-[11.5px] text-[var(--color-ink-faint)]">
        {empty ?? '선택 가능한 항목이 없습니다.'}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.value)
        return (
          <button
            key={o.value}
            type="button"
            disabled={o.disabled}
            onClick={() => {
              if (o.disabled) return
              onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])
            }}
            title={o.hint}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-semibold transition-colors',
              on
                ? 'border-[var(--color-brand)]/40 bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
              o.disabled && 'cursor-not-allowed opacity-60',
            )}
          >
            <span className="font-mono">{o.label}</span>
            {o.hint && (
              <span className="text-[10px] text-[var(--color-ink-ghost)]">· {o.hint}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** Editable list of free-form strings (e.g., MCP `args`). */
export function StringList({
  value,
  onChange,
  placeholder,
}: {
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {value.map((v, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <input
            type="text"
            value={v}
            onChange={(e) => {
              const next = [...value]
              next[i] = e.target.value
              onChange(next)
            }}
            placeholder={placeholder}
            className={inputClass}
          />
          <button
            type="button"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            className="rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-[11px] text-[var(--color-ink-faint)] transition-colors hover:border-[var(--color-stop)]/40 hover:text-[var(--color-stop)]"
          >
            제거
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...value, ''])}
        className="self-start rounded-md border border-dashed border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:border-[var(--color-brand)]/40 hover:text-[var(--color-brand-ink)]"
      >
        + 추가
      </button>
    </div>
  )
}

/** Editable map of string→string (e.g., MCP `env`). */
export function StringMap({
  value,
  onChange,
  keyPlaceholder,
  valuePlaceholder,
}: {
  value: Record<string, string>
  onChange: (next: Record<string, string>) => void
  keyPlaceholder?: string
  valuePlaceholder?: string
}) {
  const entries = Object.entries(value)
  return (
    <div className="flex flex-col gap-1.5">
      {entries.map(([k, v], i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5">
          <input
            type="text"
            value={k}
            onChange={(e) => {
              const next: Record<string, string> = {}
              entries.forEach(([kk, vv], j) => {
                next[j === i ? e.target.value : kk] = vv
              })
              onChange(next)
            }}
            placeholder={keyPlaceholder}
            className={cn(inputClass, 'font-mono')}
          />
          <input
            type="text"
            value={v}
            onChange={(e) => {
              const next = { ...value, [k]: e.target.value }
              onChange(next)
            }}
            placeholder={valuePlaceholder}
            className={cn(inputClass, 'font-mono')}
          />
          <button
            type="button"
            onClick={() => {
              const next = { ...value }
              delete next[k]
              onChange(next)
            }}
            className="rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-[11px] text-[var(--color-ink-faint)] transition-colors hover:border-[var(--color-stop)]/40 hover:text-[var(--color-stop)]"
          >
            제거
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange({ ...value, '': '' })}
        className="self-start rounded-md border border-dashed border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:border-[var(--color-brand)]/40 hover:text-[var(--color-brand-ink)]"
      >
        + 추가
      </button>
    </div>
  )
}

export function FormError({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <div className="rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2 text-[12px] text-[var(--color-stop)]">
      {error}
    </div>
  )
}
