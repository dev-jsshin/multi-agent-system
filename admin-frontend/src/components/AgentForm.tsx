import { useEffect, useMemo, useState } from 'react'
import { createAgent, fetchAgentDetail, updateAgent } from '@/api/agents'
import { fetchHealth, fetchKnowledgeBases, fetchMcpServers } from '@/api/catalog'
import { Modal } from './Modal'
import {
  ErrorBanner,
  Field,
  GhostButton,
  MultiSelectChips,
  NumberInput,
  Select,
  Textarea,
  TextInput,
} from './form-controls'
import type { AgentKind, AgentUpsert } from '@/types'

interface Props {
  /** 편집 대상 이름. 신규 등록이면 null. */
  editing: string | null
  /** 편집 대상이 yaml 출처이면 read-only 표시. */
  readOnly?: boolean
  onClose: () => void
  onSaved: () => void
}

const KIND_OPTIONS: Array<{ value: AgentKind; label: string }> = [
  { value: 'agent', label: 'agent — 단일 LLM (leaf)' },
  { value: 'supervisor', label: 'supervisor — 자식 위임' },
  { value: 'orchestrator', label: 'orchestrator — 반복 위임 (iterative)' },
]

const NAME_PATTERN = /^[a-zA-Z0-9_-]+$/

export function AgentForm({ editing, readOnly, onClose, onSaved }: Props) {
  const isEdit = !!editing
  const [loading, setLoading] = useState(isEdit)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // catalog 옵션
  const [models, setModels] = useState<string[]>([])
  const [agentNames, setAgentNames] = useState<string[]>([])
  const [mcpNames, setMcpNames] = useState<string[]>([])
  const [kbNames, setKbNames] = useState<string[]>([])

  // form state
  const [name, setName] = useState('')
  const [kind, setKind] = useState<AgentKind>('agent')
  const [model, setModel] = useState('')
  const [temperature, setTemperature] = useState(0)
  const [description, setDescription] = useState('')
  const [prompt, setPrompt] = useState('')
  const [delegatesTo, setDelegatesTo] = useState<string[]>([])
  const [mcpServers, setMcpServers] = useState<string[]>([])
  const [knowledge, setKnowledge] = useState<string[]>([])
  const [maxIterations, setMaxIterations] = useState(6)

  // 카탈로그 + 편집 대상 로드
  useEffect(() => {
    let cancel = false
    ;(async () => {
      try {
        const [h, mcp, kb] = await Promise.all([
          fetchHealth(),
          fetchMcpServers().catch(() => []),
          fetchKnowledgeBases().catch(() => []),
        ])
        if (cancel) return
        setModels(h.models)
        setAgentNames(h.agents.map((a) => a.name))
        setMcpNames(mcp.map((s) => s.name))
        setKbNames(kb.map((b) => b.name))
        if (!isEdit && !model && h.models.length) setModel(h.models[0]!)
      } catch (e) {
        if (!cancel) setError((e as Error).message)
      }
      if (!isEdit) {
        setLoading(false)
        return
      }
      try {
        const d = await fetchAgentDetail(editing!)
        if (cancel) return
        setName(d.name)
        setKind(d.kind)
        setModel(d.model)
        setTemperature(d.temperature)
        setDescription(d.description ?? '')
        setPrompt(d.prompt)
        setDelegatesTo(d.delegates_to)
        setMcpServers(d.mcp_servers)
        setKnowledge(d.knowledge)
        setMaxIterations(d.max_iterations ?? 6)
      } catch (e) {
        if (!cancel) setError((e as Error).message)
      } finally {
        if (!cancel) setLoading(false)
      }
    })()
    return () => {
      cancel = true
    }
  }, [editing, isEdit])

  const nameError = useMemo(() => {
    if (isEdit) return null
    if (!name) return null
    if (!NAME_PATTERN.test(name)) return '영문/숫자/_/- 만 사용 가능합니다.'
    if (name.length > 80) return '80자 이내로 입력하세요.'
    return null
  }, [name, isEdit])

  const canSubmit =
    !readOnly &&
    !busy &&
    !loading &&
    name.length > 0 &&
    !nameError &&
    model.length > 0 &&
    prompt.trim().length > 0

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    const payload: AgentUpsert = {
      name,
      kind,
      model,
      temperature,
      prompt,
      description: description.trim() || null,
      delegates_to: delegatesTo,
      mcp_servers: mcpServers,
      knowledge,
      max_iterations: maxIterations,
    }
    try {
      if (isEdit) await updateAgent(name, payload)
      else await createAgent(payload)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // 위임 후보 — 자기 자신 제외
  const delegateOptions = agentNames
    .filter((n) => n !== name)
    .map((n) => ({ value: n, label: n }))
  const mcpOptions = mcpNames.map((n) => ({ value: n, label: n }))
  const kbOptions = kbNames.map((n) => ({ value: n, label: n }))

  return (
    <Modal
      title={readOnly ? `에이전트 보기 — ${editing}` : isEdit ? `에이전트 편집 — ${editing}` : '새 에이전트'}
      subtitle={
        readOnly
          ? 'YAML 빌트인 에이전트는 편집할 수 없습니다. 같은 이름으로 새 DB 에이전트를 만들면 덮어쓰기됩니다.'
          : isEdit
            ? 'DB 에 저장된 에이전트를 수정합니다. 저장 즉시 적용됩니다.'
            : '폴더 추가 없이 DB 만으로 새 에이전트를 등록합니다.'
      }
      width="lg"
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>{readOnly ? '닫기' : '취소'}</GhostButton>
          {!readOnly && (
            <button
              form="agent-form"
              type="submit"
              disabled={!canSubmit}
              className={
                'rounded-md px-3 py-1.5 text-[12px] font-bold transition-colors ' +
                (!canSubmit
                  ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
                  : 'bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)]')
              }
            >
              {busy ? '저장 중…' : isEdit ? '변경 저장' : '에이전트 만들기'}
            </button>
          )}
        </>
      }
    >
      {loading ? (
        <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      ) : (
        <form id="agent-form" onSubmit={submit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="grid grid-cols-2 gap-3">
            <Field label="이름" required error={nameError}>
              <TextInput
                value={name}
                onChange={setName}
                placeholder="my_agent"
                disabled={isEdit || readOnly}
              />
            </Field>
            <Field label="종류" required>
              <Select<AgentKind>
                value={kind}
                onChange={setKind}
                options={KIND_OPTIONS}
                disabled={readOnly}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="모델" required>
              <Select
                value={model}
                onChange={setModel}
                options={models.map((m) => ({ value: m, label: m }))}
                disabled={readOnly}
              />
            </Field>
            <Field label="Temperature" hint="0 = deterministic, 1 = creative">
              <NumberInput
                value={temperature}
                onChange={setTemperature}
                step={0.1}
                min={0}
                max={2}
                disabled={readOnly}
              />
            </Field>
          </div>

          <Field
            label="설명"
            hint="사용자에게 보이는 한 줄 설명. 슈퍼바이저가 위임 판단할 때도 참고합니다."
          >
            <TextInput value={description} onChange={setDescription} disabled={readOnly} />
          </Field>

          <Field
            label="시스템 프롬프트"
            required
            hint="Markdown 가능. 런타임에 현재 시각 헤더가 자동으로 prepend 됩니다."
          >
            <Textarea
              value={prompt}
              onChange={setPrompt}
              rows={10}
              mono
              placeholder="당신은 ..."
            />
          </Field>

          {kind === 'orchestrator' && (
            <Field label="최대 반복" hint="이 에이전트가 라우팅 결정을 내릴 수 있는 최대 횟수.">
              <NumberInput
                value={maxIterations}
                onChange={setMaxIterations}
                step={1}
                min={1}
                max={20}
                disabled={readOnly}
              />
            </Field>
          )}

          {(kind === 'supervisor' || kind === 'orchestrator') && (
            <Field
              label="위임 대상"
              hint="이 에이전트가 호출할 수 있는 하위 leaf 에이전트들. 이름이 보이지 않으면 먼저 그 에이전트를 만드세요."
            >
              <MultiSelectChips
                options={delegateOptions}
                value={delegatesTo}
                onChange={readOnly ? () => {} : setDelegatesTo}
                emptyLabel="다른 에이전트가 없습니다."
              />
            </Field>
          )}

          <Field
            label="MCP 도구"
            hint="이 에이전트가 사용할 MCP 서버. 도구는 서버 단위로 로드됩니다."
          >
            <MultiSelectChips
              options={mcpOptions}
              value={mcpServers}
              onChange={readOnly ? () => {} : setMcpServers}
              emptyLabel="등록된 MCP 서버가 없습니다."
            />
          </Field>

          <Field
            label="지식 베이스"
            hint="검색 시 이 에이전트가 자동 retrieval 할 RAG 베이스."
          >
            <MultiSelectChips
              options={kbOptions}
              value={knowledge}
              onChange={readOnly ? () => {} : setKnowledge}
              emptyLabel="등록된 지식 베이스가 없습니다."
            />
          </Field>
        </form>
      )}
    </Modal>
  )
}
