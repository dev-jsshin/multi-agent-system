import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Bot, Plug, Users, Workflow } from 'lucide-react'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { useSidebarCollapsed } from './hooks/useSidebarCollapsed'
import { AppHeader } from './components/AppHeader'
import { LoginPage } from './pages/LoginPage'
import { AgentsPage } from './pages/AgentsPage'
import { WorkflowsPage } from './pages/WorkflowsPage'
import { McpPage } from './pages/McpPage'
import { UsersPage } from './pages/UsersPage'
import { APP_NAME, APP_VERSION } from './lib/config'
import { cn } from './lib/cn'

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/*"
          element={
            <Protected>
              <Shell>
                <Routes>
                  <Route index element={<Navigate to="/agents" replace />} />
                  <Route path="agents" element={<AgentsPage />} />
                  <Route path="workflows" element={<WorkflowsPage />} />
                  <Route path="mcp" element={<McpPage />} />
                  <Route path="users" element={<UsersPage />} />
                  <Route path="*" element={<Navigate to="/agents" replace />} />
                </Routes>
              </Shell>
            </Protected>
          }
        />
      </Routes>
    </AuthProvider>
  )
}

function Protected({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth()
  const loc = useLocation()
  if (loading) {
    return (
      <div className="grid h-screen place-items-center text-[12px] text-[var(--color-ink-faint)]">
        세션 확인 중…
      </div>
    )
  }
  if (!me) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  if (me.role !== 'admin') {
    return (
      <div className="grid h-screen place-items-center text-center">
        <div>
          <p className="text-[14px] font-semibold text-[var(--color-stop)]">관리자 권한이 필요합니다.</p>
          <p className="mt-1 text-[12px] text-[var(--color-ink-faint)]">
            이 콘솔은 role=admin 만 접근 가능. 본인 계정은 일반 사용자입니다.
          </p>
        </div>
      </div>
    )
  }
  return <>{children}</>
}

const NAV_ITEMS = [
  { to: '/agents', icon: Bot, label: '에이전트' },
  { to: '/workflows', icon: Workflow, label: '워크플로우' },
  { to: '/mcp', icon: Plug, label: 'MCP 도구' },
  { to: '/users', icon: Users, label: '사용자' },
] as const

function Shell({ children }: { children: React.ReactNode }) {
  const [collapsed] = useSidebarCollapsed()
  return (
    <div className="flex h-screen w-full bg-[var(--color-canvas)]">
      <aside
        className={cn(
          'flex h-full flex-col border-r border-[var(--color-line)] bg-[var(--color-rail)]',
          'transition-[width] duration-200 ease-out',
          collapsed ? 'w-[84px]' : 'w-[228px]',
        )}
      >
        <BrandRow collapsed={collapsed} />
        <nav className={cn('mt-2 flex flex-col gap-0.5', collapsed ? 'items-center' : 'px-2')}>
          {NAV_ITEMS.map((s) => (
            <NavItem key={s.to} item={s} collapsed={collapsed} />
          ))}
        </nav>
        <VersionFooter collapsed={collapsed} />
      </aside>
      <main className="flex h-full min-w-0 flex-1 flex-col">
        <AppHeader />
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      </main>
    </div>
  )
}

function BrandRow({ collapsed }: { collapsed: boolean }) {
  // h-14 (AppHeader 와 수평 격자 일치). 토글은 AppHeader 좌측으로 이동.
  return (
    <div
      className={cn(
        'flex h-14 flex-shrink-0 items-center border-b border-[var(--color-line)]',
        collapsed ? 'justify-center px-2' : 'gap-2.5 px-3',
      )}
    >
      <div
        className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-lg bg-[var(--color-brand-deep)] text-white shadow-brand-glow"
        title="관리자 콘솔"
      >
        <ShieldGlyph />
      </div>
      {!collapsed && (
        <div className="break-keep min-w-0 truncate text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
          {APP_NAME}
        </div>
      )}
    </div>
  )
}

function NavItem({
  item,
  collapsed,
}: {
  item: { to: string; icon: React.ComponentType<{ className?: string }>; label: string }
  collapsed: boolean
}) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      title={collapsed ? item.label : undefined}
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
            <Icon className={cn(collapsed ? 'h-[15px] w-[15px]' : 'h-3.5 w-3.5', 'stroke-[1.75]')} />
          </span>
          {collapsed ? (
            <span
              className={cn(
                'break-keep text-[10px] font-semibold tracking-tight',
                isActive ? 'text-[var(--color-brand-ink)]' : '',
              )}
            >
              {item.label}
            </span>
          ) : (
            <span className="text-[12.5px] font-semibold tracking-tight">{item.label}</span>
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
          관리자 콘솔
        </span>
        <span className="font-mono text-[10px] tracking-wider text-[var(--color-ink-ghost)]">
          v{APP_VERSION}
        </span>
      </div>
    </div>
  )
}

function ShieldGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 2 L 13 4 V 8.5 C 13 11.2 10.8 13.2 8 14 C 5.2 13.2 3 11.2 3 8.5 V 4 Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M5.8 8.2 L 7.3 9.7 L 10.3 6.7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
