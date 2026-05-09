import { memo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/cn'

interface MarkdownProps {
  children: string
  className?: string
}

/**
 * Lightweight markdown renderer for assistant messages.
 *
 * Uses react-markdown + remark-gfm (tables, task lists, strikethrough,
 * autolinks). Element-level styling is done with Tailwind via the
 * `components` map so we keep a single source of truth for body type
 * (14.5px / leading 1.7) and avoid prose-style global resets.
 */
const components: Components = {
  p: ({ children }) => (
    <p className="break-keep mb-3 last:mb-0 text-[14.5px] leading-[1.7]">
      {children}
    </p>
  ),
  h1: ({ children }) => (
    <h1 className="break-keep mb-3 mt-5 first:mt-0 text-[20px] font-bold tracking-tight leading-tight">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="break-keep mb-2.5 mt-4 first:mt-0 text-[17px] font-bold tracking-tight leading-tight">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="break-keep mb-2 mt-4 first:mt-0 text-[15px] font-bold tracking-tight leading-snug">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="break-keep mb-2 mt-3 first:mt-0 text-[14px] font-bold tracking-tight">
      {children}
    </h4>
  ),
  ul: ({ children }) => (
    <ul className="mb-3 last:mb-0 list-disc space-y-1 pl-5 text-[14.5px] leading-[1.7] marker:text-[var(--color-ink-faint)]">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-3 last:mb-0 list-decimal space-y-1 pl-5 text-[14.5px] leading-[1.7] marker:text-[var(--color-ink-faint)]">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="break-keep">{children}</li>,
  strong: ({ children }) => (
    <strong className="font-bold text-[var(--color-ink)]">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[var(--color-brand-ink)] underline decoration-[var(--color-brand)]/40 underline-offset-2 hover:decoration-[var(--color-brand)]"
    >
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-[var(--color-line-strong)] pl-3.5 text-[var(--color-ink-soft)] italic">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-4 border-[var(--color-line)]" />,
  code({ className, children, ...props }) {
    const codeStr = String(children).replace(/\n$/, '')
    const isBlock = (className ?? '').startsWith('language-')
    if (isBlock) {
      const lang = className!.replace(/^language-/, '')
      return (
        <pre className="my-3 max-w-full overflow-x-auto rounded-md border border-[var(--color-line)] bg-[var(--color-rail)] scrollbar-thin">
          <div className="sticky left-0 flex items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-rail)] px-3 py-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-ink-faint)]">
              {lang || 'code'}
            </span>
          </div>
          <code className="font-mono block whitespace-pre px-3 py-2.5 text-[12.5px] leading-[1.6] text-[var(--color-ink)]">
            {codeStr}
          </code>
        </pre>
      )
    }
    return (
      <code
        className="font-mono rounded bg-[var(--color-mute)] px-1 py-px text-[0.92em] text-[var(--color-brand-ink)]"
        {...props}
      >
        {children}
      </code>
    )
  },
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-md border border-[var(--color-line)] scrollbar-thin">
      <table className="w-full border-collapse text-[13.5px]">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-[var(--color-rail)] text-left">{children}</thead>
  ),
  tbody: ({ children }) => <tbody>{children}</tbody>,
  tr: ({ children }) => (
    <tr className="border-t border-[var(--color-line)] first:border-t-0">{children}</tr>
  ),
  th: ({ children }) => (
    <th className="px-3 py-1.5 font-semibold text-[var(--color-ink)]">{children}</th>
  ),
  td: ({ children }) => (
    <td className="break-keep px-3 py-1.5 align-top text-[var(--color-ink-soft)]">
      {children}
    </td>
  ),
}

export const Markdown = memo(function Markdown({
  children,
  className,
}: MarkdownProps) {
  return (
    <div className={cn('text-[var(--color-ink)]', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  )
})
