/**
 * RPA step 편집기 공용 — 액션 카탈로그 + 액션별 form fields + describe().
 *
 * 두 surface 가 공유:
 *  - 기존 인라인 list 에디터 (deprecated 예정)
 *  - 새 visual flow 에디터의 컨트롤 패널
 *
 * step schema 와 1:1 매칭. backend `app/rpa/browser_service.py` + runner
 * `executor.py` 의 action 처리와 동기화.
 */
import { type ReactNode } from 'react'
import {
  Compass,
  GitBranch,
  Globe,
  Hourglass,
  Lock,
  MousePointerClick,
  ScanLine,
  Type as TypeIcon,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { TYPE } from '../section-controls'

export type Step = Record<string, unknown>

export type ActionKey =
  | 'navigate'
  | 'click_text'
  | 'click_at'
  | 'type'
  | 'wait_for'
  | 'extract'
  | 'branch'

export interface ActionMeta {
  key: ActionKey
  label: string
  icon: typeof Globe
  default: Step
}

export const ACTION_CATALOG: ActionMeta[] = [
  {
    key: 'navigate',
    label: '페이지 이동',
    icon: Globe,
    default: { action: 'navigate', url: 'https://' },
  },
  {
    key: 'click_text',
    label: '텍스트 클릭',
    icon: MousePointerClick,
    default: { action: 'click_text', target: '', nth: 0 },
  },
  {
    key: 'type',
    label: '텍스트 입력',
    icon: TypeIcon,
    default: { action: 'type', selector: '', value: '', is_password: false },
  },
  {
    key: 'wait_for',
    label: '대기',
    icon: Hourglass,
    default: { action: 'wait_for', selector: '', timeout_ms: 5000 },
  },
  {
    key: 'extract',
    label: '데이터 추출',
    icon: ScanLine,
    default: { action: 'extract', selector: '' },
  },
  {
    key: 'click_at',
    label: '좌표 클릭',
    icon: Compass,
    default: { action: 'click_at', x: 0, y: 0 },
  },
  {
    key: 'branch',
    label: '조건 분기',
    icon: GitBranch,
    default: {
      action: 'branch',
      if: { type: 'visible', selector: '' },
      then: [],
      else: [],
    },
  },
]

export interface StepDescriptor {
  icon: typeof Globe
  label: string
  detail?: string
  body?: string
  secret?: boolean
  /** 색상 톤 — 일반/경고/분기 */
  tone?: 'brand' | 'warn' | 'branch'
}

export function describeStep(step: Step): StepDescriptor {
  const action = String(step.action ?? '?')
  const s = (k: string): string | undefined => {
    const v = step[k]
    return v == null ? undefined : String(v)
  }
  switch (action) {
    case 'navigate':
      return { icon: Globe, label: '페이지 이동', body: s('url'), tone: 'brand' }
    case 'click_text': {
      const nth = Number(step.nth ?? 0)
      return {
        icon: MousePointerClick,
        label: '텍스트 클릭',
        detail: nth > 0 ? `${nth + 1}번째 일치` : undefined,
        body: s('target'),
        tone: 'brand',
      }
    }
    case 'click_at':
      return {
        icon: Compass,
        label: '좌표 클릭',
        body: `(${s('x') ?? '?'}, ${s('y') ?? '?'})`,
        tone: 'brand',
      }
    case 'type': {
      const pw = Boolean(step.is_password)
      return {
        icon: pw ? Lock : TypeIcon,
        label: pw ? '비밀번호 입력' : '텍스트 입력',
        detail: s('selector'),
        body: pw ? '⟨실행 시 입력⟩' : s('value'),
        secret: pw,
        tone: pw ? 'warn' : 'brand',
      }
    }
    case 'wait_for':
      return {
        icon: Hourglass,
        label: '대기',
        detail: `≤ ${s('timeout_ms') ?? '?'}ms`,
        body: s('selector'),
        tone: 'brand',
      }
    case 'extract':
      return {
        icon: ScanLine,
        label: '데이터 추출',
        body: s('selector'),
        tone: 'brand',
      }
    case 'branch': {
      const cond = (step.if as Record<string, unknown> | undefined) ?? {}
      const thenLen = Array.isArray(step.then) ? (step.then as unknown[]).length : 0
      const elseLen = Array.isArray(step.else) ? (step.else as unknown[]).length : 0
      const op = String(cond.type ?? 'visible') === 'visible' ? '보이면' : '안 보이면'
      return {
        icon: GitBranch,
        label: '조건 분기',
        detail: `참 ${thenLen} · 거짓 ${elseLen}`,
        body: cond.selector ? `${op} ${String(cond.selector)}` : '(조건 미설정)',
        tone: 'branch',
      }
    }
    default:
      return { icon: Compass, label: action, body: JSON.stringify(step) }
  }
}

/* ─────────────────────── form fields ─────────────────────── */

export const textInputClass = cn(
  'w-full rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)]',
  'px-2.5 py-1.5 text-[12.5px] text-[var(--color-ink)]',
  'placeholder:text-[var(--color-ink-ghost)]',
  'focus:border-[var(--color-brand)]/60 focus:bg-[var(--color-surface)] focus:outline-none',
)

export function FieldRow({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className={cn(TYPE.meta)}>
        {label}
        {hint && (
          <span className="ml-1.5 font-normal normal-case tracking-normal text-[var(--color-ink-ghost)]">
            {hint}
          </span>
        )}
      </span>
      {children}
    </label>
  )
}

/** 한 step 의 단순 액션 fields (분기 제외) — visual editor 의 컨트롤 패널이 사용.
 *  branch step 은 다른 컴포넌트에서 별도 렌더링 (then/else 가 그래프 노드로 풀리기 때문). */
export function ActionFields({
  step,
  onSet,
}: {
  step: Step
  onSet: (key: string, value: unknown) => void
}) {
  const action = String(step.action ?? '?')
  switch (action) {
    case 'navigate':
      return (
        <FieldRow label="URL">
          <input
            value={String(step.url ?? '')}
            onChange={(e) => onSet('url', e.target.value)}
            className={textInputClass}
            placeholder="https://..."
          />
        </FieldRow>
      )
    case 'click_text':
      return (
        <div className="flex flex-col gap-2.5">
          <FieldRow label="텍스트" hint="버튼·링크의 보이는 글자">
            <input
              value={String(step.target ?? '')}
              onChange={(e) => onSet('target', e.target.value)}
              className={textInputClass}
              placeholder="클릭할 텍스트"
            />
          </FieldRow>
          <FieldRow label="N번째 일치" hint="0 = 첫 번째">
            <input
              type="number"
              min={0}
              value={Number(step.nth ?? 0)}
              onChange={(e) =>
                onSet('nth', Math.max(0, Number(e.target.value) || 0))
              }
              className={textInputClass}
            />
          </FieldRow>
        </div>
      )
    case 'click_at':
      return (
        <div className="grid grid-cols-2 gap-2">
          <FieldRow label="X">
            <input
              type="number"
              value={Number(step.x ?? 0)}
              onChange={(e) => onSet('x', Number(e.target.value) || 0)}
              className={textInputClass}
            />
          </FieldRow>
          <FieldRow label="Y">
            <input
              type="number"
              value={Number(step.y ?? 0)}
              onChange={(e) => onSet('y', Number(e.target.value) || 0)}
              className={textInputClass}
            />
          </FieldRow>
        </div>
      )
    case 'type': {
      const pw = Boolean(step.is_password)
      return (
        <div className="flex flex-col gap-2.5">
          <FieldRow label="선택자" hint="CSS selector">
            <input
              value={String(step.selector ?? '')}
              onChange={(e) => onSet('selector', e.target.value)}
              className={textInputClass}
              placeholder="#user, input[name='q'] 등"
            />
          </FieldRow>
          <FieldRow
            label={pw ? '값' : '값'}
            hint={pw ? '비밀번호 — 실행 시 사용자에게 직접 입력 받음 (저장 X)' : undefined}
          >
            {pw ? (
              <input
                disabled
                value="<<USER_INPUT>>"
                className={cn(textInputClass, 'cursor-not-allowed opacity-60')}
              />
            ) : (
              <input
                value={String(step.value ?? '')}
                onChange={(e) => onSet('value', e.target.value)}
                className={textInputClass}
                placeholder="입력할 텍스트"
              />
            )}
          </FieldRow>
          <label className="inline-flex items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={pw}
              onChange={(e) => {
                const next = e.target.checked
                onSet('is_password', next)
                if (next) onSet('value', '<<USER_INPUT>>')
                else onSet('value', '')
              }}
              className="accent-[var(--color-brand)]"
            />
            <span className="text-[var(--color-ink-soft)]">
              비밀번호로 입력 (마스킹)
            </span>
          </label>
        </div>
      )
    }
    case 'wait_for':
      return (
        <div className="flex flex-col gap-2.5">
          <FieldRow label="선택자">
            <input
              value={String(step.selector ?? '')}
              onChange={(e) => onSet('selector', e.target.value)}
              className={textInputClass}
              placeholder="기다릴 CSS 선택자"
            />
          </FieldRow>
          <FieldRow label="타임아웃 (ms)">
            <input
              type="number"
              min={0}
              step={500}
              value={Number(step.timeout_ms ?? 5000)}
              onChange={(e) =>
                onSet('timeout_ms', Math.max(0, Number(e.target.value) || 0))
              }
              className={textInputClass}
            />
          </FieldRow>
        </div>
      )
    case 'extract':
      return (
        <FieldRow label="선택자">
          <input
            value={String(step.selector ?? '')}
            onChange={(e) => onSet('selector', e.target.value)}
            className={textInputClass}
            placeholder="추출할 요소의 CSS 선택자"
          />
        </FieldRow>
      )
    case 'branch': {
      const cond = (step.if as Record<string, unknown> | undefined) ?? {
        type: 'visible',
        selector: '',
      }
      return (
        <div className="flex flex-col gap-2.5">
          <FieldRow label="조건">
            <select
              value={String(cond.type ?? 'visible')}
              onChange={(e) =>
                onSet('if', { ...cond, type: e.target.value })
              }
              className={textInputClass}
            >
              <option value="visible">요소가 보이면</option>
              <option value="not_visible">요소가 안 보이면</option>
            </select>
          </FieldRow>
          <FieldRow label="선택자" hint="CSS selector (e.g. .error-message)">
            <input
              value={String(cond.selector ?? '')}
              onChange={(e) =>
                onSet('if', { ...cond, selector: e.target.value })
              }
              className={textInputClass}
              placeholder=".error-message"
            />
          </FieldRow>
          <p
            className={cn(
              'rounded-md bg-[var(--color-mute)] px-2.5 py-2 text-[11px]',
              'text-[var(--color-ink-faint)]',
            )}
          >
            참 / 거짓 가지에 들어갈 스텝은 캔버스에서 노드로 직접 편집하세요.
          </p>
        </div>
      )
    }
    default:
      return (
        <pre className="font-mono text-[11px] text-[var(--color-ink-faint)]">
          {JSON.stringify(step, null, 2)}
        </pre>
      )
  }
}
