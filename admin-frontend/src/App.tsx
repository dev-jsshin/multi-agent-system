import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Bot, Boxes, LogOut, Plug, Users, Workflow } from 'lucide-react'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { LoginPage } from './pages/LoginPage'
import { AgentsPage } from './pages/AgentsPage'
import { WorkflowsPage } from './pages/WorkflowsPage'
import { McpPage } from './pages/McpPage'
import { UsersPage } from './pages/UsersPage'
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
  if (!me) {
    return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  }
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

function Shell({ children }: { children: React.ReactNode }) {
  const { me, logout } = useAuth()
  return (
    <div className="flex h-screen w-full bg-[var(--color-canvas)]">
      <aside className="flex h-full w-[228px] flex-col border-r border-[var(--color-line)] bg-[var(--color-rail)]">
        <div className="px-4 pt-5 pb-4">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--color-ink-faint)]">
            관리자 콘솔
          </div>
          <div className="mt-0.5 text-[14px] font-bold tracking-tight text-[var(--color-ink)]">
            Multi-Agent
          </div>
        </div>
        <nav className="flex-1 px-2">
          <NavItem to="/agents" icon={Bot}>에이전트</NavItem>
          <NavItem to="/workflows" icon={Workflow}>워크플로우</NavItem>
          <NavItem to="/mcp" icon={Plug}>MCP 도구</NavItem>
          <NavItem to="/users" icon={Users}>사용자</NavItem>
        </nav>
        <div className="border-t border-[var(--color-line)] px-3 py-2.5">
          <div className="flex items-center gap-2 px-1 pb-2">
            <Boxes className="h-3 w-3 text-[var(--color-ink-faint)]" />
            <span className="truncate text-[11px] text-[var(--color-ink-soft)]">{me?.email}</span>
          </div>
          <button
            onClick={() => void logout()}
            className={cn(
              'inline-flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11.5px] font-semibold',
              'text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
            )}
          >
            <LogOut className="h-3 w-3 stroke-[1.75]" />
            로그아웃
          </button>
        </div>
      </aside>
      <main className="flex h-full flex-1 flex-col overflow-hidden">{children}</main>
    </div>
  )
}

function NavItem({
  to,
  icon: Icon,
  children,
}: {
  to: string
  icon: React.ComponentType<{ className?: string }>
  children: React.ReactNode
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[12.5px] font-semibold transition-colors',
          isActive
            ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
            : 'text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={cn(
              'h-3.5 w-3.5 stroke-[1.75]',
              isActive ? 'text-[var(--color-brand)]' : 'text-[var(--color-ink-faint)]',
            )}
          />
          <span>{children}</span>
        </>
      )}
    </NavLink>
  )
}
