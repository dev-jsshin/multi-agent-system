import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChatSidebar } from '@/components/ChatSidebar'
import { Composer } from '@/components/Composer'
import { MessageList } from '@/components/MessageList'
import { SectionShell } from '@/components/SectionShell'
import { TopBar } from '@/components/TopBar'
import { TraceInspector } from '@/components/TraceInspector'
import { deleteThread, fetchThreadDetail, renameThread } from '@/api/threads'
import { useAgents } from '@/hooks/useAgents'
import { useThreads } from '@/hooks/useThreads'
import { buildOrchestrations, publicSingleAgents } from '@/lib/catalog'
import { useChatStore } from '@/state/chat-context'

export function ChatSection() {
  const { health, state: connection } = useAgents()
  const { threads, loading: threadsLoading, refresh: refreshThreads } = useThreads()
  const chat = useChatStore()
  const [draft, setDraft] = useState('')
  const location = useLocation()
  const navigate = useNavigate()

  // Honor a `targetAgent` handoff from /workflows or /agents 테스트 buttons.
  // Switch to a fresh draft for that target, then clear the location state
  // so a refresh doesn't keep re-triggering it.
  useEffect(() => {
    const target = (location.state as { targetAgent?: string } | null)?.targetAgent
    if (!target) return
    chat.selectAgent(target)
    setDraft('')
    navigate(location.pathname, { replace: true, state: null })
  }, [location, chat, navigate])

  const visibleAgents = useMemo(() => publicSingleAgents(health), [health])
  const orchestrations = useMemo(() => buildOrchestrations(health), [health])

  // Default-select once /health resolves and we don't yet have a target.
  useEffect(() => {
    if (chat.agent) return
    if (orchestrations.length) {
      chat.selectAgent(orchestrations[0]!.name)
      return
    }
    if (visibleAgents.length) {
      const supervisor = visibleAgents.find((a) => a.kind === 'supervisor')
      chat.selectAgent((supervisor ?? visibleAgents[0]!).name)
    }
  }, [chat, visibleAgents, orchestrations])

  // Reflect new threads in the sidebar list immediately.
  // threadId 가 처음 붙는 순간 + 스트리밍이 끝나는 순간 둘 다 refresh —
  // 백엔드 DB commit 과 SSE 이벤트 emit 순서가 어긋나도 사이드바가 새 대화를
  // 놓치지 않도록.
  useEffect(() => {
    if (chat.threadId) void refreshThreads()
  }, [chat.threadId, refreshThreads])
  useEffect(() => {
    if (!chat.busy && chat.threadId) void refreshThreads()
  }, [chat.busy, chat.threadId, refreshThreads])

  // ⌘/Ctrl + N starts a fresh draft (background streams stay alive).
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

  const handleRenameThread = async (id: string, title: string) => {
    try {
      await renameThread(id, title)
      await refreshThreads()
    } catch (e) {
      console.error('thread rename failed', e)
    }
  }

  const handleSend = () => {
    const text = draft
    setDraft('')
    void chat.send(text)
  }

  return (
    <div className="flex h-full w-full">
      <SectionShell
        sidebar={
          <ChatSidebar
            threads={threads}
            threadsLoading={threadsLoading}
            threadId={chat.threadId}
            agent={chat.agent}
            agents={visibleAgents}
            orchestrations={orchestrations}
            connection={connection}
            health={health}
            onNewConversation={handleNewConversation}
            onSelectThread={handleSelectThread}
            onDeleteThread={handleDeleteThread}
            onRenameThread={handleRenameThread}
            onSelectAgent={handleSelectAgent}
            isThreadStreaming={chat.isStreaming}
          />
        }
        main={
          <>
            <TopBar threadId={chat.threadId} busy={chat.busy} onStop={chat.stop} />

            <div className="flex-1 overflow-y-auto scrollbar-thin">
              <MessageList
                messages={chat.messages}
                agent={chat.agent}
                agents={visibleAgents}
                orchestrations={orchestrations}
                onSelectAgent={handleSelectAgent}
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
          </>
        }
      />

      {chat.agent && (
        <TraceInspector
          runnable={chat.agent}
          activeNode={chat.activeNode}
          busy={chat.busy}
        />
      )}
    </div>
  )
}
