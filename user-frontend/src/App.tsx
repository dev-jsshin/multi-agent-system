import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppHeader } from './components/AppHeader'
import { IconRail } from './components/IconRail'
import { AgentsSection } from './sections/AgentsSection'
import { AnalyticsSection } from './sections/AnalyticsSection'
import { ChatSection } from './sections/ChatSection'
import { HomeSection } from './sections/HomeSection'
import { KnowledgeSection } from './sections/KnowledgeSection'
import { LoginSection } from './sections/LoginSection'
import { RpaScriptDetailSection } from './sections/RpaScriptDetail'
import { RpaSection } from './sections/RpaSection'
import { RunsSection } from './sections/RunsSection'
import { AuthCenterSection } from './sections/AuthCenterSection'
import { ToolsSection } from './sections/ToolsSection'
import { AgentDetail, WorkflowDetail } from './sections/WorkflowDetail'
import { WorkflowsSection } from './sections/WorkflowsSection'
import { ChatProvider } from './state/chat-context'
import { useAuth } from './hooks/useAuth'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginSection />} />
      <Route path="/*" element={<Protected />} />
    </Routes>
  )
}

function Protected() {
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
  return (
    <ChatProvider>
      <div className="flex h-full w-full bg-[var(--color-canvas)]">
        <IconRail />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader />
          <div className="min-h-0 flex-1">
            <Routes>
              <Route path="/" element={<HomeSection />} />
              <Route path="/chat" element={<ChatSection />} />
              <Route path="/workflows" element={<WorkflowsSection />} />
              <Route path="/workflows/:name" element={<WorkflowDetail />} />
              <Route path="/agents" element={<AgentsSection scope="system" />} />
              <Route path="/my-agents" element={<AgentsSection scope="mine" />} />
              <Route path="/agents/:name" element={<AgentDetail />} />
              <Route path="/tools" element={<ToolsSection />} />
              <Route path="/rpa" element={<RpaSection />} />
              <Route
                path="/rpa/new"
                element={<ChatSection lockedAgent="rpa_designer" />}
              />
              <Route path="/rpa/:id" element={<RpaScriptDetailSection />} />
              <Route path="/knowledge" element={<KnowledgeSection />} />
              <Route path="/runs" element={<RunsSection />} />
              <Route path="/analytics" element={<AnalyticsSection />} />
              <Route path="/auth-center" element={<AuthCenterSection />} />
              <Route path="/settings/gws" element={<Navigate to="/auth-center" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </div>
      </div>
    </ChatProvider>
  )
}
