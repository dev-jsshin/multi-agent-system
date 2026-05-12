import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Plus, Trash2 } from 'lucide-react'
import {
  createWorkflow,
  listWorkflows,
  updateWorkflow,
  type WorkflowEdge,
  type WorkflowNodeFull,
} from '@/api/workflows'
import { fetchHealth } from '@/api/catalog'
import { Modal } from './Modal'
import {
  ErrorBanner,
  Field,
  GhostButton,
  Select,
  TextInput,
} from './form-controls'
import { cn } from '@/lib/cn'

interface Props {
  editing: string | null
  readOnly?: boolean
  onClose: () => void
  onSaved: () => void
}

const NAME_PATTERN = /^[a-zA-Z0-9_-]+$/

export function WorkflowForm({ editing, readOnly, onClose, onSaved }: Props) {
  const isEdit = !!editing
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [leafAgents, setLeafAgents] = useState<string[]>([])

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [nodes, setNodes] = useState<WorkflowNodeFull[]>([])
  const [edges, setEdges] = useState<WorkflowEdge[]>([])

  useEffect(() => {
    let cancel = false
    ;(async () => {
      try {
        const [health, allWorkflows] = await Promise.all([fetchHealth(), listWorkflows()])
        if (cancel) return
        setLeafAgents(health.agents.filter((a) => a.kind === 'agent').map((a) => a.name))
        if (isEdit) {
          const wf = allWorkflows.find((w) => w.name === editing)
          if (wf) {
            setName(wf.name)
            setDescription(wf.description ?? '')
            setNodes(wf.nodes)
            setEdges(wf.edges)
          } else {
            setError(`워크플로우 ${editing} 를 찾지 못했습니다.`)
          }
        }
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
    if (isEdit || !name) return null
    if (!NAME_PATTERN.test(name)) return '영문/숫자/_/- 만 사용 가능합니다.'
    return null
  }, [name, isEdit])

  const nodeOptions = useMemo(
    () => [
      { value: '__start__', label: '__start__ (시작)' },
      ...nodes.map((n) => ({ value: n.id, label: n.id })),
      { value: '__end__', label: '__end__ (끝)' },
    ],
    [nodes],
  )

  const hasEntry = edges.some((e) => e.from === '__start__')
  const canSubmit =
    !readOnly &&
    !busy &&
    !loading &&
    name.length > 0 &&
    !nameError &&
    nodes.length > 0 &&
    edges.length > 0 &&
    hasEntry &&
    nodes.every((n) => n.id && n.agent)

  const addNode = () => {
    const id = nextNodeId(nodes)
    setNodes([...nodes, { id, agent: leafAgents[0] ?? '', label: id }])
  }
  const removeNode = (idx: number) => {
    const removed = nodes[idx]!.id
    setNodes(nodes.filter((_, i) => i !== idx))
    setEdges(edges.filter((e) => e.from !== removed && e.to !== removed))
  }
  const updateNode = (idx: number, patch: Partial<WorkflowNodeFull>) => {
    setNodes(nodes.map((n, i) => (i === idx ? { ...n, ...patch } : n)))
  }

  const addEdge = () => {
    setEdges([...edges, { from: '__start__', to: nodes[0]?.id ?? '__end__' }])
  }
  const removeEdge = (idx: number) => setEdges(edges.filter((_, i) => i !== idx))
  const updateEdge = (idx: number, patch: Partial<WorkflowEdge>) => {
    setEdges(edges.map((e, i) => (i === idx ? { ...e, ...patch } : e)))
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    try {
      const payload = {
        name,
        description: description.trim() || null,
        nodes,
        edges,
      }
      if (isEdit) await updateWorkflow(name, payload)
      else await createWorkflow(payload)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={
        readOnly
          ? `워크플로우 보기 — ${editing}`
          : isEdit
            ? `워크플로우 편집 — ${editing}`
            : '새 워크플로우'
      }
      subtitle={
        readOnly
          ? 'YAML 빌트인 워크플로우는 편집할 수 없습니다.'
          : '노드는 leaf 에이전트만 참조할 수 있습니다. 엣지에는 __start__ 와 __end__ 사이의 경로가 반드시 있어야 합니다.'
      }
      width="xl"
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>{readOnly ? '닫기' : '취소'}</GhostButton>
          {!readOnly && (
            <button
              form="workflow-form"
              type="submit"
              disabled={!canSubmit}
              className={cn(
                'rounded-md px-3 py-1.5 text-[12px] font-bold transition-colors',
                !canSubmit
                  ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
                  : 'bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)]',
              )}
            >
              {busy ? '저장 중…' : isEdit ? '변경 저장' : '워크플로우 만들기'}
            </button>
          )}
        </>
      }
    >
      {loading ? (
        <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      ) : (
        <form id="workflow-form" onSubmit={submit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="grid grid-cols-2 gap-3">
            <Field label="이름" required error={nameError}>
              <TextInput
                value={name}
                onChange={setName}
                placeholder="research_then_write"
                disabled={isEdit || readOnly}
              />
            </Field>
            <Field label="설명">
              <TextInput value={description} onChange={setDescription} disabled={readOnly} />
            </Field>
          </div>

          {/* 노드 섹션 */}
          <section className="space-y-2">
            <SectionHeader
              label="노드"
              count={nodes.length}
              hint="leaf 에이전트만 참조 가능."
              action={
                readOnly ? null : (
                  <button
                    type="button"
                    onClick={addNode}
                    disabled={leafAgents.length === 0}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors',
                      leafAgents.length === 0
                        ? 'cursor-not-allowed text-[var(--color-ink-ghost)]'
                        : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)] hover:bg-[var(--color-brand)] hover:text-white',
                    )}
                  >
                    <Plus className="h-3 w-3 stroke-[2.25]" />
                    노드
                  </button>
                )
              }
            />
            {nodes.length === 0 ? (
              <p className="rounded-md border border-dashed border-[var(--color-line)] px-3 py-4 text-center text-[11.5px] text-[var(--color-ink-faint)]">
                아직 노드가 없습니다. {readOnly ? '' : '"노드" 버튼을 눌러 추가하세요.'}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {nodes.map((n, idx) => (
                  <li
                    key={idx}
                    className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-2.5 py-1.5"
                  >
                    <TextInput
                      value={n.id}
                      onChange={(v) => updateNode(idx, { id: v })}
                      placeholder="node id"
                      disabled={readOnly}
                    />
                    <Select
                      value={n.agent}
                      onChange={(v) => updateNode(idx, { agent: v })}
                      options={leafAgents.map((a) => ({ value: a, label: a }))}
                      disabled={readOnly}
                    />
                    <TextInput
                      value={n.label}
                      onChange={(v) => updateNode(idx, { label: v })}
                      placeholder="label (선택)"
                      disabled={readOnly}
                    />
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removeNode(idx)}
                        aria-label="노드 삭제"
                        className="grid h-7 w-7 place-items-center rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]"
                      >
                        <Trash2 className="h-3 w-3 stroke-[1.75]" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 엣지 섹션 */}
          <section className="space-y-2">
            <SectionHeader
              label="엣지"
              count={edges.length}
              hint="__start__ → ... → __end__ 경로가 적어도 하나 있어야 합니다."
              action={
                readOnly ? null : (
                  <button
                    type="button"
                    onClick={addEdge}
                    disabled={nodes.length === 0}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors',
                      nodes.length === 0
                        ? 'cursor-not-allowed text-[var(--color-ink-ghost)]'
                        : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)] hover:bg-[var(--color-brand)] hover:text-white',
                    )}
                  >
                    <Plus className="h-3 w-3 stroke-[2.25]" />
                    엣지
                  </button>
                )
              }
            />
            {edges.length === 0 ? (
              <p className="rounded-md border border-dashed border-[var(--color-line)] px-3 py-4 text-center text-[11.5px] text-[var(--color-ink-faint)]">
                연결을 추가해 흐름을 정의하세요.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {edges.map((edge, idx) => (
                  <li
                    key={idx}
                    className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-2.5 py-1.5"
                  >
                    <Select
                      value={edge.from}
                      onChange={(v) => updateEdge(idx, { from: v })}
                      options={nodeOptions}
                      disabled={readOnly}
                    />
                    <ArrowRight className="h-3 w-3 stroke-[1.75] text-[var(--color-ink-faint)]" />
                    <Select
                      value={edge.to}
                      onChange={(v) => updateEdge(idx, { to: v })}
                      options={nodeOptions}
                      disabled={readOnly}
                    />
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removeEdge(idx)}
                        aria-label="엣지 삭제"
                        className="grid h-7 w-7 place-items-center rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]"
                      >
                        <Trash2 className="h-3 w-3 stroke-[1.75]" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {edges.length > 0 && !hasEntry && (
              <p className="text-[10.5px] text-[var(--color-stop)]">
                __start__ 에서 출발하는 엣지가 필요합니다.
              </p>
            )}
          </section>
        </form>
      )}
    </Modal>
  )
}

function SectionHeader({
  label,
  count,
  hint,
  action,
}: {
  label: string
  count: number
  hint?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--color-ink-soft)]">
        {label}
      </span>
      <span className="font-mono text-[10.5px] tabular-nums text-[var(--color-ink-faint)]">
        {count}
      </span>
      {hint && (
        <span className="break-keep flex-1 truncate text-[10.5px] text-[var(--color-ink-faint)]">
          {hint}
        </span>
      )}
      {action}
    </div>
  )
}

function nextNodeId(nodes: WorkflowNodeFull[]): string {
  const used = new Set(nodes.map((n) => n.id))
  let i = nodes.length + 1
  while (used.has(`n${i}`)) i++
  return `n${i}`
}
