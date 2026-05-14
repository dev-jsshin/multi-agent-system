import { memo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/cn'
import { CodeBlock } from './CodeBlock'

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
      return <CodeBlock code={codeStr} lang={lang} />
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
  pre: ({ children }) => <>{children}</>,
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
  // RPA 디자이너가 매 step 스크린샷을 data URL 로 인라인 노출. 일반 외부 이미지도
  // 동일 컴포넌트로 처리. 최대 폭 제한 + 카드 스타일.
  img: ({ src, alt }) => (
    <img
      src={src}
      alt={alt ?? ''}
      className="my-3 max-h-[480px] w-auto max-w-full rounded-md border border-[var(--color-line)] shadow-card"
      loading="lazy"
    />
  ),
}

/**
 * react-markdown v9 의 default urlTransform 이 `data:` URL 을 막는다. RPA 스크린샷
 * 같은 data:image/png base64 인라인 이미지를 허용하려면 image MIME 한정으로 통과
 * 시킨다. 다른 data: (e.g. text/html) 은 그대로 차단되어 XSS 위험 없음.
 */
function _urlTransform(url: string): string {
  if (url.startsWith('data:image/')) return url
  // react-markdown 기본 행동을 재현 — javascript: 등 위험 scheme 차단
  // (react-markdown 안 export 라 단순 화이트리스트로)
  if (/^(https?:|mailto:|tel:|#|\/|\.{0,2}\/)/i.test(url)) return url
  return ''
}

export const Markdown = memo(function Markdown({
  children,
  className,
}: MarkdownProps) {
  return (
    <div className={cn('text-[var(--color-ink)]', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={_urlTransform}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
})
