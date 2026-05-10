import { useEffect, useMemo, useState } from 'react'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { MessageList } from './components/MessageList'
import { Composer } from './components/Composer'
import { TraceInspector } from './components/TraceInspector'
import { useAgents } from './hooks/useAgents'
import { useChat } from './hooks/useChat'
import { useThreads } from './hooks/useThreads'
import { deleteThread, fetchThreadDetail } from './api/threads'

export default function App() {
  const { health, state: connection } = useAgents()
  const { threads, loading: threadsLoading, refresh: refreshThreads } = useThreads()
  const chat = useChat()
  const [draft, setDraft] = useState('')
  const [showInspector, setShowInspector] = useState(true)

  const visibleAgents = useMemo(() => {
    const allAgents = health?.agents ?? []
    const delegated = new Set(allAgents.flatMap((a) => a.delegates_to ?? []))
    return allAgents.filter((a) => !delegated.has(a.name))
  }, [health])

  const workflows = health?.workflows ?? []

  // Default-select once /health resolves and we don't yet have a target.
  useEffect(() => {
    if (chat.agent) return
    if (workflows.length) {
      chat.selectAgent(workflows[0]!.name)
      return
    }
    if (visibleAgents.length) {
      const supervisor = visibleAgents.find((a) => a.kind === 'supervisor')
      chat.selectAgent((supervisor ?? visibleAgents[0]!).name)
    }
  }, [chat, visibleAgents, workflows])

  // Whenever a thread is created or opened, refresh the sidebar list so
  // the new entry shows up immediately.
  useEffect(() => {
    if (chat.threadId) void refreshThreads()
  }, [chat.threadId, refreshThreads])

  // ⌘/Ctrl + N starts a new draft (does NOT abort background streams).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        chat.newChat()
        setDraft('')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chat])

  const handleSelectAgent = (a: string) => {
    if (a === chat.agent && !chat.threadId) return
    chat.selectAgent(a)
    setDraft('')
  }

  const handleNewConversation = () => {
    chat.newChat()
    setDraft('')
  }

  const handleSelectThread = async (id: string) => {
    if (id === chat.threadId) return
    try {
      const detail = await fetchThreadDetail(id)
      chat.selectThread(detail)
      setDraft('')
    } catch (e) {
      console.error('thread load failed', e)
    }
  }

  const handleDeleteThread = async (id: string) => {
    try {
      await deleteThread(id)
      chat.removeThread(id)
      await refreshThreads()
    } catch (e) {
      console.error('thread delete failed', e)
    }
  }

  const handleSend = () => {
    const text = draft
    setDraft('')
    // Fire and forget — the stream lives in `chat.threads` and continues
    // even if the user navigates away.
    void chat.send(text)
  }

  return (
    <div className="flex h-full w-full bg-[var(--color-canvas)]">
      <Sidebar
        agents={visibleAgents}
        workflows={workflows}
        threads={threads}
        threadsLoading={threadsLoading}
        selectedAgent={chat.agent}
        onSelectAgent={handleSelectAgent}
        onSelectThread={handleSelectThread}
        onDeleteThread={handleDeleteThread}
        onNewConversation={handleNewConversation}
        health={health}
        connection={connection}
        threadId={chat.threadId}
        isThreadStreaming={chat.isStreaming}
      />

      <main className="flex h-full flex-1 flex-col">
        <TopBar
          agent={chat.agent}
          threadId={chat.threadId}
          busy={chat.busy}
          onStop={chat.stop}
          inspectorOpen={showInspector}
          onToggleInspector={() => setShowInspector((v) => !v)}
        />

        <div className="flex-1 overflow-y-auto scrollbar-thin">
          <MessageList
            messages={chat.messages}
            agent={chat.agent}
            onPromptClick={setDraft}
          />
        </div>

        <Composer
          agent={chat.agent}
          value={draft}
          onChange={setDraft}
          onSend={handleSend}
          onStop={chat.stop}
          busy={chat.busy}
          disabled={!chat.agent || connection === 'offline'}
        />
      </main>

      {showInspector && chat.agent && (
        <TraceInspector
          runnable={chat.agent}
          activeNode={chat.activeNode}
          busy={chat.busy}
          onClose={() => setShowInspector(false)}
        />
      )}
    </div>
  )
}
