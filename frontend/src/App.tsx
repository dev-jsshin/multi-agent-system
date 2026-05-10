import { Navigate, Route, Routes } from 'react-router-dom'
import { IconRail } from './components/IconRail'
import { AgentsSection } from './sections/AgentsSection'
import { ChatSection } from './sections/ChatSection'
import { HomeSection } from './sections/HomeSection'
import { RunsSection } from './sections/RunsSection'
import { ToolsSection } from './sections/ToolsSection'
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
            <Route path="/agents" element={<AgentsSection />} />
            <Route path="/tools" element={<ToolsSection />} />
            <Route path="/runs" element={<RunsSection />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </ChatProvider>
  )
}
