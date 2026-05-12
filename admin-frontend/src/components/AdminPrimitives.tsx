export function PageHeader({ title, hint }: { title: string; hint?: string }) {
  return (
    <header className="border-b border-[var(--color-line)] px-6 py-4">
      <h1 className="text-[18px] font-bold tracking-tight text-[var(--color-ink)]">{title}</h1>
      {hint && (
        <p className="break-keep mt-0.5 max-w-2xl text-[12px] text-[var(--color-ink-faint)]">
          {hint}
        </p>
      )}
    </header>
  )
}
