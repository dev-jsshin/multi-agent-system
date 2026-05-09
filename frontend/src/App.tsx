import { useEffect, useState } from 'react'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { MessageList } from './components/MessageList'
import { Composer } from './components/Composer'
import { useAgents } from './hooks/useAgents'
import { useChat } from './hooks/useChat'

export default function App() {
  const { health, state: connection } = useAgents()
  const [agent, setAgent] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const chat = useChat({ agent: agent ?? '' })

  // Default-select the first agent once /health resolves
  useEffect(() => {
    if (!agent && health?.agents.length) {
      setAgent(health.agents[0]!)
    }
  }, [agent, health])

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
        agents={health?.agents ?? []}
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
    </div>
  )
}
