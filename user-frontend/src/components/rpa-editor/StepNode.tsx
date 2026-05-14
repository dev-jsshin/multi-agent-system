/**
 * RPA 시각 에디터 — 커스텀 노드 (일반 step / branch).
 *
 * 디자인 기조: refined editorial. 흰 카드 + brand-soft 톤의 아이콘, 강한 타이포
 * (display 14 bold + mono detail). 선택 시 brand ring + glow. branch 는
 * top 핸들 (incoming) + 양쪽 아래 두 source 핸들 (then=초록 / else=회색 dashed).
 */
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { cn } from '@/lib/cn'
import { describeStep, type Step } from './step-fields'

interface StepNodeData {
  step: Step
  index: number
  selected?: boolean
  [key: string]: unknown
}

type StepNodePropsLite = NodeProps & { data: StepNodeData }

/* ─────────────────── 일반 step 노드 ─────────────────── */

export function StepNode({ data, selected }: StepNodePropsLite) {
  const d = describeStep(data.step)
  const Icon = d.icon
  const warn = d.tone === 'warn'

  return (
    <div
      className={cn(
        'group/node relative w-[230px] cursor-pointer overflow-hidden rounded-lg',
        'border bg-[var(--color-surface)] shadow-card transition-all duration-150',
        selected
          ? 'scale-[1.03] border-[var(--color-brand)] shadow-brand-glow ring-2 ring-[var(--color-brand)]/40'
          : 'border-[var(--color-line)] hover:border-[var(--color-brand)]/40 hover:shadow-card-hover',
      )}
    >
      {/* 선택 시 outer animated halo — 노드 주변 부드러운 펄스 ring */}
      {selected && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 -z-10 rounded-xl bg-[var(--color-brand)]/20 blur-md animate-pulse"
        />
      )}
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-2 !border-[var(--color-surface)] !bg-[var(--color-line-strong)] !opacity-100"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-2 !border-[var(--color-surface)] !bg-[var(--color-line-strong)] !opacity-100"
      />

      {/* 좌측 색 strip — 선택 / 경고 강조 */}
      <div
        className={cn(
          'absolute inset-y-0 left-0 transition-all',
          warn
            ? 'w-0.5 bg-[var(--color-warn)]'
            : selected
              ? 'w-1 bg-[var(--color-brand)]'
              : 'w-0.5 bg-transparent',
        )}
      />

      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span
          className={cn(
            'grid h-8 w-8 flex-shrink-0 place-items-center rounded-md',
            warn
              ? 'bg-[var(--color-warn-soft)] text-[var(--color-warn)]'
              : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]',
          )}
        >
          <Icon className="h-4 w-4 stroke-[1.75]" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="break-keep truncate text-[12.5px] font-bold tracking-tight text-[var(--color-ink)]">
              {d.label}
            </span>
            {d.detail && (
              <span className="font-mono truncate text-[10px] text-[var(--color-ink-faint)]">
                {d.detail}
              </span>
            )}
          </div>
          {d.body && (
            <p
              className={cn(
                'mt-0.5 break-all line-clamp-1 font-mono text-[10.5px]',
                warn
                  ? 'text-[var(--color-warn)]'
                  : 'text-[var(--color-ink-soft)]',
              )}
            >
              {d.body}
            </p>
          )}
        </div>

        <span
          className={cn(
            'font-mono flex-shrink-0 self-start',
            'text-[10px] font-semibold tabular-nums text-[var(--color-ink-ghost)]',
          )}
        >
          #{String(data.index + 1).padStart(2, '0')}
        </span>
      </div>
    </div>
  )
}

/* ─────────────────── 분기 노드 ─────────────────── */

export function BranchNode({ data, selected }: StepNodePropsLite) {
  const d = describeStep(data.step)
  const Icon = d.icon

  return (
    <div
      className={cn(
        'group/node relative w-[230px] cursor-pointer overflow-hidden rounded-lg',
        'border-2 bg-[var(--color-surface)] shadow-card transition-all duration-150',
        selected
          ? 'scale-[1.03] border-[var(--color-brand)] shadow-brand-glow ring-2 ring-[var(--color-brand)]/40'
          : 'border-[var(--color-brand)]/40 hover:border-[var(--color-brand)]/70 hover:shadow-card-hover',
      )}
      style={{
        clipPath:
          'polygon(12px 0, calc(100% - 12px) 0, 100% 12px, 100% calc(100% - 12px), calc(100% - 12px) 100%, 12px 100%, 0 calc(100% - 12px), 0 12px)',
      }}
    >
      {selected && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 -z-10 rounded-xl bg-[var(--color-brand)]/25 blur-md animate-pulse"
        />
      )}
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-2 !border-[var(--color-surface)] !bg-[var(--color-brand-ink)] !opacity-100"
      />
      {/* 좌측 = 참, 우측 = 거짓 */}
      <Handle
        id="then"
        type="source"
        position={Position.Bottom}
        style={{ left: '30%' }}
        className="!h-2.5 !w-2.5 !border-2 !border-[var(--color-surface)] !bg-[var(--color-go)] !opacity-100"
      />
      <Handle
        id="else"
        type="source"
        position={Position.Bottom}
        style={{ left: '70%' }}
        className="!h-2.5 !w-2.5 !border-2 !border-[var(--color-surface)] !bg-[var(--color-ink-faint)] !opacity-100"
      />

      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand)]/15 text-[var(--color-brand-deep)]">
          <Icon className="h-4 w-4 stroke-[1.75]" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="break-keep truncate text-[12.5px] font-bold tracking-tight text-[var(--color-brand-deep)]">
              {d.label}
            </span>
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--color-brand)]">
              IF
            </span>
          </div>
          {d.body && (
            <p className="mt-0.5 break-all line-clamp-1 font-mono text-[10.5px] text-[var(--color-ink-soft)]">
              {d.body}
            </p>
          )}
        </div>

        <span className="font-mono flex-shrink-0 self-start text-[10px] font-semibold tabular-nums text-[var(--color-ink-ghost)]">
          #{String(data.index + 1).padStart(2, '0')}
        </span>
      </div>

      {/* 하단 분기 라벨 */}
      <div className="flex items-center justify-between border-t border-[var(--color-line)] bg-[var(--color-canvas)]/40 px-3 py-1">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--color-go)]">
          <span className="h-1 w-1 rounded-full bg-[var(--color-go)]" />
          참 → {(data.step.then as unknown[])?.length ?? 0}
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--color-ink-faint)]">
          거짓 → {(data.step.else as unknown[])?.length ?? 0}
          <span className="h-1 w-1 rounded-full bg-[var(--color-ink-faint)]" />
        </span>
      </div>
    </div>
  )
}

/* ─────────────────── 반복 노드 ─────────────────── */

export function LoopNode({ data, selected }: StepNodePropsLite) {
  const d = describeStep(data.step)
  const Icon = d.icon
  const doLen = Array.isArray(data.step.do) ? (data.step.do as unknown[]).length : 0
  const maxIter = Number(data.step.max_iterations ?? 100)

  return (
    <div
      className={cn(
        'group/node relative w-[230px] cursor-pointer overflow-hidden rounded-lg',
        'border-2 bg-[var(--color-surface)] shadow-card transition-all duration-150',
        selected
          ? 'scale-[1.03] border-[var(--color-brand)] shadow-brand-glow ring-2 ring-[var(--color-brand)]/40'
          : 'border-[var(--color-brand)]/40 hover:border-[var(--color-brand)]/70 hover:shadow-card-hover',
      )}
    >
      {selected && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 -z-10 rounded-xl bg-[var(--color-brand)]/25 blur-md animate-pulse"
        />
      )}
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-2 !border-[var(--color-surface)] !bg-[var(--color-brand-ink)] !opacity-100"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !border-2 !border-[var(--color-surface)] !bg-[var(--color-brand-deep)] !opacity-100"
      />

      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand)]/15 text-[var(--color-brand-deep)]">
          <Icon className="h-4 w-4 stroke-[1.75]" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="break-keep truncate text-[12.5px] font-bold tracking-tight text-[var(--color-brand-deep)]">
              {d.label}
            </span>
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--color-brand)]">
              LOOP
            </span>
          </div>
          {d.body && (
            <p className="mt-0.5 break-all line-clamp-1 font-mono text-[10.5px] text-[var(--color-ink-soft)]">
              {d.body}
            </p>
          )}
        </div>

        <span className="font-mono flex-shrink-0 self-start text-[10px] font-semibold tabular-nums text-[var(--color-ink-ghost)]">
          #{String(data.index + 1).padStart(2, '0')}
        </span>
      </div>

      <div className="flex items-center justify-between border-t border-[var(--color-line)] bg-[var(--color-canvas)]/40 px-3 py-1">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--color-brand-deep)]">
          <span className="h-1 w-1 rounded-full bg-[var(--color-brand-deep)]" />
          do → {doLen}
        </span>
        <span className="font-mono text-[10px] tabular-nums text-[var(--color-ink-faint)]">
          최대 {maxIter}회
        </span>
      </div>
    </div>
  )
}

export const nodeTypes = {
  step: StepNode,
  branch: BranchNode,
  loop: LoopNode,
} as const
