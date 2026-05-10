import { useEffect, useMemo, useState } from 'react'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { MessageList } from './components/MessageList'
import { Composer } from './components/Composer'
import { TraceInspector } from './components/TraceInspector'
import { useAgents } from './hooks/useAgents'
import { useChat } from './hooks/useChat'

export default function App() {
  const { health, state: connection } = useAgents()
  const [agent, setAgent] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [showInspector, setShowInspector] = useState(true)
  const chat = useChat({ agent: agent ?? '' })

  // Hide sub-agents that are only reachable through a supervisor.
  const visibleAgents = useMemo(() => {
    const allAgents = health?.agents ?? []
    const delegated = new Set(allAgents.flatMap((a) => a.delegates_to ?? []))
    return allAgents.filter((a) => !delegated.has(a.name))
  }, [health])

  const workflows = health?.workflows ?? []

  // Default-select once /health resolves; prefer a workflow, then a
  // supervisor, then any standalone agent.
  useEffect(() => {
    if (agent) return
    if (workflows.length) {
      setAgent(workflows[0]!.name)
      return
    }
    if (visibleAgents.length) {
      const supervisor = visibleAgents.find((a) => a.kind === 'supervisor')
      setAgent((supervisor ?? visibleAgents[0]!).name)
    }
  }, [agent, visibleAgents, workflows])

  // ⌘/Ctrl + N starts a new conversation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        chat.reset()
        setDraft('')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chat])

  const handleSelectAgent = (a: string) => {
    if (a === agent) return
    chat.reset()
    setDraft('')
    setAgent(a)
  }

  const handleNewConversation = () => {
    chat.reset()
    setDraft('')
  }

  const handleSend = () => {
    const text = draft
    setDraft('')
    chat.send(text)
  }

  return (
    <div className="flex h-full w-full bg-[var(--color-canvas)]">
      <Sidebar
        agents={visibleAgents}
        workflows={workflows}
        selectedAgent={agent}
        onSelectAgent={handleSelectAgent}
        onNewConversation={handleNewConversation}
        health={health}
        connection={connection}
        threadId={chat.threadId}
      />

      <main className="flex h-full flex-1 flex-col">
        <TopBar
          agent={agent}
          threadId={chat.threadId}
          busy={chat.busy}
          onStop={chat.stop}
          inspectorOpen={showInspector}
          onToggleInspector={() => setShowInspector((v) => !v)}
        />

        <div className="flex-1 overflow-y-auto scrollbar-thin">
          <MessageList
            messages={chat.messages}
            agent={agent}
            onPromptClick={setDraft}
          />
        </div>

        <Composer
          agent={agent}
          value={draft}
          onChange={setDraft}
          onSend={handleSend}
          onStop={chat.stop}
          busy={chat.busy}
          disabled={!agent || connection === 'offline'}
        />
      </main>

      {showInspector && agent && (
        <TraceInspector
          runnable={agent}
          activeNode={chat.activeNode}
          busy={chat.busy}
          onClose={() => setShowInspector(false)}
        />
      )}
    </div>
  )
}
