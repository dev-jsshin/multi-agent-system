import {
  Activity,
  BarChart3,
  Bot,
  Database,
  Home,
  MessagesSquare,
  Sparkles,
  Wand2,
  Workflow,
  Wrench,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useSidebarCollapsed } from '@/hooks/useSidebarCollapsed'
import { APP_NAME, APP_VERSION } from '@/lib/config'
import { cn } from '@/lib/cn'

interface Section {
  to: string
  icon: typeof Home
  label: string
  exact?: boolean
}

/**
 * Rail 엔트리는 메뉴 항목 (`item`) 또는 그룹 헤더 (`header`) 둘 중 하나.
 * 헤더는 펼침 상태에선 작은 라벨, 접힘 상태에선 가로 구분선으로 렌더 — 메뉴를
 * 시각적으로 의미 단위 (기본 제공 / 내 작업실 / 리소스 / 운영) 로 묶는다.
 */
type RailEntry =
  | { kind: 'item'; section: Section }
  | { kind: 'header'; label: string }

const entries: RailEntry[] = [
  { kind: 'item', section: { to: '/', icon: Home, label: '홈', exact: true } },
  { kind: 'item', section: { to: '/chat', icon: MessagesSquare, label: '대화' } },
  { kind: 'header', label: '기본 제공' },
  { kind: 'item', section: { to: '/agents', icon: Bot, label: '시스템 에이전트' } },
  { kind: 'item', section: { to: '/workflows', icon: Workflow, label: '워크플로우' } },
  { kind: 'header', label: '내 작업실' },
  { kind: 'item', section: { to: '/my-agents', icon: Sparkles, label: '내 에이전트' } },
  { kind: 'item', section: { to: '/rpa', icon: Wand2, label: '내 RPA' } },
  { kind: 'header', label: '리소스' },
  { kind: 'item', section: { to: '/tools', icon: Wrench, label: '도구' } },
  { kind: 'item', section: { to: '/knowledge', icon: Database, label: '지식' } },
  { kind: 'header', label: '운영' },
  { kind: 'item', section: { to: '/runs', icon: Activity, label: '실행 이력' } },
  { kind: 'item', section: { to: '/analytics', icon: BarChart3, label: '분석' } },
]

/**
 * 좌측 사이드바. 토글 가능 (76px ↔ 228px). 디자인 토큰:
 * - 토글 버튼: 사이드바 상단, 브랜드 영역과 한 줄 (펼침) 또는 그 아래 (접힘).
 * - 푸터: 버전 정보. 계정/비번 변경/로그아웃 은 모두 상단 AppHeader 로 이동.
 */
export function IconRail() {
  const [collapsed] = useSidebarCollapsed()
  return (
    <aside
      aria-label="섹션 탐색"
      className={cn(
        'flex h-full flex-col border-r border-[var(--color-line)] bg-[var(--color-canvas)]',
        'transition-[width] duration-200 ease-out',
        collapsed ? 'w-[84px]' : 'w-[228px]',
      )}
    >
      <BrandRow collapsed={collapsed} />
      <nav
        className={cn(
          'mt-2 flex flex-col gap-0.5',
          collapsed ? 'items-center' : 'px-2',
        )}
      >
        {entries.map((e, i) =>
          e.kind === 'item' ? (
            <NavItem key={e.section.to} section={e.section} collapsed={collapsed} />
          ) : (
            <RailHeader key={`h-${i}`} label={e.label} collapsed={collapsed} />
          ),
        )}
      </nav>
      <VersionFooter collapsed={collapsed} />
    </aside>
  )
}

function BrandRow({ collapsed }: { collapsed: boolean }) {
  // h-14 (AppHeader 와 수평 격자 일치). 토글은 AppHeader 좌측으로 이동 —
  // 로고는 접고/펼치고에 관계없이 위치 고정.
  return (
    <div
      className={cn(
        'flex h-14 flex-shrink-0 items-center border-b border-[var(--color-line)]',
        collapsed ? 'justify-center px-2' : 'gap-2.5 px-3',
      )}
    >
      <div
        className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-lg bg-[var(--color-brand)] text-white shadow-brand-glow"
        title={APP_NAME}
      >
        <BrandGlyph />
      </div>
      {!collapsed && (
        <div className="break-keep min-w-0 truncate text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
          {APP_NAME}
        </div>
      )}
    </div>
  )
}

function RailHeader({ label, collapsed }: { label: string; collapsed: boolean }) {
  // 접힘 상태: 텍스트 대신 가로 구분선 한 줄 (60px 너비 안에서 라벨이 못 살아남음).
  // 펼침 상태: 작은 uppercase 라벨로 시각적 그룹화.
  if (collapsed) {
    return (
      <div aria-hidden="true" className="my-1.5 w-[44px] border-t border-[var(--color-line)]" />
    )
  }
  return (
    <div
      className={cn(
        'break-keep mt-3 mb-0.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em]',
        'text-[var(--color-ink-ghost)] select-none first:mt-1',
      )}
    >
      {label}
    </div>
  )
}

function NavItem({ section: s, collapsed }: { section: Section; collapsed: boolean }) {
  return (
    <NavLink
      to={s.to}
      end={s.exact}
      title={collapsed ? s.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex transition-colors',
          collapsed
            ? 'w-[60px] flex-col items-center gap-1 rounded-md py-2'
            : 'items-center gap-2.5 rounded-md px-2.5 py-2',
          isActive
            ? collapsed
              ? 'text-[var(--color-brand-ink)]'
              : 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
            : 'text-[var(--color-ink-faint)] hover:text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)]/60',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && collapsed && (
            <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-sm bg-[var(--color-brand)]" />
          )}
          <span
            className={cn(
              'grid place-items-center rounded-md transition-colors flex-shrink-0',
              collapsed ? 'h-8 w-8' : 'h-6 w-6',
              isActive
                ? collapsed
                  ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]'
                  : 'text-[var(--color-brand)]'
                : 'group-hover:bg-[var(--color-mute)] text-[var(--color-ink-faint)]',
            )}
          >
            <s.icon className={cn(collapsed ? 'h-[15px] w-[15px]' : 'h-3.5 w-3.5', 'stroke-[1.75]')} />
          </span>
          {collapsed ? (
            <span
              className={cn(
                'break-keep text-[10px] font-semibold tracking-tight',
                isActive ? 'text-[var(--color-brand-ink)]' : '',
              )}
            >
              {s.label}
            </span>
          ) : (
            <span
              className={cn(
                'text-[12.5px] font-semibold tracking-tight',
                isActive
                  ? 'text-[var(--color-brand-deep)]'
                  : 'text-[var(--color-ink-soft)] group-hover:text-[var(--color-ink)]',
              )}
            >
              {s.label}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}

function VersionFooter({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    return (
      <div
        className="mt-auto px-2 pb-3 text-center font-mono text-[9px] tracking-wider text-[var(--color-ink-ghost)]"
        title={`${APP_NAME} v${APP_VERSION}`}
      >
        v{APP_VERSION}
      </div>
    )
  }
  return (
    <div className="mt-auto border-t border-[var(--color-line)] px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="break-keep text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
          {APP_NAME}
        </span>
        <span className="font-mono text-[10px] tracking-wider text-[var(--color-ink-ghost)]">
          v{APP_VERSION}
        </span>
      </div>
    </div>
  )
}

function BrandGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3 12 V 5 L 8 10 L 13 5 V 12"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
