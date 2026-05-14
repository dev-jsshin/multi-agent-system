import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Compass,
  Download,
  Globe,
  Hourglass,
  Lock,
  MousePointerClick,
  ScanLine,
  Trash2,
  Type as TypeIcon,
} from 'lucide-react'
import {
  deleteRpaScript,
  fetchRpaScript,
  type RpaScriptDetail as RpaScriptDetailRow,
} from '@/api/rpa'
import { relativeTime } from '@/components/ThreadRow'
import {
  PageHeader,
  PageShell,
  SectionHeading,
  StatStrip,
  TYPE,
} from '@/components/section-controls'
import { cn } from '@/lib/cn'

export function RpaScriptDetailSection() {
  const { id: idStr } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const id = Number(idStr)
  const [script, setScript] = useState<RpaScriptDetailRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!Number.isFinite(id)) {
        setError('잘못된 자동화 ID 입니다.')
        setLoading(false)
        return
      }
      setLoading(true)
      try {
        const row = await fetchRpaScript(id, signal)
        setScript(row)
        setError(null)
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
        setError((e as Error).message)
      } finally {
        setLoading(false)
      }
    },
    [id],
  )

  useEffect(() => {
    const ctrl = new AbortController()
    void refresh(ctrl.signal)
    return () => ctrl.abort()
  }, [refresh])

  const onDelete = async () => {
    if (!script) return
    if (!window.confirm(`'${script.name}' 자동화를 삭제할까요? 되돌릴 수 없습니다.`))
      return
    try {
      await deleteRpaScript(script.id)
      navigate('/rpa', { replace: true })
    } catch (e) {
      window.alert(`삭제 실패: ${(e as Error).message}`)
    }
  }

  const counts = useMemo(() => {
    const steps = script?.steps ?? []
    const byAction = new Map<string, number>()
    for (const s of steps) {
      const a = String((s as { action?: unknown }).action ?? '?')
      byAction.set(a, (byAction.get(a) ?? 0) + 1)
    }
    return {
      total: steps.length,
      types: byAction.size,
      inputs: byAction.get('type') ?? 0,
      navs: byAction.get('navigate') ?? 0,
    }
  }, [script])

  return (
    <PageShell>
      <div className="mb-4">
        <Link
          to="/rpa"
          className={cn(
            'inline-flex items-center gap-1.5 text-[12px] font-semibold',
            'text-[var(--color-ink-faint)] hover:text-[var(--color-ink-soft)]',
          )}
        >
          <ArrowLeft className="h-3 w-3 stroke-[2]" />
          내 RPA 목록으로
        </Link>
      </div>

      <PageHeader
        title={script?.name ?? (loading ? '불러오는 중…' : '자동화')}
        subtitle={
          script?.description ??
          (script ? '설명이 없습니다.' : undefined)
        }
        right={
          script && (
            <div className="flex items-center gap-2">
              <button
                disabled
                title="Phase 2 — 로컬 러너 (.exe / .app) 다운로드 예정"
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5',
                  'cursor-not-allowed border border-dashed border-[var(--color-line-strong)]',
                  'bg-[var(--color-mute)] text-[12.5px] font-semibold',
                  'text-[var(--color-ink-faint)]',
                )}
              >
                <Download className="h-3.5 w-3.5 stroke-[2]" />
                로컬 러너 다운로드
                <span className="ml-1 rounded bg-[var(--color-canvas)] px-1 font-mono text-[9.5px] uppercase">
                  곧
                </span>
              </button>
              <button
                onClick={onDelete}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5',
                  'border border-[var(--color-line)] bg-[var(--color-surface)]',
                  'text-[12.5px] font-semibold text-[var(--color-ink-soft)]',
                  'transition-colors hover:border-[var(--color-stop)]',
                  'hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]',
                )}
              >
                <Trash2 className="h-3.5 w-3.5 stroke-[1.75]" />
                삭제
              </button>
            </div>
          )
        }
      />

      {error ? (
        <p className={cn('mt-6 font-mono text-[12px]', 'text-[var(--color-stop)]')}>
          {error}
        </p>
      ) : loading || !script ? (
        <p className={cn('mt-6', TYPE.caption)}>불러오는 중…</p>
      ) : (
        <>
          <StatStrip
            items={[
              { label: '총 스텝', value: counts.total, accent: 'brand' },
              { label: '액션 종류', value: counts.types, hint: '서로 다른 action' },
              { label: '입력', value: counts.inputs, hint: 'type 횟수' },
              { label: '페이지 이동', value: counts.navs, hint: 'navigate 횟수' },
            ]}
          />

          <SectionHeading
            title="실행 순서"
            count={script.steps.length}
            hint={
              <span className="break-keep">
                저장된 액션. 위에서 아래로 순서대로 재생됩니다.
              </span>
            }
            right={
              <span className={cn(TYPE.metaValue)}>
                {relativeTime(script.updated_at)} 수정
              </span>
            }
          />

          <ol className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {script.steps.map((s, i) => (
              <StepRow key={i} index={i + 1} step={s} />
            ))}
            {script.steps.length === 0 && (
              <li className="px-5 py-8 text-center text-[12px] text-[var(--color-ink-faint)]">
                기록된 스텝이 없습니다.
              </li>
            )}
          </ol>
        </>
      )}
    </PageShell>
  )
}

/* ─────────────────────── Step row rendering ─────────────────────── */

interface StepDescriptor {
  icon: typeof Globe
  label: string
  detail?: string
  body?: string
  secret?: boolean
}

function describe(step: Record<string, unknown>): StepDescriptor {
  const action = String(step.action ?? '?')
  const s = (k: string): string | undefined => {
    const v = step[k]
    return v == null ? undefined : String(v)
  }
  switch (action) {
    case 'navigate':
      return {
        icon: Globe,
        label: '페이지 이동',
        body: s('url'),
      }
    case 'click_text': {
      const nth = Number(step.nth ?? 0)
      return {
        icon: MousePointerClick,
        label: '텍스트 클릭',
        detail: nth > 0 ? `${nth + 1}번째 일치` : undefined,
        body: s('target'),
      }
    }
    case 'click_at':
      return {
        icon: Compass,
        label: '좌표 클릭',
        body: `(${s('x') ?? '?'}, ${s('y') ?? '?'})`,
      }
    case 'type': {
      const pw = Boolean(step.is_password)
      return {
        icon: pw ? Lock : TypeIcon,
        label: pw ? '비밀번호 입력' : '텍스트 입력',
        detail: s('selector'),
        body: pw ? '⟨사용자 입력 — 저장되지 않음⟩' : s('value'),
        secret: pw,
      }
    }
    case 'wait_for':
      return {
        icon: Hourglass,
        label: '대기',
        detail: `≤ ${s('timeout_ms') ?? '?'}ms`,
        body: s('selector'),
      }
    case 'extract':
      return {
        icon: ScanLine,
        label: '데이터 추출',
        body: s('selector'),
      }
    default:
      return {
        icon: Compass,
        label: action,
        body: JSON.stringify(step),
      }
  }
}

function StepRow({
  index,
  step,
}: {
  index: number
  step: Record<string, unknown>
}) {
  const d = describe(step)
  return (
    <li className="border-t border-[var(--color-line)] first:border-t-0">
      <div className="flex items-start gap-4 px-5 py-3.5">
        <span className={cn('w-7 flex-shrink-0 tabular-nums', TYPE.metaValue)}>
          {String(index).padStart(2, '0')}
        </span>
        <span
          className={cn(
            'grid h-8 w-8 flex-shrink-0 place-items-center rounded-md',
            'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]',
            d.secret && 'bg-[var(--color-warn-soft)] text-[var(--color-warn)]',
          )}
        >
          <d.icon className="h-3.5 w-3.5 stroke-[1.75]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className={cn(TYPE.rowTitle)}>{d.label}</span>
            {d.detail && (
              <span className={cn(TYPE.metaValue, 'truncate')}>{d.detail}</span>
            )}
          </div>
          {d.body && (
            <p
              className={cn(
                'mt-0.5 break-all font-mono text-[12px]',
                d.secret
                  ? 'text-[var(--color-warn)]'
                  : 'text-[var(--color-ink-soft)]',
              )}
            >
              {d.body}
            </p>
          )}
        </div>
      </div>
    </li>
  )
}
