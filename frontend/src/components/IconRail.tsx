import { Activity, BarChart3, Bot, Database, Home, MessagesSquare, Wrench, Workflow } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { AdminGate } from '@/components/AdminGate'
import { cn } from '@/lib/cn'

interface Section {
  to: string
  icon: typeof Home
  label: string
  exact?: boolean
}

const sections: Section[] = [
  { to: '/', icon: Home, label: '홈', exact: true },
  { to: '/chat', icon: MessagesSquare, label: '대화' },
  { to: '/workflows', icon: Workflow, label: '워크플로우' },
  { to: '/agents', icon: Bot, label: '에이전트' },
  { to: '/tools', icon: Wrench, label: '도구' },
  { to: '/knowledge', icon: Database, label: '지식' },
  { to: '/runs', icon: Activity, label: '실행 이력' },
  { to: '/analytics', icon: BarChart3, label: '분석' },
]

export function IconRail() {
  return (
    <nav
      aria-label="섹션 탐색"
      className="flex h-full w-[76px] flex-col items-center border-r border-[var(--color-line)] bg-[var(--color-canvas)] py-3"
    >
      <BrandMark />
      <ul className="mt-5 flex flex-col items-center gap-0.5">
        {sections.map((s) => (
          <li key={s.to}>
            <NavLink
              to={s.to}
              end={s.exact}
              title={s.label}
              className={({ isActive }) =>
                cn(
                  'group relative flex w-[60px] flex-col items-center gap-1 rounded-md py-2 transition-colors',
                  isActive
                    ? 'text-[var(--color-brand-ink)]'
                    : 'text-[var(--color-ink-faint)] hover:text-[var(--color-ink-soft)]',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-sm bg-[var(--color-brand)]" />
                  )}
                  <span
                    className={cn(
                      'grid h-8 w-8 place-items-center rounded-md transition-colors',
                      isActive
                        ? 'bg-[var(--color-brand-soft)]'
                        : 'group-hover:bg-[var(--color-mute)]',
                    )}
                  >
                    <s.icon className="h-[15px] w-[15px] stroke-[1.75]" />
                  </span>
                  <span
                    className={cn(
                      'break-keep text-[10px] font-semibold tracking-tight',
                      isActive ? 'text-[var(--color-brand-ink)]' : '',
                    )}
                  >
                    {s.label}
                  </span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="mt-auto">
        <AdminGate />
      </div>
    </nav>
  )
}

function BrandMark() {
  return (
    <div
      className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--color-brand)] text-white shadow-brand-glow"
      title="멀티에이전트 콘솔"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M3 12 V 5 L 8 10 L 13 5 V 12"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
}
