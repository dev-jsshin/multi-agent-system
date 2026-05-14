import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChatHeader } from '@/components/ChatHeader'
import { ChatRightRail } from '@/components/ChatRightRail'
import { Composer } from '@/components/Composer'
import { MessageList } from '@/components/MessageList'
import { deleteThread, fetchThreadDetail, renameThread } from '@/api/threads'
import { useAgents } from '@/hooks/useAgents'
import { useThreads } from '@/hooks/useThreads'
import { buildOrchestrations, publicSingleAgents } from '@/lib/catalog'
import { useChatStore } from '@/state/chat-context'

interface ChatSectionProps {
  /** 특정 에이전트로 강제 고정 (예: /rpa/new 의 rpa_designer). 설정 시 picker 가
   *  해당 에이전트만 노출하고 자동 선택 로직을 끈다. 사용자가 다른 에이전트로
   *  넘어가는 길을 막아 surface 격리. */
  lockedAgent?: string
}

export function ChatSection({ lockedAgent }: ChatSectionProps = {}) {
  const { health, state: connection } = useAgents()
  const { threads, refresh: refreshThreads } = useThreads()
  const chat = useChatStore()
  const [draft, setDraft] = useState('')
  const location = useLocation()
  const navigate = useNavigate()

  // /agents · /workflows · /rpa 카드에서 진입한 경우 → 그 runnable 로 새 대화 시작.
  // lockedAgent 모드에서도 initialDraft 는 처리 (composer 자동 채움). targetAgent
  // 는 lockedAgent 가 우선이라 무시.
  useEffect(() => {
    const st = location.state as
      | { targetAgent?: string; initialDraft?: string }
      | null
    const target = st?.targetAgent
    const initialDraft = st?.initialDraft
    if (!target && !initialDraft) return
    if (chat.threadId) chat.newChat()
    if (target && !lockedAgent) chat.selectAgent(target)
    setDraft(initialDraft ?? '')
    navigate(location.pathname, { replace: true, state: null })
  }, [location, chat, navigate, lockedAgent])

  // visibleAgents: 일반 모드는 chat 카테고리 단일 에이전트 전체.
  // lockedAgent 모드는 그 에이전트 한 명만 — picker 에 선택지 없음 = 잠금 효과.
  const visibleAgents = useMemo(() => {
    if (lockedAgent) {
      const found = (health?.agents ?? []).find((a) => a.name === lockedAgent)
      return found ? [found] : []
    }
    return publicSingleAgents(health)
  }, [health, lockedAgent])
  const orchestrations = useMemo(
    () => (lockedAgent ? [] : buildOrchestrations(health)),
    [health, lockedAgent],
  )

  useEffect(() => {
    // lockedAgent 모드: 무조건 그 에이전트로 (이미 같으면 noop).
    if (lockedAgent) {
      if (chat.agent !== lockedAgent) chat.selectAgent(lockedAgent)
      return
    }
    if (chat.agent) return
    if (orchestrations.length) {
      chat.selectAgent(orchestrations[0]!.name)
      return
    }
    if (visibleAgents.length) {
      const supervisor = visibleAgents.find((a) => a.kind === 'supervisor')
      chat.selectAgent((supervisor ?? visibleAgents[0]!).name)
    }
  }, [chat, visibleAgents, orchestrations, lockedAgent])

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
    if (a === chat.agent && !chat.threadId) return
    if (chat.threadId) chat.newChat()
    chat.selectAgent(a)
    setDraft('')
  }

  const handleNewChat = () => {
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

  const activeThreads = useMemo(
    () => (chat.agent ? threads.filter((t) => t.agent === chat.agent) : []),
    [chat.agent, threads],
  )

  // 활성 에이전트 category 가 'rpa' 면 우측 패널을 라이브 브라우저 프리뷰로 교체.
  const activeAgentIsRpa = useMemo(() => {
    if (!chat.agent) return false
    const found = (health?.agents ?? []).find((a) => a.name === chat.agent)
    return (found?.category ?? 'chat') === 'rpa'
  }, [chat.agent, health])

  return (
    <div className="flex h-full w-full bg-[var(--color-brand-soft)]">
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
        <ChatRightRail
          runnable={chat.agent}
          activeNode={chat.activeNode}
          busy={chat.busy}
          threads={activeThreads}
          threadId={chat.threadId}
          isStreaming={chat.isStreaming}
          livePreview={activeAgentIsRpa}
          onNewChat={handleNewChat}
          onSelectThread={handleSelectThread}
          onDeleteThread={handleDeleteThread}
          onRenameThread={handleRenameThread}
        />
      )}
    </div>
  )
}
