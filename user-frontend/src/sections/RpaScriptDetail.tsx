import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, MessagesSquare, Trash2 } from 'lucide-react'
import {
  deleteRpaScript,
  fetchRpaScript,
  rpaScriptExportUrl,
  updateRpaScript,
  type RpaScriptDetail as RpaScriptDetailRow,
} from '@/api/rpa'
import { RpaFlowEditor } from '@/components/rpa-editor/RpaFlowEditor'
import { normalizeSteps } from '@/components/rpa-editor/graph'
import type { Step } from '@/components/rpa-editor/step-fields'
import { TYPE } from '@/components/section-controls'
import { cn } from '@/lib/cn'

/**
 * `/rpa/:id` — 항상 시각 에디터.
 * 뷰 모드 / 편집 모드 구분 없음. 진입 = 편집. 헤더에 인라인 이름/설명 입력 +
 * 다운로드 / 삭제 / 저장 액션. 변경분은 명시적 "저장" 으로만 영속화 (그 외엔
 * 새로고침/이탈 시 사라짐).
 */
export function RpaScriptDetailSection() {
  const { id: idStr } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const id = Number(idStr)

  const [script, setScript] = useState<RpaScriptDetailRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [draftName, setDraftName] = useState('')
  const [draftDesc, setDraftDesc] = useState('')
  const [draftSteps, setDraftSteps] = useState<Step[]>([])
  const [saving, setSaving] = useState(false)

  const hydrate = useCallback((row: RpaScriptDetailRow) => {
    setScript(row)
    setDraftName(row.name)
    setDraftDesc(row.description ?? '')
    setDraftSteps(row.steps.map((s) => ({ ...s })) as Step[])
  }, [])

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
        hydrate(row)
        setError(null)
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
        setError((e as Error).message)
      } finally {
        setLoading(false)
      }
    },
    [id, hydrate],
  )

  useEffect(() => {
    const ctrl = new AbortController()
    void refresh(ctrl.signal)
    return () => ctrl.abort()
  }, [refresh])

  const saveDraft = async () => {
    if (!script) return
    if (!draftName.trim()) {
      window.alert('이름은 비울 수 없습니다.')
      return
    }
    setSaving(true)
    try {
      await updateRpaScript(script.id, {
        name: draftName.trim(),
        description: draftDesc.trim() || null,
        steps: normalizeSteps(draftSteps),
      })
      navigate('/rpa')
    } catch (e) {
      window.alert(`저장 실패: ${(e as Error).message}`)
      setSaving(false)
    }
  }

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

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--color-canvas)]">
      <div className="mx-auto w-full max-w-[1600px] flex-shrink-0 px-8 pt-6">
        <div className="mb-3">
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

        {error ? (
          <p className={cn('font-mono text-[12px]', 'text-[var(--color-stop)]')}>
            {error}
          </p>
        ) : loading || !script ? (
          <p className={cn(TYPE.caption)}>불러오는 중…</p>
        ) : (
          <EditorHeader
            name={draftName}
            desc={draftDesc}
            scriptId={script.id}
            saving={saving}
            onName={setDraftName}
            onDesc={setDraftDesc}
            onSave={saveDraft}
            onDelete={onDelete}
            onAskDesigner={() =>
              navigate('/rpa/new', {
                state: {
                  initialDraft: `자동화 id=${script.id} '${draftName}' 을(를) 수정하고 싶어. read_script 로 현재 내용 먼저 확인하고 어떻게 도와줄 수 있는지 알려줘.`,
                },
              })
            }
          />
        )}
      </div>

      {!error && !loading && script && (
        <div className="mx-auto mt-4 flex w-full min-h-0 max-w-[1600px] flex-1 px-8 pb-6">
          <RpaFlowEditor steps={draftSteps} onChange={setDraftSteps} />
        </div>
      )}
    </div>
  )
}

/* ─────────────────────── 헤더 ─────────────────────── */

function EditorHeader({
  name,
  desc,
  scriptId,
  saving,
  onName,
  onDesc,
  onSave,
  onDelete,
  onAskDesigner,
}: {
  name: string
  desc: string
  scriptId: number
  saving: boolean
  onName: (v: string) => void
  onDesc: (v: string) => void
  onSave: () => void
  onDelete: () => void
  onAskDesigner: () => void
}) {
  return (
    <header className="flex items-end justify-between gap-4 border-b border-[var(--color-line)] pb-5">
      <div className="min-w-0 flex-1">
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="자동화 이름"
          maxLength={120}
          className={cn(
            'w-full bg-transparent outline-none',
            'break-keep text-[22px] font-bold tracking-[-0.012em]',
            'text-[var(--color-ink)] placeholder:text-[var(--color-ink-ghost)]',
            'border-b border-transparent transition-colors',
            'focus:border-[var(--color-brand)]/40',
          )}
        />
        <input
          value={desc}
          onChange={(e) => onDesc(e.target.value)}
          placeholder="(선택) 이 자동화가 하는 일 한 줄 요약"
          maxLength={400}
          className={cn(
            'mt-1.5 w-full bg-transparent outline-none',
            'break-keep text-[13px] leading-relaxed',
            'text-[var(--color-ink-soft)] placeholder:text-[var(--color-ink-ghost)]',
            'border-b border-transparent transition-colors',
            'focus:border-[var(--color-brand)]/30',
          )}
        />
      </div>
      <div className="flex flex-shrink-0 items-center gap-2">
        <button
          onClick={onAskDesigner}
          title="복잡한 수정은 디자이너에게 자연어로 요청하는 게 빨라요"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5',
            'border border-[var(--color-line)] bg-[var(--color-surface)]',
            'text-[12.5px] font-semibold text-[var(--color-ink-soft)]',
            'transition-colors hover:border-[var(--color-brand)]/50',
            'hover:text-[var(--color-brand-deep)]',
          )}
        >
          <MessagesSquare className="h-3.5 w-3.5 stroke-[1.75]" />
          디자이너에게 수정 요청
        </button>
        <a
          href={rpaScriptExportUrl(scriptId)}
          download
          title="RPA Runner 용 JSON 다운로드"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5',
            'border border-[var(--color-line)] bg-[var(--color-surface)]',
            'text-[12.5px] font-semibold text-[var(--color-ink-soft)]',
            'transition-colors hover:border-[var(--color-brand)]/50',
            'hover:text-[var(--color-brand-deep)]',
          )}
        >
          <Download className="h-3.5 w-3.5 stroke-[1.75]" />
          다운로드
        </a>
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
        <button
          onClick={onSave}
          disabled={saving}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-4 py-1.5',
            'bg-[var(--color-brand)] text-[12.5px] font-bold text-white',
            'shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)]',
            'disabled:cursor-wait disabled:opacity-70',
          )}
        >
          {saving ? '저장 중…' : '저장'}
        </button>
      </div>
    </header>
  )
}
