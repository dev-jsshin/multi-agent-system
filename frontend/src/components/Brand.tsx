/**
 * Brand mark for the sidebar.
 *
 * Compact: a small violet square with an abstract M/V branching mark
 * (suggesting a multi-agent graph), then a tight wordmark.
 */
export function Brand() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="grid h-7 w-7 place-items-center rounded-md bg-[var(--color-brand)] text-white shadow-brand-glow">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M3 12 V 5 L 8 10 L 13 5 V 12"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="leading-none">
        <div className="text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
          멀티에이전트
        </div>
        <div className="font-mono mt-0.5 text-[9px] uppercase tracking-[0.18em] text-[var(--color-ink-faint)]">
          console
        </div>
      </div>
    </div>
  )
}
