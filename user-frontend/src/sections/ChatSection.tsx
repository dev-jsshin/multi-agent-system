import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChatHeader } from '@/components/ChatHeader'
import { Composer } from '@/components/Composer'
import { MessageList } from '@/components/MessageList'
import { TraceInspector } from '@/components/TraceInspector'
import { deleteThread, fetchThreadDetail, renameThread } from '@/api/threads'
import { useAgents } from '@/hooks/useAgents'
import { useThreads } from '@/hooks/useThreads'
import { buildOrchestrations, publicSingleAgents } from '@/lib/catalog'
import { useChatStore } from '@/state/chat-context'

export function ChatSection() {
  const { health, state: connection } = useAgents()
  const { threads, refresh: refreshThreads } = useThreads()
  const chat = useChatStore()
  const [draft, setDraft] = useState('')
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const target = (location.state as { targetAgent?: string } | null)?.targetAgent
    if (!target) return
    chat.selectAgent(target)
    setDraft('')
    navigate(location.pathname, { replace: true, state: null })
  }, [location, chat, navigate])

  const visibleAgents = useMemo(() => publicSingleAgents(health), [health])
  const orchestrations = useMemo(() => buildOrchestrations(health), [health])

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

  useEffect(() => {
    if (chat.threadId) void refreshThreads()
  }, [chat.threadId, refreshThreads])
  useEffect(() => {
    if (!chat.busy && chat.threadId) void refreshThreads()
  }, [chat.busy, chat.threadId, refreshThreads])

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
    // 리스트의 runnable 클릭 = 그 runnable 로 새 대화 시작.
    // 같은 runnable + 빈 대화면 no-op.
    if (a === chat.agent && !chat.threadId) return
    if (chat.threadId) chat.newChat()
    chat.selectAgent(a)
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
      <div className="flex min-w-0 flex-1 flex-col">
        <ChatHeader
          agent={chat.agent}
          agents={visibleAgents}
          orchestrations={orchestrations}
          threads={threads}
          threadId={chat.threadId}
          busy={chat.busy}
          isStreaming={chat.isStreaming}
          onSelectAgent={handleSelectAgent}
          onSelectThread={handleSelectThread}
          onDeleteThread={handleDeleteThread}
          onRenameThread={handleRenameThread}
          onStop={chat.stop}
        />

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
      </div>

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
