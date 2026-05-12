import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Bot,
  Database,
  FileText,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  deleteDocument,
  fetchChunks,
  fetchDocuments,
  fetchKnowledge,
  searchKnowledge,
  uploadDocument,
} from '@/api/knowledge'
import {
  Directory,
  DirectoryRow,
  EmptyHero,
  PageHeader,
  PageShell,
  TYPE,
} from '@/components/section-controls'
import { cn } from '@/lib/cn'
import type {
  KnowledgeBase,
  KnowledgeChunk,
  KnowledgeDocument,
  KnowledgeSearchResult,
} from '@/types'

export function KnowledgeSection() {
  const [bases, setBases] = useState<KnowledgeBase[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const reloadBases = async () => {
    try {
      const list = await fetchKnowledge()
      setBases(list)
      setError(null)
      if (!selected && list.length) setSelected(list[0]!.name)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  useEffect(() => {
    void reloadBases()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selectedBase = useMemo(
    () => (bases ?? []).find((b) => b.name === selected) ?? null,
    [bases, selected],
  )

  return (
    <PageShell>
      <PageHeader
        title="지식"
        subtitle="문서를 업로드하면 임베딩되어 에이전트가 search_<지식> 도구로 검색할 수 있게 됩니다."
        right={
          bases && (
            <span className={TYPE.metaValue}>
              <span className="tabular-nums">{bases.length}</span> 베이스
              <span className="ml-1.5 text-[var(--color-ink-ghost)]">·</span>
              <span className="ml-1.5 tabular-nums">
                {bases.reduce((s, b) => s + b.documents, 0)}
              </span>{' '}
              문서
            </span>
          )
        }
      />

      {error && (
        <div className="mt-4 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2 text-[12px] text-[var(--color-stop)]">
          지식 베이스를 불러오지 못했습니다: {error}
        </div>
      )}

      {bases && bases.length > 0 && (
        <BasePicker bases={bases} value={selected} onChange={setSelected} />
      )}

      <div className="mt-5">
        {!bases ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
        ) : bases.length === 0 ? (
          <EmptyHero
            icon={<Database className="h-5 w-5 stroke-[1.5]" />}
            title="등록된 지식 베이스가 없습니다"
            hint={
              <>
                <code className="font-mono rounded bg-[var(--color-mute)] px-1 py-px">
                  backend/config/knowledge.yaml
                </code>
                에 베이스를 추가하면 표시됩니다.
              </>
            }
          />
        ) : selectedBase ? (
          <BaseDetail
            base={selectedBase}
            onDocumentsChanged={() => void reloadBases()}
          />
        ) : null}
      </div>
    </PageShell>
  )
}

/* ─────────── base selector strip ─────────── */

function BasePicker({
  bases,
  value,
  onChange,
}: {
  bases: KnowledgeBase[]
  value: string | null
  onChange: (n: string) => void
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-1.5">
      {bases.map((b) => {
        const active = b.name === value
        return (
          <button
            key={b.name}
            onClick={() => onChange(b.name)}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors',
              active
                ? 'border-[var(--color-brand)]/35 bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)] shadow-card'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
            )}
          >
            <Database className="h-3 w-3 stroke-[1.75]" />
            <span className="font-mono">{b.name}</span>
            <span
              className={cn(
                'font-mono rounded px-1 text-[10px] tabular-nums',
                active
                  ? 'bg-white text-[var(--color-brand-ink)]'
                  : 'bg-[var(--color-mute)] text-[var(--color-ink-faint)]',
              )}
            >
              {b.documents}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/* ─────────── base detail ─────────── */

function BaseDetail({
  base,
  onDocumentsChanged,
}: {
  base: KnowledgeBase
  onDocumentsChanged: () => void
}) {
  return (
    <div className="space-y-5">
      <BaseInfoStrip base={base} />
      <SearchTester baseName={base.name} />
      <DocumentList baseName={base.name} onChanged={onDocumentsChanged} />
    </div>
  )
}

function BaseInfoStrip({ base }: { base: KnowledgeBase }) {
  return (
    <section className="rounded-lg border border-[var(--color-line)] bg-[var(--color-rail)]/60 px-4 py-3">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
            <Database className="h-4 w-4 stroke-[1.75]" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[12.5px] font-bold text-[var(--color-ink)]">
                {base.name}
              </span>
              <span className="font-mono inline-flex items-center rounded bg-[var(--color-mute)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
                {base.embedding_model}
              </span>
            </div>
            {base.description && (
              <p className={cn('break-keep mt-0.5 line-clamp-1', TYPE.caption)}>
                {base.description}
              </p>
            )}
          </div>
        </div>
      </header>

      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
        <Stat label="문서" value={base.documents} />
        <Stat label="청크" value={base.chunks} />
        <Stat label="청크 크기" value={`${base.chunk_chars}자`} />
        <Stat label="검색 K" value={base.search_k} />
      </dl>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
          사용 에이전트
        </span>
        {base.consumers.length === 0 ? (
          <span className="text-[11px] text-[var(--color-ink-ghost)]">없음</span>
        ) : (
          <span className="flex flex-wrap items-center gap-1">
            {base.consumers.map((c) => (
              <span
                key={c}
                className="font-mono inline-flex items-center gap-1 rounded bg-[var(--color-mute)] px-1.5 py-0.5 text-[10.5px] text-[var(--color-ink-soft)]"
              >
                <Bot className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
                {c}
              </span>
            ))}
          </span>
        )}
      </div>
    </section>
  )
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </dt>
      <dd className="font-mono mt-0.5 text-[14px] font-bold tabular-nums text-[var(--color-ink)]">
        {value}
      </dd>
    </div>
  )
}

/* ─────────── search tester ─────────── */

function SearchTester({ baseName }: { baseName: string }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<KnowledgeSearchResult[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Reset whenever the user switches to another base.
  useEffect(() => {
    setQuery('')
    setResults(null)
    setError(null)
  }, [baseName])

  const submit = async () => {
    const trimmed = query.trim()
    if (!trimmed) return
    setLoading(true)
    setError(null)
    try {
      const r = await searchKnowledge(baseName, trimmed)
      setResults(r)
    } catch (e) {
      setError((e as Error).message)
      setResults(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-4 shadow-card">
      <header className="mb-3 flex items-center gap-2">
        <Sparkles className="h-3 w-3 stroke-[2] text-[var(--color-brand)]" />
        <h2 className="text-[12px] font-bold tracking-tight text-[var(--color-ink)]">
          검색 테스트
        </h2>
        <span className="text-[10.5px] text-[var(--color-ink-ghost)]">
          에이전트가 보는 것과 동일한 결과
        </span>
      </header>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 stroke-[1.75] text-[var(--color-ink-faint)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="검색 질의 입력 후 Enter"
            className={cn(
              'h-9 w-full rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)]',
              'pl-8 pr-3 text-[13px] text-[var(--color-ink)]',
              'placeholder:text-[var(--color-ink-ghost)]',
              'focus:outline-none focus:border-[var(--color-brand)]/45 focus:bg-[var(--color-surface)] focus:ring-2 focus:ring-[var(--color-brand-soft)]',
            )}
          />
        </div>
        <button
          onClick={submit}
          disabled={!query.trim() || loading}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 h-9 text-[12px] font-semibold transition-colors',
            !query.trim() || loading
              ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
              : 'bg-[var(--color-brand)] text-white shadow-brand-glow hover:bg-[var(--color-brand-hover)]',
          )}
        >
          {loading ? (
            <RefreshCw className="h-3.5 w-3.5 stroke-[1.75] spin-slow" />
          ) : (
            <ArrowRight className="h-3.5 w-3.5 stroke-[2]" />
          )}
          검색
        </button>
      </div>

      {error && (
        <p className="mt-2 text-[11.5px] text-[var(--color-stop)]">검색 실패: {error}</p>
      )}

      {results && results.length === 0 && (
        <p className="mt-3 text-[12px] text-[var(--color-ink-faint)]">
          일치하는 청크가 없습니다.
        </p>
      )}

      {results && results.length > 0 && (
        <ul className="mt-3 space-y-2">
          {results.map((r, i) => (
            <li
              key={r.id}
              className="rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2"
            >
              <header className="mb-1 flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-[10px] font-bold tabular-nums text-[var(--color-ink-ghost)]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--color-ink)]">
                    {r.filename}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--color-ink-faint)]">
                    #{r.position}
                  </span>
                </div>
                <span
                  className="font-mono text-[10.5px] font-bold tabular-nums"
                  style={{ color: scoreColor(r.score) }}
                >
                  {r.score.toFixed(3)}
                </span>
              </header>
              <p className="break-keep whitespace-pre-wrap text-[12px] leading-snug text-[var(--color-ink-soft)]">
                {r.content}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function scoreColor(score: number): string {
  if (score >= 0.7) return 'var(--color-go)'
  if (score >= 0.4) return 'var(--color-warn)'
  return 'var(--color-ink-faint)'
}

/* ─────────── document list + upload ─────────── */

function DocumentList({
  baseName,
  onChanged,
}: {
  baseName: string
  onChanged: () => void
}) {
  const [docs, setDocs] = useState<KnowledgeDocument[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [openDocId, setOpenDocId] = useState<string | null>(null)

  const reload = async () => {
    setLoading(true)
    try {
      setDocs(await fetchDocuments(baseName))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setDocs(null)
    setOpenDocId(null)
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseName])

  const onDelete = async (id: string) => {
    if (!window.confirm('이 문서를 삭제할까요?')) return
    await deleteDocument(baseName, id)
    await reload()
    onChanged()
  }

  return (
    <section className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
      <header className="flex items-center justify-between border-b border-[var(--color-line)] px-4 py-3">
        <div className="flex items-baseline gap-2">
          <FileText className="h-3 w-3 stroke-[2] text-[var(--color-brand)]" />
          <h2 className="text-[12px] font-bold tracking-tight text-[var(--color-ink)]">
            문서
          </h2>
          {docs && (
            <span className="font-mono text-[10.5px] text-[var(--color-ink-faint)]">
              {docs.length}개
            </span>
          )}
        </div>
        <UploadButton
          baseName={baseName}
          onUploaded={async () => {
            await reload()
            onChanged()
          }}
        />
      </header>

      {loading && !docs ? (
        <p className="px-4 py-6 text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      ) : !docs || docs.length === 0 ? (
        <p className="px-4 py-6 text-[12px] text-[var(--color-ink-faint)]">
          업로드된 문서가 없습니다. 파일을 올리거나 텍스트를 붙여넣어 보세요.
        </p>
      ) : (
        <Directory>
          {docs.map((d) => (
            <DocumentRow
              key={d.id}
              info={d}
              expanded={openDocId === d.id}
              onToggle={() => setOpenDocId((cur) => (cur === d.id ? null : d.id))}
              onDelete={() => void onDelete(d.id)}
              kbName={baseName}
            />
          ))}
        </Directory>
      )}
    </section>
  )
}

function DocumentRow({
  info,
  expanded,
  onToggle,
  onDelete,
  kbName,
}: {
  info: KnowledgeDocument
  expanded: boolean
  onToggle: () => void
  onDelete: () => void
  kbName: string
}) {
  return (
    <li className="border-t border-[var(--color-line)] first:border-t-0">
      <DirectoryRow onClick={onToggle}>
        <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-md bg-[var(--color-mute)] text-[var(--color-brand-ink)]">
          <FileText className="h-3.5 w-3.5 stroke-[1.75]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className={cn('truncate', TYPE.rowTitle)}>{info.filename}</span>
            <span className="font-mono text-[10px] text-[var(--color-ink-faint)]">
              <span className="tabular-nums">{info.chunk_count}</span> 청크
              <span className="mx-1 text-[var(--color-ink-ghost)]">·</span>
              <span className="tabular-nums">{formatBytes(info.size_bytes)}</span>
              <span className="mx-1 text-[var(--color-ink-ghost)]">·</span>
              {formatRelative(info.uploaded_at)}
            </span>
          </div>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-md text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]"
          aria-label="삭제"
          title="삭제"
        >
          <Trash2 className="h-3 w-3 stroke-[1.75]" />
        </button>
      </DirectoryRow>
      {expanded && <ChunkPreview kbName={kbName} docId={info.id} />}
    </li>
  )
}

function ChunkPreview({ kbName, docId }: { kbName: string; docId: string }) {
  const [chunks, setChunks] = useState<KnowledgeChunk[] | null>(null)
  useEffect(() => {
    let active = true
    fetchChunks(kbName, docId).then((c) => {
      if (active) setChunks(c)
    })
    return () => {
      active = false
    }
  }, [kbName, docId])

  if (!chunks) {
    return (
      <div className="bg-[var(--color-rail)] px-5 py-3 text-[11px] text-[var(--color-ink-faint)]">
        청크 불러오는 중…
      </div>
    )
  }
  return (
    <div className="bg-[var(--color-rail)] px-5 py-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
          청크 {chunks.length}개
        </span>
      </div>
      <ol className="space-y-1.5">
        {chunks.map((c) => (
          <li
            key={c.id}
            className="rounded border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2"
          >
            <header className="mb-1 flex items-center justify-between">
              <span className="font-mono text-[10px] tabular-nums text-[var(--color-ink-ghost)]">
                #{String(c.position).padStart(2, '0')}
              </span>
              <span className="font-mono text-[10px] text-[var(--color-ink-faint)]">
                {c.content.length}자
              </span>
            </header>
            <p className="break-keep whitespace-pre-wrap text-[11.5px] leading-snug text-[var(--color-ink-soft)]">
              {c.content}
            </p>
          </li>
        ))}
      </ol>
    </div>
  )
}

/* ─────────── upload ─────────── */

function UploadButton({
  baseName,
  onUploaded,
}: {
  baseName: string
  onUploaded: () => void | Promise<void>
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-2.5 py-1.5 text-[11.5px] font-semibold text-white shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)]"
      >
        <Upload className="h-3 w-3 stroke-[2]" />
        업로드
      </button>
      {open && (
        <UploadModal
          baseName={baseName}
          onClose={() => setOpen(false)}
          onUploaded={async () => {
            setOpen(false)
            await onUploaded()
          }}
        />
      )}
    </>
  )
}

function UploadModal({
  baseName,
  onClose,
  onUploaded,
}: {
  baseName: string
  onClose: () => void
  onUploaded: () => void | Promise<void>
}) {
  const [text, setText] = useState('')
  const [filename, setFilename] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const submit = async () => {
    if (!file && !text.trim()) {
      setError('파일을 고르거나 텍스트를 입력하세요.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await uploadDocument(baseName, {
        file: file ?? undefined,
        content: file ? undefined : text,
        filename: file ? undefined : filename || 'pasted.txt',
      })
      await onUploaded()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-[var(--color-ink)]/30 backdrop-blur-[2px]" />
      <div
        className="relative w-[520px] max-w-[92vw] rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-pop"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="문서 업로드"
      >
        <header className="flex items-center justify-between border-b border-[var(--color-line)] px-4 py-3">
          <h2 className="text-[13px] font-bold text-[var(--color-ink)]">
            문서 추가 · <span className="font-mono">{baseName}</span>
          </h2>
          <button
            onClick={onClose}
            className="grid h-7 w-7 place-items-center rounded-md text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
            aria-label="닫기"
          >
            <X className="h-3.5 w-3.5 stroke-[1.75]" />
          </button>
        </header>

        <div className="space-y-4 px-4 py-4">
          <div>
            <label className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
              파일 (.txt / .md)
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <button
                onClick={() => fileInput.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]"
              >
                <Upload className="h-3 w-3 stroke-[1.75]" />
                파일 선택
              </button>
              {file && (
                <span className="font-mono text-[11px] text-[var(--color-ink-soft)]">
                  {file.name} · {formatBytes(file.size)}
                </span>
              )}
              <input
                ref={fileInput}
                type="file"
                accept=".txt,.md,text/plain,text/markdown"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null
                  setFile(f)
                  if (f) setText('')
                }}
                className="hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
              또는 텍스트 붙여넣기
            </label>
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                if (e.target.value) setFile(null)
              }}
              rows={8}
              placeholder="여기에 본문을 붙여넣으세요…"
              className={cn(
                'mt-1.5 w-full resize-none rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)]',
                'px-3 py-2 text-[12.5px] leading-snug text-[var(--color-ink)]',
                'placeholder:text-[var(--color-ink-ghost)]',
                'focus:outline-none focus:border-[var(--color-brand)]/45 focus:bg-[var(--color-surface)] focus:ring-2 focus:ring-[var(--color-brand-soft)]',
              )}
            />
            {!file && text && (
              <input
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="파일명 (선택, 기본 pasted.txt)"
                className="mt-2 h-8 w-full rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 text-[12px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-ghost)] focus:outline-none focus:border-[var(--color-brand)]/45"
              />
            )}
          </div>

          {error && (
            <p className="text-[11.5px] text-[var(--color-stop)]">{error}</p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-[var(--color-line)] px-4 py-3">
          <button
            onClick={onClose}
            disabled={busy}
            className="rounded-md px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)]"
          >
            취소
          </button>
          <button
            onClick={() => void submit()}
            disabled={busy || (!file && !text.trim())}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold',
              busy || (!file && !text.trim())
                ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
                : 'bg-[var(--color-brand)] text-white shadow-brand-glow hover:bg-[var(--color-brand-hover)]',
            )}
          >
            {busy ? (
              <RefreshCw className="h-3 w-3 stroke-[1.75] spin-slow" />
            ) : (
              <Upload className="h-3 w-3 stroke-[2]" />
            )}
            업로드 + 인덱싱
          </button>
        </footer>
      </div>
    </div>
  )
}

/* ─────────── helpers ─────────── */

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function formatRelative(unix: number): string {
  const diff = Date.now() / 1000 - unix
  if (diff < 60) return '방금'
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}일 전`
  const d = new Date(unix * 1000)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
