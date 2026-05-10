import { Navigate, Route, Routes } from 'react-router-dom'
import { IconRail } from './components/IconRail'
import { AgentsSection } from './sections/AgentsSection'
import { AnalyticsSection } from './sections/AnalyticsSection'
import { ChatSection } from './sections/ChatSection'
import { HomeSection } from './sections/HomeSection'
import { KnowledgeSection } from './sections/KnowledgeSection'
import { RunsSection } from './sections/RunsSection'
import { ToolsSection } from './sections/ToolsSection'
import { AgentDetail, WorkflowDetail } from './sections/WorkflowDetail'
import { WorkflowsSection } from './sections/WorkflowsSection'
import { ChatProvider } from './state/chat-context'

export default function App() {
  return (
    <ChatProvider>
      <div className="flex h-full w-full bg-[var(--color-canvas)]">
        <IconRail />
        <div className="flex-1 min-w-0">
          <Routes>
            <Route path="/" element={<HomeSection />} />
            <Route path="/chat" element={<ChatSection />} />
            <Route path="/workflows" element={<WorkflowsSection />} />
            <Route path="/workflows/:name" element={<WorkflowDetail />} />
            <Route path="/agents" element={<AgentsSection />} />
            <Route path="/agents/:name" element={<AgentDetail />} />
            <Route path="/tools" element={<ToolsSection />} />
            <Route path="/knowledge" element={<KnowledgeSection />} />
            <Route path="/runs" element={<RunsSection />} />
            <Route path="/analytics" element={<AnalyticsSection />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </ChatProvider>
  )
}
