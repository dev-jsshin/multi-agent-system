import { useEffect, useMemo, useState } from 'react'
import { Bot, GitBranch, Repeat } from 'lucide-react'
import { CatalogMutationError, createAgent, updateAgent } from '@/api/admin'
import { fetchAgentDetail } from '@/api/agents'
import { fetchKnowledge } from '@/api/knowledge'
import { fetchMCP } from '@/api/mcp'
import { Modal } from '@/components/Modal'
import {
  ChipPicker,
  Field,
  FormError,
  inputClass,
  selectClass,
  textareaClass,
} from '@/components/forms/form-primitives'
import { useAdminToken } from '@/state/admin-token'
import { cn } from '@/lib/cn'
import type { AgentInfo, AgentKind, AgentUpsert, HealthResponse } from '@/types'

interface AgentFormProps {
  open: boolean
  mode: 'create' | 'edit'
  /** When mode='edit' the form prefills from /agents/{name}. */
  editName?: string | null
  health: HealthResponse | null
  onClose: () => void
  onSaved: () => void
}

const KIND_OPTIONS: { value: AgentKind; label: string; hint: string; icon: typeof Bot }[] = [
  { value: 'agent', label: '단일 에이전트', hint: '도구·지식 사용 가능', icon: Bot },
  {
    value: 'supervisor',
    label: '슈퍼바이저',
    hint: '한 번 라우팅 후 종료',
    icon: GitBranch,
  },
  {
    value: 'orchestrator',
    label: '오케스트레이터',
    hint: '반복 라우팅 (FINISH 까지)',
    icon: Repeat,
  },
]

export function AgentForm({
  open,
  mode,
  editName,
  health,
  onClose,
  onSaved,
}: AgentFormProps) {
  const { token } = useAdminToken()
  const [draft, setDraft] = useState<AgentUpsert>(() => emptyDraft())
  const [knowledgeBases, setKnowledgeBases] = useState<string[]>([])
  const [mcpServers, setMcpServers] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadingDetail, setLoadingDetail] = useState(false)

  // Load referenceable catalogs (KB, MCP) once when the form opens
  useEffect(() => {
    if (!open) return
    const ac = new AbortController()
    Promise.all([
      fetchKnowledge(ac.signal).then((kbs) => setKnowledgeBases(kbs.map((k) => k.name))),
      fetchMCP(ac.signal).then((c) => setMcpServers(c.servers.map((s) => s.name))),
    ]).catch(() => {
      /* surfaced inline if user tries to select something missing */
    })
    return () => ac.abort()
  }, [open])

  // Prefill on edit
  useEffect(() => {
    if (!open) return
    setError(null)
    if (mode === 'edit' && editName) {
      setLoadingDetail(true)
      const ac = new AbortController()
      fetchAgentDetail(editName, ac.signal)
        .then((d) =>
          setDraft({
            name: d.name,
            kind: d.kind,
            model: d.model,
            temperature: d.temperature,
            prompt: d.prompt,
            description: d.description,
            delegates_to: d.delegates_to,
            mcp_servers: d.mcp_servers,
            knowledge: d.knowledge,
            max_iterations: d.max_iterations ?? 6,
          }),
        )
        .catch((e: Error) => setError(`불러오기 실패: ${e.message}`))
        .finally(() => setLoadingDetail(false))
      return () => ac.abort()
    }
    setDraft(emptyDraft(health?.models?.[0]))
  }, [open, mode, editName, health])

  const leafAgentOptions = useMemo(() => {
    const all = (health?.agents ?? []).filter((a) => a.kind === 'agent')
    return all.map((a: AgentInfo) => ({
      value: a.name,
      label: a.name,
      hint: a.source === 'db' ? '사용자 정의' : undefined,
      // Disable self-reference if editing this agent
      disabled: mode === 'edit' && a.name === editName,
    }))
  }, [editName, health, mode])

  const isRouter = draft.kind !== 'agent'

  const submit = async () => {
    if (!token) {
      setError('관리자 토큰이 설정되어 있지 않습니다.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      // Strip empty knowledge / mcp / delegate slots
      const payload: AgentUpsert = {
        ...draft,
        name: draft.name.trim(),
        description: draft.description?.trim() || null,
        delegates_to: isRouter ? draft.delegates_to.filter(Boolean) : [],
        mcp_servers: isRouter ? [] : draft.mcp_servers.filter(Boolean),
        knowledge: isRouter ? [] : draft.knowledge.filter(Boolean),
      }
      if (mode === 'create') await createAgent(token, payload)
      else await updateAgent(token, editName!, payload)
      onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof CatalogMutationError ? e.detail : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'create' ? '새 에이전트' : `에이전트 수정 — ${editName ?? ''}`}
      subtitle={
        mode === 'create'
          ? '이름이 기존 내장(YAML) 에이전트와 같으면 그것을 덮어씁니다 (DB 가 우선).'
          : '저장하면 즉시 모든 사용자에게 반영됩니다.'
      }
      width="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:text-[var(--color-ink)] disabled:opacity-60"
          >
            취소
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || loadingDetail || !draft.name.trim() || !draft.model || !draft.prompt.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 py-1.5 text-[12px] font-bold text-white shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)] disabled:cursor-not-allowed disabled:bg-[var(--color-ink-ghost)] disabled:shadow-none"
          >
            {busy ? '저장 중…' : mode === 'create' ? '생성' : '저장'}
          </button>
        </>
      }
    >
      {loadingDetail ? (
        <p className="py-6 text-center text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      ) : (
        <div className="flex flex-col gap-5">
          <FormError error={error} />

          <div className="grid grid-cols-2 gap-4">
            <Field label="이름" required hint="영숫자·하이픈·언더스코어">
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                disabled={mode === 'edit'}
                placeholder="예: support_router"
                className={cn(inputClass, 'font-mono', mode === 'edit' && 'opacity-60')}
              />
            </Field>
            <Field label="모델" required hint=".env 에 설정된 키만 호출 가능">
              <select
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                className={selectClass}
              >
                {(health?.models ?? []).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="역할">
            <div className="grid grid-cols-3 gap-1.5">
              {KIND_OPTIONS.map((k) => {
                const on = draft.kind === k.value
                const Icon = k.icon
                return (
                  <button
                    key={k.value}
                    type="button"
                    onClick={() => setDraft({ ...draft, kind: k.value })}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-md border px-2.5 py-2 text-left transition-colors',
                      on
                        ? 'border-[var(--color-brand)]/45 bg-[var(--color-brand-soft)]/60'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-line-strong)]',
                    )}
                  >
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 text-[12px] font-bold',
                        on ? 'text-[var(--color-brand-deep)]' : 'text-[var(--color-ink)]',
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
                      {k.label}
                    </span>
                    <span className="break-keep text-[10.5px] text-[var(--color-ink-faint)]">
                      {k.hint}
                    </span>
                  </button>
                )
              })}
            </div>
          </Field>

          <Field label="설명" hint="목록·홈에 표시되는 한 줄">
            <input
              type="text"
              value={draft.description ?? ''}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="이 에이전트가 어떤 일을 하는지 한 문장"
              className={inputClass}
            />
          </Field>

          <Field
            label="시스템 프롬프트"
            required
            hint="LLM 에 처음 주입되는 system 메시지"
          >
            <textarea
              value={draft.prompt}
              onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
              placeholder="You are ..."
              className={textareaClass}
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Temperature" hint="0.0 → 결정적, 2.0 → 매우 무작위">
              <input
                type="number"
                step="0.1"
                min="0"
                max="2"
                value={draft.temperature}
                onChange={(e) =>
                  setDraft({ ...draft, temperature: Number(e.target.value) })
                }
                className={cn(inputClass, 'font-mono')}
              />
            </Field>
            {draft.kind === 'orchestrator' && (
              <Field label="최대 반복" hint="이 횟수 넘기면 강제 FINISH">
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={draft.max_iterations}
                  onChange={(e) =>
                    setDraft({ ...draft, max_iterations: Number(e.target.value) })
                  }
                  className={cn(inputClass, 'font-mono')}
                />
              </Field>
            )}
          </div>

          {isRouter ? (
            <Field
              label="위임 대상 (delegates_to)"
              required
              hint="라우터가 라우팅할 단일 에이전트들"
            >
              <ChipPicker
                options={leafAgentOptions}
                value={draft.delegates_to}
                onChange={(next) => setDraft({ ...draft, delegates_to: next })}
                empty="등록된 단일 에이전트가 없습니다."
              />
            </Field>
          ) : (
            <>
              <Field label="MCP 도구 (mcp_servers)" hint="이 에이전트에 노출할 서버">
                <ChipPicker
                  options={mcpServers.map((n) => ({ value: n, label: n }))}
                  value={draft.mcp_servers}
                  onChange={(next) => setDraft({ ...draft, mcp_servers: next })}
                  empty="등록된 MCP 서버가 없습니다."
                />
              </Field>
              <Field
                label="지식 베이스 (knowledge)"
                hint="각 베이스가 search_<이름> 도구로 노출됨"
              >
                <ChipPicker
                  options={knowledgeBases.map((n) => ({ value: n, label: n }))}
                  value={draft.knowledge}
                  onChange={(next) => setDraft({ ...draft, knowledge: next })}
                  empty="등록된 지식 베이스가 없습니다."
                />
              </Field>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}

function emptyDraft(defaultModel?: string): AgentUpsert {
  return {
    name: '',
    kind: 'agent',
    model: defaultModel ?? '',
    temperature: 0,
    prompt: '',
    description: '',
    delegates_to: [],
    mcp_servers: [],
    knowledge: [],
    max_iterations: 6,
  }
}
