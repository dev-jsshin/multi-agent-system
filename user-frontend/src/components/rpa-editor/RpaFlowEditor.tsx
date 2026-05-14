/**
 * RPA 시각 에디터 — 3-pane: 노드 팔레트 / 캔버스 / 컨트롤 패널.
 *
 * 사용자 흐름:
 *   1. 좌측 팔레트에서 액션 카드 클릭 → 캔버스 끝에 새 노드 추가
 *   2. 노드 클릭 → 우측 컨트롤 패널에 그 step 의 form 등장
 *   3. branch 노드는 then/else 가지로 분기, 캔버스에서 한눈에 흐름 파악
 *   4. 각 노드 hover 시 작은 ×/↑/↓ 액션 (선택 후 컨트롤 패널에서도 가능)
 *
 * 상태 단방향:
 *   외부 `steps` prop → `buildGraph()` → ReactFlow nodes/edges
 *   사용자 edit → tree update → 외부 `onChange(newSteps)` → re-render
 *
 * 시각 위치는 dagre 가 매번 자동 계산 — 사용자가 직접 옮기진 않음 (위/아래
 * 순서는 명시 버튼으로). 이게 RPA 의 sequential 본성에 부합.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Node,
  type NodeMouseHandler,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Plus,
  Trash2,
  X as XIcon,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { TYPE } from '../section-controls'
import {
  ACTION_CATALOG,
  ActionFields,
  describeStep,
  type ActionMeta,
  type Step,
} from './step-fields'
import {
  applyDagreLayout,
  buildGraph,
  getStepAtPath,
  idToPath,
  removeStepAtPath,
  updateStepAtPath,
  appendStepAtListPath,
  type StepPath,
} from './graph'
import { nodeTypes } from './StepNode'

interface RpaFlowEditorProps {
  steps: Step[]
  onChange: (next: Step[]) => void
}

export function RpaFlowEditor({ steps, onChange }: RpaFlowEditorProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // steps → nodes/edges (외부 prop 이 source of truth)
  const { nodes: rawNodes, edges } = useMemo(
    () => buildGraph(steps, { selectedId }),
    [steps, selectedId],
  )

  // dagre 로 위치 계산
  const positionedNodes = useMemo(
    () => applyDagreLayout(rawNodes, edges),
    [rawNodes, edges],
  )

  // ReactFlow 내부 상태 동기화 — 외부 변경 시 setNodes/setEdges 로 강제.
  const [nodes, setNodes, onNodesChange] = useNodesState(positionedNodes)
  const [reEdges, setReEdges, onEdgesChange] = useEdgesState(edges)

  useEffect(() => {
    setNodes(positionedNodes)
  }, [positionedNodes, setNodes])
  useEffect(() => {
    setReEdges(edges)
  }, [edges, setReEdges])

  const onNodeClick = useCallback<NodeMouseHandler>((_, node) => {
    setSelectedId(node.id)
  }, [])

  const onPaneClick = useCallback(() => {
    setSelectedId(null)
  }, [])

  const selectedPath: StepPath | null = selectedId ? idToPath(selectedId) : null
  const selectedStep = selectedPath ? getStepAtPath(steps, selectedPath) : null

  const updateSelected = (mutator: (step: Step) => Step) => {
    if (!selectedPath) return
    onChange(updateStepAtPath(steps, selectedPath, mutator))
  }

  const setFieldOnSelected = (key: string, value: unknown) => {
    updateSelected((s) => ({ ...s, [key]: value }))
  }

  const deleteSelected = () => {
    if (!selectedPath) return
    onChange(removeStepAtPath(steps, selectedPath))
    setSelectedId(null)
  }

  const duplicateSelected = () => {
    if (!selectedPath || !selectedStep) return
    // 같은 list 의 바로 뒤에 복제. branch 의 then/else 같은 nested list 도 지원.
    const parentListPath = selectedPath.slice(0, -1) as StepPath
    const indexInList = selectedPath[selectedPath.length - 1] as number
    onChange(insertAfterInTree(steps, parentListPath, indexInList, { ...deepClone(selectedStep) }))
  }

  const moveSelected = (delta: -1 | 1) => {
    if (!selectedPath) return
    const parentPath = selectedPath.slice(0, -1) as StepPath
    const indexInList = selectedPath[selectedPath.length - 1] as number
    onChange(swapInTree(steps, parentPath, indexInList, indexInList + delta))
  }

  // 팔레트에서 액션 카드 클릭 시 — 선택된 노드 다음에 (있다면) 또는 가장 적절한
  // 위치에 새 step 추가.
  const addStep = (meta: ActionMeta) => {
    const newStep = deepClone(meta.default)
    if (selectedPath) {
      // 선택 노드 바로 뒤 같은 리스트에 삽입
      const parentListPath = selectedPath.slice(0, -1) as StepPath
      const indexInList = selectedPath[selectedPath.length - 1] as number
      onChange(insertAfterInTree(steps, parentListPath, indexInList, newStep))
    } else {
      // top-level 끝에 append
      onChange(appendStepAtListPath(steps, [], newStep))
    }
  }

  return (
    <div
      className={cn(
        'relative grid w-full flex-1 overflow-hidden rounded-xl border border-[var(--color-line)]',
        'bg-[var(--color-canvas)] shadow-card',
        // 너비: 양옆 사이드바 + 가운데 가변. 좁은 모니터엔 사이드바 축소, 큰 모니터엔 확대.
        'grid-cols-[200px_1fr_320px] xl:grid-cols-[220px_1fr_360px] 2xl:grid-cols-[240px_1fr_400px]',
      )}
    >
      <NodePalette onAdd={addStep} />

      <div className="relative bg-[var(--color-canvas)]">
        <ReactFlow
          nodes={nodes}
          edges={reEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
          fitView
          fitViewOptions={{ padding: 0.3, maxZoom: 1.1 }}
          minZoom={0.4}
          maxZoom={1.5}
          proOptions={{ hideAttribution: true }}
          panOnDrag
          selectNodesOnDrag={false}
          nodesDraggable={false}
          nodesConnectable={false}
          edgesFocusable={false}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1.4}
            color="var(--color-line)"
          />
          <Controls
            position="bottom-right"
            showInteractive={false}
            className="!rounded-md !border !border-[var(--color-line)] !bg-[var(--color-surface)] !shadow-card"
          />
        </ReactFlow>

        {steps.length === 0 && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="break-keep max-w-[280px] text-center">
              <p className={cn('text-[13px] font-semibold', 'text-[var(--color-ink-soft)]')}>
                빈 자동화입니다
              </p>
              <p className={cn('mt-1', TYPE.caption)}>
                왼쪽 팔레트에서 액션을 골라 시작하세요.
              </p>
            </div>
          </div>
        )}
      </div>

      <ControlPanel
        selectedStep={selectedStep}
        selectedId={selectedId}
        onSetField={setFieldOnSelected}
        onDelete={deleteSelected}
        onDuplicate={duplicateSelected}
        onMoveUp={() => moveSelected(-1)}
        onMoveDown={() => moveSelected(1)}
        onClose={() => setSelectedId(null)}
        onAddToBranch={(which, meta) => {
          if (!selectedPath || !selectedStep) return
          // branch 의 then/else 또는 loop 의 do 배열 끝에 새 step 을 append.
          const next = updateStepAtPath(steps, selectedPath, (s) => {
            const list = (s[which] as Step[] | undefined) ?? []
            return { ...s, [which]: [...list, deepClone(meta.default)] }
          })
          onChange(next)
        }}
      />
    </div>
  )
}

/* ─────────────────── 좌측 노드 팔레트 ─────────────────── */

function NodePalette({ onAdd }: { onAdd: (meta: ActionMeta) => void }) {
  return (
    <aside className="flex flex-col border-r border-[var(--color-line)] bg-[var(--color-surface)]">
      <header className="border-b border-[var(--color-line)] px-4 py-3">
        <h3 className={cn(TYPE.sectionTitle)}>액션</h3>
        <p className={cn('break-keep mt-0.5', TYPE.caption)}>
          클릭해서 캔버스에 추가
        </p>
      </header>
      <ul className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-2 py-2">
        {ACTION_CATALOG.map((meta) => {
          const Icon = meta.icon
          const isBranch = meta.key === 'branch'
          return (
            <li key={meta.key}>
              <button
                type="button"
                onClick={() => onAdd(meta)}
                className={cn(
                  'group/p flex w-full items-center gap-2.5 rounded-md px-2 py-2',
                  'text-left transition-colors',
                  'hover:bg-[var(--color-brand-soft)]/60',
                )}
              >
                <span
                  className={cn(
                    'grid h-7 w-7 flex-shrink-0 place-items-center rounded-md transition-colors',
                    isBranch
                      ? 'bg-[var(--color-brand)]/15 text-[var(--color-brand-deep)] group-hover/p:bg-[var(--color-brand)]/25'
                      : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)] group-hover/p:bg-[var(--color-brand-soft)] group-hover/p:text-[var(--color-brand-deep)]',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    className={cn(
                      'truncate text-[12px] font-bold text-[var(--color-ink)]',
                      isBranch && 'text-[var(--color-brand-deep)]',
                    )}
                  >
                    {meta.label}
                  </div>
                  <div className="font-mono truncate text-[9.5px] text-[var(--color-ink-faint)]">
                    {meta.key}
                  </div>
                </div>
              </button>
            </li>
          )
        })}
      </ul>
      <footer className="border-t border-[var(--color-line)] bg-[var(--color-canvas)]/40 px-3 py-2.5">
        <p className={cn('break-keep', TYPE.caption)}>
          선택된 노드가 있으면 그 다음에, 없으면 끝에 추가됩니다.
        </p>
      </footer>
    </aside>
  )
}

/* ─────────────────── 우측 컨트롤 패널 ─────────────────── */

function ControlPanel({
  selectedStep,
  selectedId,
  onSetField,
  onDelete,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  onClose,
  onAddToBranch,
}: {
  selectedStep: Step | null
  selectedId: string | null
  onSetField: (key: string, value: unknown) => void
  onDelete: () => void
  onDuplicate: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onClose: () => void
  onAddToBranch: (which: 'then' | 'else' | 'do', meta: ActionMeta) => void
}) {
  if (!selectedStep || !selectedId) {
    return (
      <aside className="flex flex-col border-l border-[var(--color-line)] bg-[var(--color-surface)]">
        <header className="border-b border-[var(--color-line)] px-4 py-3">
          <h3 className={cn(TYPE.sectionTitle)}>속성</h3>
        </header>
        <div className="break-keep flex flex-1 items-center justify-center px-6 text-center">
          <p className={cn(TYPE.caption)}>
            캔버스에서 노드를 클릭하면 여기서 편집할 수 있어요.
          </p>
        </div>
      </aside>
    )
  }

  const d = describeStep(selectedStep)
  const Icon = d.icon

  return (
    <aside className="flex flex-col border-l border-[var(--color-line)] bg-[var(--color-surface)]">
      <header className="flex items-start gap-3 border-b border-[var(--color-line)] px-4 py-3">
        <span
          className={cn(
            'grid h-9 w-9 flex-shrink-0 place-items-center rounded-md',
            d.tone === 'warn'
              ? 'bg-[var(--color-warn-soft)] text-[var(--color-warn)]'
              : d.tone === 'branch'
                ? 'bg-[var(--color-brand)]/15 text-[var(--color-brand-deep)]'
                : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]',
          )}
        >
          <Icon className="h-4 w-4 stroke-[1.75]" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className={cn('break-keep', TYPE.sectionTitle)}>{d.label}</h3>
          <p className="font-mono mt-0.5 text-[10px] text-[var(--color-ink-faint)]">
            id: {selectedId}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="닫기"
          className="grid h-6 w-6 place-items-center rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <XIcon className="h-3.5 w-3.5 stroke-[2]" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-4 py-3">
        <ActionFields step={selectedStep} onSet={onSetField} />
        {selectedStep.action === 'branch' && (
          <div className="mt-4 border-t border-[var(--color-line)] pt-4">
            <h4 className={cn(TYPE.meta, 'mb-2')}>가지 편집</h4>
            <BranchAdder
              label="참 (then)"
              dotColor="var(--color-go)"
              count={
                Array.isArray(selectedStep.then)
                  ? (selectedStep.then as unknown[]).length
                  : 0
              }
              onAdd={(meta) => onAddToBranch('then', meta)}
            />
            <div className="h-2" />
            <BranchAdder
              label="거짓 (else)"
              dotColor="var(--color-ink-faint)"
              count={
                Array.isArray(selectedStep.else)
                  ? (selectedStep.else as unknown[]).length
                  : 0
              }
              onAdd={(meta) => onAddToBranch('else', meta)}
            />
            <p className={cn('mt-2', TYPE.caption)}>
              가지 안에서 순서 변경 / 편집은 캔버스의 해당 노드를 직접 클릭하세요.
            </p>
          </div>
        )}
        {selectedStep.action === 'loop' && (
          <div className="mt-4 border-t border-[var(--color-line)] pt-4">
            <h4 className={cn(TYPE.meta, 'mb-2')}>반복할 스텝</h4>
            <BranchAdder
              label="do"
              dotColor="var(--color-brand-deep)"
              count={
                Array.isArray(selectedStep.do)
                  ? (selectedStep.do as unknown[]).length
                  : 0
              }
              onAdd={(meta) => onAddToBranch('do', meta)}
            />
            <p className={cn('mt-2', TYPE.caption)}>
              do 안의 스텝은 캔버스에서 직접 클릭해 편집/순서 변경 가능합니다.
            </p>
          </div>
        )}
      </div>

      <footer className="border-t border-[var(--color-line)] bg-[var(--color-canvas)]/30 px-3 py-2.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <PanelIconButton label="위로 이동" onClick={onMoveUp}>
              <ArrowUp className="h-3.5 w-3.5 stroke-[2]" />
            </PanelIconButton>
            <PanelIconButton label="아래로 이동" onClick={onMoveDown}>
              <ArrowDown className="h-3.5 w-3.5 stroke-[2]" />
            </PanelIconButton>
            <PanelIconButton label="복제" onClick={onDuplicate}>
              <Copy className="h-3.5 w-3.5 stroke-[1.75]" />
            </PanelIconButton>
          </div>
          <button
            onClick={onDelete}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5',
              'border border-[var(--color-line)] bg-[var(--color-surface)]',
              'text-[11.5px] font-bold text-[var(--color-ink-soft)]',
              'transition-colors hover:border-[var(--color-stop)]',
              'hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]',
            )}
          >
            <Trash2 className="h-3 w-3 stroke-[1.75]" />
            삭제
          </button>
        </div>
      </footer>
    </aside>
  )
}

function BranchAdder({
  label,
  dotColor,
  count,
  onAdd,
}: {
  label: string
  dotColor: string
  count: number
  onAdd: (meta: ActionMeta) => void
}) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Element | null
      if (!t?.closest('[data-branch-adder]')) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  return (
    <div className="relative" data-branch-adder>
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-md',
          'border border-[var(--color-line)] bg-[var(--color-canvas)] px-2.5 py-1.5',
          'text-[12px] font-bold text-[var(--color-ink)]',
          'transition-colors hover:border-[var(--color-brand)]/60',
          'hover:bg-[var(--color-brand-soft)]/40',
          open && 'border-[var(--color-brand)]/60 bg-[var(--color-brand-soft)]/40',
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: dotColor }}
          />
          {label}
          <span className="font-mono text-[10px] text-[var(--color-ink-faint)]">
            ({count})
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[var(--color-brand-deep)]">
          <Plus className="h-3 w-3 stroke-[2.5]" />
          액션 추가
        </span>
      </button>

      {open && (
        <ul
          className={cn(
            'absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-md',
            'border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card-hover',
          )}
        >
          {ACTION_CATALOG.map((meta) => {
            const Icon = meta.icon
            return (
              <li key={meta.key}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    onAdd(meta)
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 px-2.5 py-1.5 text-left',
                    'hover:bg-[var(--color-mute)]',
                  )}
                >
                  <span className="grid h-5 w-5 flex-shrink-0 place-items-center rounded bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]">
                    <Icon className="h-3 w-3 stroke-[1.75]" />
                  </span>
                  <span className="text-[12px] text-[var(--color-ink)]">
                    {meta.label}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function PanelIconButton({
  children,
  onClick,
  label,
}: {
  children: React.ReactNode
  onClick: () => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'grid h-7 w-7 place-items-center rounded-md text-[var(--color-ink-faint)]',
        'transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
      )}
    >
      {children}
    </button>
  )
}

/* ─────────────────── 트리 mutation 헬퍼 ───────────────────
   parentListPath: 해당 list 가 있는 부모 step 의 path + 'then'|'else'.
   top-level 의 경우 [] 빈 path. */

function insertAfterInTree(
  steps: Step[],
  parentListPath: StepPath,
  indexInList: number,
  newStep: Step,
): Step[] {
  if (parentListPath.length === 0) {
    const out = [...steps]
    out.splice(indexInList + 1, 0, newStep)
    return out
  }
  // 부모 step 의 then/else 배열에 splice
  const parentStepPath = parentListPath.slice(0, -1) as StepPath
  const branchKey = parentListPath[parentListPath.length - 1] as 'then' | 'else'
  return updateStepAtPath(steps, parentStepPath, (parent) => {
    const list = (parent[branchKey] as Step[] | undefined) ?? []
    const newList = [...list]
    newList.splice(indexInList + 1, 0, newStep)
    return { ...parent, [branchKey]: newList }
  })
}

function swapInTree(
  steps: Step[],
  parentListPath: StepPath,
  i: number,
  j: number,
): Step[] {
  const _swap = (arr: Step[]) => {
    if (i < 0 || j < 0 || i >= arr.length || j >= arr.length || i === j) return arr
    const out = arr.slice()
    ;[out[i], out[j]] = [out[j]!, out[i]!]
    return out
  }
  if (parentListPath.length === 0) {
    return _swap(steps)
  }
  const parentStepPath = parentListPath.slice(0, -1) as StepPath
  const branchKey = parentListPath[parentListPath.length - 1] as 'then' | 'else'
  return updateStepAtPath(steps, parentStepPath, (parent) => {
    const list = (parent[branchKey] as Step[] | undefined) ?? []
    return { ...parent, [branchKey]: _swap(list) }
  })
}

function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

// 'Node' 타입은 import 했지만 직접 안 쓰는 시그니처 회피 — 향후 확장 대비.
export type { Node }
