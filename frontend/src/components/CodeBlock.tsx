import { useState } from 'react'
import { Highlight, type PrismTheme } from 'prism-react-renderer'
import { Check, Copy } from 'lucide-react'
import { cn } from '@/lib/cn'

interface CodeBlockProps {
  code: string
  lang: string
}

// Hand-tuned for the sky/warm-neutral palette so highlighted code reads
// in the same aesthetic register as the rest of the UI. Hues borrow from
// the brand axis (deep sky for keywords, sky-ink for functions) plus
// muted warm accents (coral for strings, olive for numbers).
const skyTheme: PrismTheme = {
  plain: { color: '#0F172A', backgroundColor: 'transparent' },
  styles: [
    { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: '#94A3B8', fontStyle: 'italic' } },
    { types: ['punctuation'], style: { color: '#475569' } },
    { types: ['operator'], style: { color: '#0C4A6E' } },
    { types: ['keyword', 'atrule', 'tag'], style: { color: '#0369A1', fontWeight: '600' } },
    { types: ['boolean', 'constant', 'symbol'], style: { color: '#9F1239' } },
    { types: ['number'], style: { color: '#7C2D12' } },
    { types: ['string', 'char', 'attr-value', 'inserted'], style: { color: '#B45309' } },
    { types: ['function'], style: { color: '#1D4ED8' } },
    { types: ['class-name', 'maybe-class-name'], style: { color: '#7C3AED', fontWeight: '600' } },
    { types: ['variable', 'parameter'], style: { color: '#0F172A' } },
    { types: ['property', 'attr-name'], style: { color: '#0E7490' } },
    { types: ['regex', 'important'], style: { color: '#BE123C' } },
    { types: ['builtin'], style: { color: '#7C3AED' } },
    { types: ['namespace'], style: { color: '#475569', opacity: 0.7 } },
    { types: ['deleted'], style: { color: '#9F1239' } },
  ],
}

export function CodeBlock({ code, lang }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      /* ignore */
    }
  }

  const language = lang || 'text'

  return (
    <div className="my-3 max-w-full overflow-hidden rounded-md border border-[var(--color-line)] bg-[var(--color-rail)]">
      <div className="flex items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-rail)] px-3 py-1">
        <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-ink-faint)]">
          {language}
        </span>
        <button
          onClick={copy}
          className={cn(
            'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px]',
            'text-[var(--color-ink-faint)] transition-colors',
            'hover:bg-[var(--color-mute)] hover:text-[var(--color-ink-soft)]',
          )}
          aria-label="코드 복사"
          title="코드 복사"
        >
          {copied ? (
            <>
              <Check className="h-2.5 w-2.5 stroke-[2.25] text-[var(--color-go)]" />
              <span>복사됨</span>
            </>
          ) : (
            <>
              <Copy className="h-2.5 w-2.5 stroke-[1.75]" />
              <span>복사</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto scrollbar-thin">
        <Highlight code={code} language={language} theme={skyTheme}>
          {({ className, style, tokens, getLineProps, getTokenProps }) => (
            <pre
              className={cn(
                className,
                'font-mono whitespace-pre px-3 py-2.5 text-[12.5px] leading-[1.6]',
              )}
              style={style}
            >
              {tokens.map((line, i) => {
                const { key: _lk, ...lineProps } = getLineProps({ line })
                return (
                  <div key={i} {...lineProps}>
                    {line.map((token, j) => {
                      const { key: _tk, ...tokenProps } = getTokenProps({ token })
                      return <span key={j} {...tokenProps} />
                    })}
                  </div>
                )
              })}
            </pre>
          )}
        </Highlight>
      </div>
    </div>
  )
}
