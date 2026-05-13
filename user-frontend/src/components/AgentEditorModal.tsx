import { useEffect, useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Modal } from '@/components/Modal'
import {
  createAgent,
  fetchAgentDetail,
  fetchAgentTemplates,
  updateAgent,
} from '@/api/agents'
import { cn } from '@/lib/cn'
import type { AgentDetail, AgentTemplate, AgentUpsert, HealthResponse } from '@/types'

interface Props {
  open: boolean
  onClose: () => void
  /** 편집 모드면 그 에이전트 이름. null/undefined = 신규 생성. */
  editingName?: string | null
  /** /health 응답 — 모델 목록과 delegate 후보용. */
  health: HealthResponse | null
  /** 생성/수정 성공 시 외부 list 새로고침 트리거. */
  onSaved: (saved: AgentDetail) => void
}

type Step = 'pick' | 'form'

const EMPTY_FORM: AgentUpsert = {
  name: '',
  kind: 'agent',
  model: 'gemini-3-pro',
  temperature: 0,
  prompt: '',
  description: '',
  delegates_to: [],
  mcp_servers: [],
  knowledge: [],
  max_iterations: 6,
}

export function AgentEditorModal({
  open,
  onClose,
  editingName,
  health,
  onSaved,
}: Props) {
  const isEdit = !!editingName
  const [step, setStep] = useState<Step>(isEdit ? 'form' : 'pick')
  const [templates, setTemplates] = useState<AgentTemplate[]>([])
  const [form, setForm] = useState<AgentUpsert>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // open 될 때마다 상태 초기화 + 편집 모드면 기존 데이터 로드
  useEffect(() => {
    if (!open) return
    setError(null)
    setSaving(false)
    if (isEdit && editingName) {
      setStep('form')
      void fetchAgentDetail(editingName).then((d) => {
        setForm({
          name: d.name,
          kind: d.kind,
          model: d.model,
          temperature: d.temperature,
          prompt: d.prompt,
          description: d.description ?? '',
          delegates_to: d.delegates_to,
          mcp_servers: d.mcp_servers,
          knowledge: d.knowledge,
          max_iterations: d.max_iterations ?? 6,
        })
      })
    } else {
      setStep('pick')
      setForm(EMPTY_FORM)
      void fetchAgentTemplates().then(setTemplates).catch(() => setTemplates([]))
    }
  }, [open, isEdit, editingName])

  const models = health?.models ?? []
  const allAgentNames = useMemo(
    () => (health?.agents ?? []).map((a) => a.name),
    [health],
  )
  // delegate 후보 — 본인 외 모든 에이전트
  const delegateCandidates = useMemo(
    () => allAgentNames.filter((n) => n !== form.name),
    [allAgentNames, form.name],
  )

  const pickTemplate = (t: AgentTemplate) => {
    setForm({
      name: '',
      kind: t.kind,
      model: t.model,
      temperature: t.temperature,
      prompt: t.prompt,
      description: t.description ?? t.tagline,
      delegates_to: t.delegates_to ?? [],
      mcp_servers: t.mcp_servers ?? [],
      knowledge: t.knowledge ?? [],
      max_iterations: t.max_iterations ?? 6,
    })
    setStep('form')
  }

  const submit = async () => {
    setError(null)
    if (!form.name.match(/^[a-zA-Z0-9_-]+$/)) {
      setError('이름은 영문/숫자/_/- 만 가능합니다.')
      return
    }
    if (!form.prompt.trim()) {
      setError('프롬프트를 작성해주세요.')
      return
    }
    setSaving(true)
    try {
      const saved = isEdit
        ? await updateAgent(editingName!, form)
        : await createAgent(form)
      onSaved(saved)
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="max-w-3xl"
      title={isEdit ? '에이전트 편집' : '새 에이전트'}
      subtitle={
        step === 'pick'
          ? '템플릿을 선택하면 폼이 자동으로 채워집니다'
          : isEdit
            ? '이름은 변경할 수 없습니다'
            : '필요한 부분만 수정하고 저장하세요'
      }
      footer={
        step === 'form' ? (
          <div className="flex items-center justify-between gap-3">
            {!isEdit && (
              <button
                onClick={() => setStep('pick')}
                className="text-[12px] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              >
                ← 템플릿 다시 고르기
              </button>
            )}
            <div className="ml-auto flex items-center gap-2">
              {error && (
                <span className="text-[12px] text-[var(--color-stop)]">{error}</span>
              )}
              <button
                onClick={onClose}
                className="rounded-md border border-[var(--color-line)] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)]"
              >
                취소
              </button>
              <button
                onClick={submit}
                disabled={saving}
                className={cn(
                  'rounded-md bg-[var(--color-brand)] px-3 py-1.5 text-[12.5px] font-semibold text-white',
                  'hover:bg-[var(--color-brand-hover)] disabled:opacity-60',
                )}
              >
                {saving ? '저장 중…' : isEdit ? '저장' : '만들기'}
              </button>
            </div>
          </div>
        ) : null
      }
    >
      {step === 'pick' ? (
        <TemplateGrid templates={templates} onPick={pickTemplate} />
      ) : (
        <FormBody
          form={form}
          setForm={setForm}
          models={models}
          delegates={delegateCandidates}
          isEdit={isEdit}
        />
      )}
    </Modal>
  )
}

function TemplateGrid({
  templates,
  onPick,
}: {
  templates: AgentTemplate[]
  onPick: (t: AgentTemplate) => void
}) {
  if (templates.length === 0) {
    return (
      <div className="py-10 text-center text-[13px] text-[var(--color-ink-faint)]">
        템플릿을 불러오는 중…
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      {templates.map((t) => (
        <button
          key={t.id}
          onClick={() => onPick(t)}
          className={cn(
            'group flex flex-col items-start gap-2 rounded-xl border border-[var(--color-line)] bg-white p-4 text-left',
            'hover:border-[var(--color-brand)] hover:shadow-card-hover transition-all',
          )}
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 stroke-[1.75] text-[var(--color-brand)]" />
            <span className="text-[14px] font-bold text-[var(--color-ink)]">
              {t.title}
            </span>
          </div>
          <p className="break-keep text-[12.5px] leading-snug text-[var(--color-ink-soft)]">
            {t.tagline}
          </p>
          <div className="mt-1 flex items-center gap-1.5 text-[10.5px] font-mono uppercase text-[var(--color-ink-faint)]">
            <span>{t.kind}</span>
            <span>·</span>
            <span>{t.model}</span>
          </div>
        </button>
      ))}
    </div>
  )
}

function FormBody({
  form,
  setForm,
  models,
  delegates,
  isEdit,
}: {
  form: AgentUpsert
  setForm: (f: AgentUpsert) => void
  models: string[]
  delegates: string[]
  isEdit: boolean
}) {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-2 gap-3">
        <Field label="이름 (slug)">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            disabled={isEdit}
            placeholder="my_assistant"
            className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] font-mono text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none disabled:opacity-60"
          />
        </Field>
        <Field label="모델">
          <select
            value={form.model}
            onChange={(e) => setForm({ ...form, model: e.target.value })}
            className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
          >
            {models.length === 0 ? <option>{form.model}</option> : null}
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="설명">
        <input
          value={form.description ?? ''}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="이 에이전트가 하는 일을 한 줄로"
          className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
        />
      </Field>

      <div className="grid grid-cols-3 gap-3">
        <Field label="kind">
          <select
            value={form.kind}
            onChange={(e) =>
              setForm({ ...form, kind: e.target.value as AgentUpsert['kind'] })
            }
            className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
          >
            <option value="agent">agent</option>
            <option value="supervisor">supervisor</option>
            <option value="orchestrator">orchestrator</option>
          </select>
        </Field>
        <Field label="temperature">
          <input
            type="number"
            min={0}
            max={2}
            step={0.1}
            value={form.temperature}
            onChange={(e) =>
              setForm({ ...form, temperature: parseFloat(e.target.value) || 0 })
            }
            className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] font-mono text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
          />
        </Field>
        {form.kind === 'orchestrator' && (
          <Field label="max_iterations">
            <input
              type="number"
              min={1}
              max={20}
              value={form.max_iterations ?? 6}
              onChange={(e) =>
                setForm({
                  ...form,
                  max_iterations: parseInt(e.target.value, 10) || 6,
                })
              }
              className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] font-mono text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
            />
          </Field>
        )}
      </div>

      {(form.kind === 'supervisor' || form.kind === 'orchestrator') && (
        <Field
          label="delegate 대상 (supervisor 가 라우팅할 sub-agent 들)"
          hint="cmd/ctrl 클릭으로 다중 선택"
        >
          <select
            multiple
            value={form.delegates_to}
            onChange={(e) =>
              setForm({
                ...form,
                delegates_to: Array.from(e.target.selectedOptions, (o) => o.value),
              })
            }
            className="h-24 w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] font-mono text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
          >
            {delegates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field
        label="MCP 서버 (쉼표 구분)"
        hint="예: gws_mail, gws_drive"
      >
        <input
          value={form.mcp_servers.join(', ')}
          onChange={(e) =>
            setForm({
              ...form,
              mcp_servers: e.target.value
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
          className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] font-mono text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
        />
      </Field>

      <Field label="지식 베이스 (쉼표 구분)" hint="config/knowledge.yaml 의 KB 이름">
        <input
          value={form.knowledge.join(', ')}
          onChange={(e) =>
            setForm({
              ...form,
              knowledge: e.target.value
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
          className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] font-mono text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
        />
      </Field>

      <Field label="시스템 프롬프트">
        <textarea
          value={form.prompt}
          onChange={(e) => setForm({ ...form, prompt: e.target.value })}
          rows={10}
          className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-2 text-[12.5px] leading-relaxed font-mono text-[var(--color-ink)] focus:border-[var(--color-brand)] focus:outline-none"
        />
      </Field>
    </div>
  )
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <div className="mb-1 flex items-center gap-2">
        <span className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
          {label}
        </span>
        {hint && (
          <span className="text-[10.5px] text-[var(--color-ink-faint)]">{hint}</span>
        )}
      </div>
      {children}
    </label>
  )
}
