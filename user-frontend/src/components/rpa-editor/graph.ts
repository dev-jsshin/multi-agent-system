/**
 * Step[] (트리 구조 — branch 의 then/else 가 nested array) 와 ReactFlow
 * 의 평면 nodes/edges 사이를 변환 + Dagre 로 자동 레이아웃.
 *
 * Path 인코딩: `node.id` 가 step 의 위치를 그대로 표현.
 *   top-level index 0       → "0"
 *   branch 0 의 then[1]      → "0.then.1"
 *   branch 0 의 then[1] 안의 branch then[0] → "0.then.1.then.0"
 *
 * 이 ID 만 있으면 항상 path 파싱 후 트리 update/delete/insert 가능.
 */
import dagre from '@dagrejs/dagre'
import { type Edge, type Node, Position } from '@xyflow/react'
import type { Step } from './step-fields'

export type PathSeg = number | 'then' | 'else' | 'do'
export type StepPath = PathSeg[]
type BranchKey = 'then' | 'else' | 'do'

const NODE_WIDTH = 230
const NODE_HEIGHT = 72
const BRANCH_HEIGHT = 78

/* ─────────────────── path encoding ─────────────────── */

export function pathToId(path: StepPath): string {
  return path.map(String).join('.')
}

export function idToPath(id: string): StepPath {
  if (!id) return []
  return id.split('.').map((seg) => {
    if (seg === 'then' || seg === 'else') return seg
    return Number(seg)
  })
}

/* ─────────────────── tree access ─────────────────── */

export function getStepAtPath(steps: Step[], path: StepPath): Step | null {
  let cur: unknown = steps
  for (const seg of path) {
    if (cur == null) return null
    if (Array.isArray(cur) && typeof seg === 'number') cur = cur[seg]
    else if (
      typeof cur === 'object' &&
      (seg === 'then' || seg === 'else' || seg === 'do')
    )
      cur = (cur as Record<string, unknown>)[seg]
    else return null
  }
  return (cur as Step) ?? null
}

/** path 위치의 step 을 변환. path === [] 는 비허용 (top-level 전체 변환은 다른 헬퍼). */
export function updateStepAtPath(
  steps: Step[],
  path: StepPath,
  update: (step: Step) => Step,
): Step[] {
  if (path.length === 0) throw new Error('updateStepAtPath: empty path')
  return _updateRecursive(steps, path, update) as Step[]
}

function _updateRecursive(
  steps: Step[],
  path: StepPath,
  update: (step: Step) => Step,
): Step[] {
  const out = [...steps]
  const head = path[0]
  if (typeof head !== 'number') throw new Error(`expected number, got ${head}`)
  if (path.length === 1) {
    out[head] = update(out[head] as Step)
    return out
  }
  const branchKey = path[1] as BranchKey
  const cur = out[head] as Step
  const inner = (cur[branchKey] as Step[] | undefined) ?? []
  const newInner = _updateRecursive(inner, path.slice(2), update)
  out[head] = { ...cur, [branchKey]: newInner }
  return out
}

export function removeStepAtPath(steps: Step[], path: StepPath): Step[] {
  if (path.length === 0) return steps
  return _removeRecursive(steps, path)
}

function _removeRecursive(steps: Step[], path: StepPath): Step[] {
  const head = path[0]
  if (typeof head !== 'number') return steps
  if (path.length === 1) {
    return steps.filter((_, i) => i !== head)
  }
  const branchKey = path[1] as BranchKey
  const cur = steps[head] as Step
  const inner = (cur[branchKey] as Step[] | undefined) ?? []
  const newInner = _removeRecursive(inner, path.slice(2))
  const out = [...steps]
  out[head] = { ...cur, [branchKey]: newInner }
  return out
}

/** path 가 가리키는 배열 끝에 step 을 append. path === [] = top-level append. */
export function appendStepAtListPath(
  steps: Step[],
  listPath: StepPath,
  step: Step,
): Step[] {
  if (listPath.length === 0) return [...steps, step]
  // 마지막 seg 가 'then' / 'else' 인 path 로 들어옴.
  const out = [...steps]
  const head = listPath[0] as number
  const cur = out[head] as Step
  if (listPath.length === 1) {
    // 안 옴 (top-level 배열에 push 하는 건 위에서 처리)
    return [...steps, step]
  }
  const branchKey = listPath[1] as BranchKey
  const inner = (cur[branchKey] as Step[] | undefined) ?? []
  const restPath = listPath.slice(2)
  const newInner = appendStepAtListPath(inner, restPath, step)
  out[head] = { ...cur, [branchKey]: newInner }
  return out
}

/* ─────────────────── steps → graph ─────────────────── */

export interface BuildGraphOptions {
  selectedId?: string | null
}

interface BuildResult {
  nodes: Node[]
  edges: Edge[]
  /** 이 서브트리의 마지막 출구 노드 ID 들 (다음 step 으로의 incoming 으로 연결 대상).
   *  branch 의 경우 then 의 마지막 + else 의 마지막 = 2개 (둘 다 빈 분기면 branch
   *  자체가 outlet). */
  outlets: { id: string; sourceHandle?: string }[]
}

export function buildGraph(
  steps: Step[],
  options: BuildGraphOptions = {},
): { nodes: Node[]; edges: Edge[] } {
  const result = _buildList(steps, [], options)
  return { nodes: result.nodes, edges: result.edges }
}

function _buildList(
  steps: Step[],
  parentPath: StepPath,
  options: BuildGraphOptions,
): BuildResult {
  const nodes: Node[] = []
  const edges: Edge[] = []
  let prevOutlets: { id: string; sourceHandle?: string }[] = []

  steps.forEach((step, i) => {
    const path = [...parentPath, i]
    const id = pathToId(path)
    const isBranch = step.action === 'branch'
    const isLoop = step.action === 'loop'

    // 이 step 의 노드를 추가. `selected` 를 Node 레벨에 박아 React Flow 의
    // 내부 selection 상태와 우리 selectedId 가 일치하게 유지 — 아니면 매
    // selectedId 변경마다 setNodes 가 RF 의 selection 을 덮어 첫 클릭이 깜빡임.
    nodes.push({
      id,
      type: isBranch ? 'branch' : isLoop ? 'loop' : 'step',
      data: { step, path, index: i },
      position: { x: 0, y: 0 }, // dagre 가 채움
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
      selected: options.selectedId === id,
    })

    // 이전 step 들의 outlet 에서 이 노드로 incoming edge 연결.
    for (const outlet of prevOutlets) {
      edges.push({
        id: `${outlet.id}-${outlet.sourceHandle ?? 'src'}->${id}`,
        source: outlet.id,
        target: id,
        sourceHandle: outlet.sourceHandle,
        type: 'smoothstep',
      })
    }

    if (isBranch) {
      // 재귀: then / else 의 하위 그래프 만들기
      const thenSteps = (step.then as Step[] | undefined) ?? []
      const elseSteps = (step.else as Step[] | undefined) ?? []
      const thenResult = _buildList(thenSteps, [...path, 'then'], options)
      const elseResult = _buildList(elseSteps, [...path, 'else'], options)

      // 분기 노드의 두 핸들 (then / else) 에서 각 서브트리의 첫 노드로 edge
      if (thenResult.nodes.length > 0) {
        const first = thenResult.nodes[0]!
        edges.push({
          id: `${id}-then->${first.id}`,
          source: id,
          sourceHandle: 'then',
          target: first.id,
          type: 'smoothstep',
          label: '참',
          labelStyle: { fontSize: 10, fontWeight: 700, fill: 'var(--color-go)' },
          labelBgPadding: [4, 2],
          labelBgBorderRadius: 4,
          labelBgStyle: { fill: 'var(--color-go-soft)' },
          style: { stroke: 'var(--color-go)' },
        })
        nodes.push(...thenResult.nodes)
        edges.push(...thenResult.edges)
      }

      if (elseResult.nodes.length > 0) {
        const first = elseResult.nodes[0]!
        edges.push({
          id: `${id}-else->${first.id}`,
          source: id,
          sourceHandle: 'else',
          target: first.id,
          type: 'smoothstep',
          label: '거짓',
          labelStyle: {
            fontSize: 10,
            fontWeight: 700,
            fill: 'var(--color-ink-faint)',
          },
          labelBgPadding: [4, 2],
          labelBgBorderRadius: 4,
          labelBgStyle: { fill: 'var(--color-mute)' },
          style: { stroke: 'var(--color-ink-faint)', strokeDasharray: '6 3' },
        })
        nodes.push(...elseResult.nodes)
        edges.push(...elseResult.edges)
      }

      // 다음 step 으로 가는 outlet:
      //  - then 가 비었으면 branch 의 then 핸들 자체가 outlet (→ 다음 step 으로 직접)
      //  - else 가 비었으면 마찬가지
      //  - 양쪽 다 있으면 각각의 마지막 노드들이 outlet
      const nextOutlets: { id: string; sourceHandle?: string }[] = []
      if (thenResult.outlets.length === 0) {
        nextOutlets.push({ id, sourceHandle: 'then' })
      } else {
        nextOutlets.push(...thenResult.outlets)
      }
      if (elseResult.outlets.length === 0) {
        nextOutlets.push({ id, sourceHandle: 'else' })
      } else {
        nextOutlets.push(...elseResult.outlets)
      }
      prevOutlets = nextOutlets
    } else if (isLoop) {
      // loop 의 do 가지 — 단일 sub-flow.
      const doSteps = (step.do as Step[] | undefined) ?? []
      const doResult = _buildList(doSteps, [...path, 'do'], options)
      if (doResult.nodes.length > 0) {
        const first = doResult.nodes[0]!
        edges.push({
          id: `${id}-do->${first.id}`,
          source: id,
          target: first.id,
          type: 'smoothstep',
          label: '반복',
          labelStyle: {
            fontSize: 10,
            fontWeight: 700,
            fill: 'var(--color-brand-deep)',
          },
          labelBgPadding: [4, 2],
          labelBgBorderRadius: 4,
          labelBgStyle: { fill: 'var(--color-brand-soft)' },
          style: {
            stroke: 'var(--color-brand-deep)',
            strokeDasharray: '6 3',
          },
        })
        nodes.push(...doResult.nodes)
        edges.push(...doResult.edges)
      }
      // 다음 step 으로 가는 outlet: do 의 마지막 노드 (또는 loop 자체가 outlet
      // — do 빈 경우, 그래도 다음 step 으로 연결되도록).
      prevOutlets =
        doResult.outlets.length > 0 ? doResult.outlets : [{ id }]
    } else {
      // 일반 노드: 다음 step 의 incoming 대상 = 자신
      prevOutlets = [{ id }]
    }
  })

  return { nodes, edges, outlets: prevOutlets }
}

/* ─────────────────── dagre layout ─────────────────── */

export function applyDagreLayout(nodes: Node[], edges: Edge[]): Node[] {
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({
    rankdir: 'TB',
    nodesep: 50,
    ranksep: 56,
    marginx: 24,
    marginy: 24,
  })

  for (const n of nodes) {
    g.setNode(n.id, {
      width: NODE_WIDTH,
      height: n.type === 'branch' ? BRANCH_HEIGHT : NODE_HEIGHT,
    })
  }
  for (const e of edges) {
    g.setEdge(e.source, e.target)
  }

  dagre.layout(g)

  return nodes.map((n) => {
    const pos = g.node(n.id)
    const h = n.type === 'branch' ? BRANCH_HEIGHT : NODE_HEIGHT
    return {
      ...n,
      position: { x: pos.x - NODE_WIDTH / 2, y: pos.y - h / 2 },
    }
  })
}

/* ─────────────────── 정렬 / 정상화 ─────────────────── */

/** 저장 직전 호출 — branch/loop 의 sub-list + condition 객체 형식 정리. */
export function normalizeSteps(steps: Step[]): Step[] {
  return steps.map((s) => {
    if (s.action === 'branch') {
      const thenSteps = Array.isArray(s.then)
        ? normalizeSteps(s.then as Step[])
        : []
      const elseSteps = Array.isArray(s.else)
        ? normalizeSteps(s.else as Step[])
        : []
      const cond = (s.if as Record<string, unknown> | undefined) ?? {
        type: 'visible',
        selector: '',
      }
      return { ...s, if: cond, then: thenSteps, else: elseSteps }
    }
    if (s.action === 'loop') {
      const doSteps = Array.isArray(s.do)
        ? normalizeSteps(s.do as Step[])
        : []
      const whileCond = s.while as Record<string, unknown> | null | undefined
      return {
        ...s,
        while: whileCond ?? null,
        max_iterations: Number(s.max_iterations ?? 100),
        delay_ms: Number(s.delay_ms ?? 1000),
        do: doSteps,
      }
    }
    return s
  })
}
