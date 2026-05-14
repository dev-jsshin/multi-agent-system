import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ListChecks,
  Plus,
  Trash2,
  Wand2,
} from 'lucide-react'
import {
  deleteRpaScript,
  listRpaScripts,
  type RpaScriptSummary,
} from '@/api/rpa'
import { RunnerDownloadCard } from '@/components/RunnerDownloadCard'
import { relativeTime } from '@/components/ThreadRow'
import {
  Directory,
  DirectoryRow,
  EmptyHero,
  PageHeader,
  PageShell,
  SearchInput,
  SectionHeading,
  StatStrip,
  Toolbar,
  TYPE,
} from '@/components/section-controls'
import { cn } from '@/lib/cn'

export function RpaSection() {
  const navigate = useNavigate()
  const [scripts, setScripts] = useState<RpaScriptSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    try {
      const rows = await listRpaScripts(signal)
      setScripts(rows)
      setError(null)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const ctrl = new AbortController()
    void refresh(ctrl.signal)
    return () => ctrl.abort()
  }, [refresh])

  const filtered = useMemo(() => {
    if (!query) return scripts
    const q = query.toLowerCase()
    return scripts.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.description ?? '').toLowerCase().includes(q),
    )
  }, [scripts, query])

  const counts = useMemo(() => {
    const total = scripts.length
    const totalSteps = scripts.reduce((a, b) => a + b.step_count, 0)
    const recent = scripts.filter(
      (s) => Date.now() / 1000 - s.updated_at < 7 * 86400,
    ).length
    return { total, totalSteps, recent }
  }, [scripts])

  const startNew = () => {
    navigate('/rpa/new')
  }

  const handleDelete = async (script: RpaScriptSummary) => {
    if (!window.confirm(`'${script.name}' 자동화를 삭제할까요? 되돌릴 수 없습니다.`))
      return
    try {
      await deleteRpaScript(script.id)
      await refresh()
    } catch (e) {
      window.alert(`삭제 실패: ${(e as Error).message}`)
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="내 RPA"
        subtitle="브라우저 작업을 자연어로 지시하면 디자이너가 단계별로 따라하며 스크립트를 만들어요. 저장된 스크립트는 로컬 러너로 본인 PC 의 Chrome 에서 재생됩니다."
        right={
          <button
            onClick={startNew}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md',
              'bg-[var(--color-brand)] px-3 py-1.5 text-[12.5px] font-bold text-white',
              'shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)]',
            )}
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.25]" />
            새 자동화
          </button>
        }
      />

      <RunnerDownloadCard />

      <StatStrip
        items={[
          { label: '내 자동화', value: counts.total, accent: 'brand' },
          {
            label: '누적 스텝',
            value: counts.totalSteps,
            hint: '저장된 액션 수',
          },
          {
            label: '최근 1주',
            value: counts.recent,
            hint: '수정한 자동화',
            accent: 'go',
          },
        ]}
      />

      <SectionHeading
        title="내 자동화"
        count={scripts.length}
        hint={
          <span className="break-keep">
            RPA 디자이너와 대화로 만든 자동화 목록. 클릭하면 단계를 확인할 수 있어요.
          </span>
        }
      />

      <Toolbar>
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="자동화 이름·설명 검색"
        />
        <span className="ml-auto text-[11.5px] text-[var(--color-ink-faint)]">
          <span className="font-mono tabular-nums text-[var(--color-ink-soft)]">
            {filtered.length}
          </span>{' '}
          개 표시 중
        </span>
      </Toolbar>

      <div className="mt-5">
        {error ? (
          <EmptyHero
            icon={<ListChecks className="h-5 w-5 stroke-[1.5]" />}
            title="목록을 불러오지 못했어요"
            hint={<span className="font-mono text-[12px]">{error}</span>}
          />
        ) : loading ? (
          <p className={cn('mt-2', TYPE.caption)}>불러오는 중…</p>
        ) : scripts.length === 0 ? (
          <EmptyHero
            icon={<Wand2 className="h-5 w-5 stroke-[1.5]" />}
            title="아직 만든 자동화가 없어요"
            hint={
              <>
                오른쪽 위{' '}
                <span className="font-semibold text-[var(--color-ink-soft)]">새 자동화</span>{' '}
                를 눌러 RPA 디자이너와 대화로 만들어보세요.
              </>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyHero
            icon={<ListChecks className="h-5 w-5 stroke-[1.5]" />}
            title="조건에 맞는 자동화가 없습니다"
            hint="검색어를 바꿔보세요."
          />
        ) : (
          <Directory>
            {filtered.map((s) => (
              <ScriptRow
                key={s.id}
                info={s}
                onOpen={() => navigate(`/rpa/${s.id}`)}
                onDelete={() => handleDelete(s)}
              />
            ))}
          </Directory>
        )}
      </div>
    </PageShell>
  )
}

function ScriptRow({
  info,
  onOpen,
  onDelete,
}: {
  info: RpaScriptSummary
  onOpen: () => void
  onDelete: () => void
}) {
  return (
    <DirectoryRow onClick={onOpen}>
      <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]">
        <Wand2 className="h-4 w-4 stroke-[1.75]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={cn('truncate', TYPE.rowTitle)}>{info.name}</span>
          <span className={cn('flex-shrink-0', TYPE.metaValue)}>
            {info.step_count}
            <span className="ml-0.5 text-[var(--color-ink-ghost)]">스텝</span>
          </span>
        </div>
        {info.description && (
          <p className={cn('break-keep mt-0.5 line-clamp-2', TYPE.rowDesc)}>
            {info.description}
          </p>
        )}
      </div>
      <span className={cn('flex-shrink-0', TYPE.metaValue)}>
        {relativeTime(info.updated_at)}
      </span>
      <button
        aria-label="자동화 삭제"
        title="자동화 삭제"
        onClick={(e) => {
          e.stopPropagation()
          onDelete()
        }}
        className={cn(
          'grid h-7 w-7 flex-shrink-0 place-items-center rounded-md',
          'text-[var(--color-ink-faint)] transition-colors',
          'hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]',
        )}
      >
        <Trash2 className="h-3.5 w-3.5 stroke-[1.75]" />
      </button>
    </DirectoryRow>
  )
}
