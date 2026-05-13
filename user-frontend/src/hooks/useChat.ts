import { useCallback, useEffect, useRef, useState } from 'react'
import { streamChat } from '@/api/chat'
import type { ChatMessage, ThreadDetail } from '@/types'

/**
 * Multi-thread chat manager.
 *
 * Each thread (real or pending) lives in `threads` keyed by `threadId`.
 * The "current view" is determined by `currentThreadId` (null = a draft
 * for `draftAgent`, no thread created yet). Switching agents or threads
 * never aborts any in-flight stream — streams continue in the background
 * and you'll see their final state when you come back. This matches
 * ChatGPT / Claude.ai behavior.
 */

interface ThreadState {
  threadId: string
  agent: string
  messages: ChatMessage[]
  status: 'streaming' | 'complete' | 'error'
  activeNode: string | null
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

function patchThread(
  threads: Map<string, ThreadState>,
  threadId: string,
  fn: (s: ThreadState) => ThreadState,
): Map<string, ThreadState> {
  const cur = threads.get(threadId)
  if (!cur) return threads
  const next = new Map(threads)
  next.set(threadId, fn(cur))
  return next
}

function patchAssistant(
  s: ThreadState,
  assistantId: string,
  fn: (m: ChatMessage) => ChatMessage,
): ThreadState {
  return { ...s, messages: s.messages.map((m) => (m.id === assistantId ? fn(m) : m)) }
}

export interface UseChatReturn {
  // Current view
  threadId: string | null
  agent: string | null
  messages: ChatMessage[]
  busy: boolean
  activeNode: string | null
  // Background introspection — sidebar uses this to mark live threads
  isStreaming: (threadId: string) => boolean
  // Actions
  selectAgent: (agent: string) => void
  selectThread: (detail: ThreadDetail) => void
  newChat: () => void
  send: (text: string) => Promise<void>
  stop: () => void
  removeThread: (threadId: string) => void
}

export function useChat(): UseChatReturn {
  const [threads, setThreads] = useState<Map<string, ThreadState>>(new Map())
  const [currentThreadId, setCurrentThreadId] = useState<string | null>(null)
  const [draftAgent, setDraftAgent] = useState<string | null>(null)
  const abortRefs = useRef<Map<string, AbortController>>(new Map())

  // Snapshot for the stable `send` callback to read from without
  // re-creating itself every state change.
  const snap = useRef({ threads, currentThreadId, draftAgent })
  snap.current = { threads, currentThreadId, draftAgent }

  // Abort everything on unmount.
  useEffect(
    () => () => {
      for (const ac of abortRefs.current.values()) ac.abort()
      abortRefs.current.clear()
    },
    [],
  )

  const currentThread = currentThreadId ? threads.get(currentThreadId) : undefined
  const messages = currentThread?.messages ?? []
  const agent = currentThread?.agent ?? draftAgent
  const busy = currentThread?.status === 'streaming'
  const activeNode = currentThread?.activeNode ?? null

  const isStreaming = useCallback(
    (id: string) => threads.get(id)?.status === 'streaming',
    [threads],
  )

  const selectAgent = useCallback((a: string) => {
    setDraftAgent(a)
    setCurrentThreadId(null)
  }, [])

  const newChat = useCallback(() => {
    setCurrentThreadId(null)
  }, [])

  const selectThread = useCallback((detail: ThreadDetail) => {
    setThreads((t) => {
      // If we already have a (possibly live) copy, don't overwrite it
      // with the server replay — the in-memory state is fresher.
      if (t.has(detail.id)) return t
      const next = new Map(t)
      next.set(detail.id, {
        threadId: detail.id,
        agent: detail.agent,
        messages: detail.messages.map((m, i) => ({
          id: `${detail.id}-${i}`,
          role: m.role,
          content: m.content,
          agent: m.agent ?? undefined,
          // backend pre-flight 차단 메시지는 content 가 비고 auth_required 가 set 됨
          // → 화면에서는 ChatHeader / Message 가 카드로 렌더.
          status: m.auth_required ? 'error' : 'complete',
          authRequired: m.auth_required,
          toolCalls: [],
          createdAt: detail.created_at * 1000 + i,
        })),
        status: 'complete',
        activeNode: null,
      })
      return next
    })
    setCurrentThreadId(detail.id)
  }, [])

  const stop = useCallback(() => {
    if (!currentThreadId) return
    abortRefs.current.get(currentThreadId)?.abort()
  }, [currentThreadId])

  const removeThread = useCallback((id: string) => {
    abortRefs.current.get(id)?.abort()
    abortRefs.current.delete(id)
    setThreads((t) => {
      if (!t.has(id)) return t
      const next = new Map(t)
      next.delete(id)
      return next
    })
    setCurrentThreadId((cur) => (cur === id ? null : cur))
  }, [])

  const send = useCallback(async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return

    const { threads: tNow, currentThreadId: curId, draftAgent: dAgent } = snap.current

    let targetThreadId: string
    let targetAgent: string

    if (curId) {
      const existing = tNow.get(curId)
      if (!existing) return
      // Don't allow a second send into a thread that's still streaming.
      if (existing.status === 'streaming') return
      targetThreadId = curId
      targetAgent = existing.agent
    } else {
      if (!dAgent) return
      targetThreadId = newId()
      targetAgent = dAgent
    }

    const userMsg: ChatMessage = {
      id: newId(),
      role: 'user',
      content: trimmed,
      status: 'complete',
      toolCalls: [],
      createdAt: Date.now(),
    }
    const assistantId = newId()
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      agent: targetAgent,
      content: '',
      status: 'streaming',
      toolCalls: [],
      createdAt: Date.now(),
    }

    setThreads((tmap) => {
      const existing = tmap.get(targetThreadId)
      const base: ThreadState = existing ?? {
        threadId: targetThreadId,
        agent: targetAgent,
        messages: [],
        status: 'complete',
        activeNode: null,
      }
      const next = new Map(tmap)
      next.set(targetThreadId, {
        ...base,
        messages: [...base.messages, userMsg, assistantMsg],
        status: 'streaming',
        activeNode: null,
      })
      return next
    })
    setCurrentThreadId(targetThreadId)

    const ac = new AbortController()
    abortRefs.current.set(targetThreadId, ac)

    try {
      for await (const ev of streamChat(
        { agent: targetAgent, message: trimmed, thread_id: targetThreadId },
        ac.signal,
      )) {
        if (ev.type === 'thread') {
          // We already know — frontend generated the id.
        } else if (ev.type === 'agent_step') {
          const stepAgent = ev.data
          setThreads((t) =>
            patchThread(t, targetThreadId, (s) => ({
              ...patchAssistant(s, assistantId, (m) => ({ ...m, agent: stepAgent })),
              activeNode: stepAgent,
            })),
          )
        } else if (ev.type === 'token') {
          const text = ev.data
          setThreads((t) =>
            patchThread(t, targetThreadId, (s) =>
              patchAssistant(s, assistantId, (m) => ({ ...m, content: m.content + text })),
            ),
          )
        } else if (ev.type === 'tool_call') {
          const payload = ev.data
          setThreads((t) =>
            patchThread(t, targetThreadId, (s) =>
              patchAssistant(s, assistantId, (m) => ({
                ...m,
                toolCalls: [
                  ...m.toolCalls,
                  {
                    id: payload.id,
                    name: payload.name,
                    args: payload.args,
                    node: payload.node,
                    status: 'running',
                    startedAt: Date.now(),
                  },
                ],
              })),
            ),
          )
        } else if (ev.type === 'tool_result') {
          const payload = ev.data
          setThreads((t) =>
            patchThread(t, targetThreadId, (s) =>
              patchAssistant(s, assistantId, (m) => ({
                ...m,
                toolCalls: m.toolCalls.map((tc) =>
                  tc.id === payload.id
                    ? { ...tc, result: payload.result, status: 'success', endedAt: Date.now() }
                    : tc,
                ),
              })),
            ),
          )
        } else if (ev.type === 'error') {
          const errPayload = ev.data as {
            type: string
            message: string
            missing?: Array<{ service: string; label: string }>
            redirect?: string
          }
          // auth_required 는 LLM 호출 전에 backend 가 막은 사전 체크 결과.
          // 별도 카드로 렌더하므로 일반 error string 이 아닌 authRequired 필드로 분리.
          const isAuthRequired = errPayload.type === 'auth_required'
          setThreads((t) =>
            patchThread(t, targetThreadId, (s) => ({
              ...patchAssistant(s, assistantId, (m) =>
                isAuthRequired
                  ? {
                      ...m,
                      status: 'error',
                      authRequired: {
                        message: errPayload.message,
                        redirect: errPayload.redirect ?? '/auth-center',
                        missing: errPayload.missing,
                      },
                    }
                  : {
                      ...m,
                      status: 'error',
                      error: `${errPayload.type}: ${errPayload.message}`,
                    },
              ),
              status: 'error',
            })),
          )
        } else if (ev.type === 'done') {
          setThreads((t) =>
            patchThread(t, targetThreadId, (s) => ({
              ...patchAssistant(s, assistantId, (m) =>
                m.status === 'streaming' ? { ...m, status: 'complete' } : m,
              ),
              status: s.status === 'error' ? 'error' : 'complete',
            })),
          )
        }
      }
    } catch (e) {
      if (ac.signal.aborted) {
        setThreads((t) =>
          patchThread(t, targetThreadId, (s) => ({
            ...patchAssistant(s, assistantId, (m) =>
              m.status === 'streaming' ? { ...m, status: 'complete' } : m,
            ),
            status: s.status === 'error' ? 'error' : 'complete',
          })),
        )
      } else {
        const err = e as Error
        setThreads((t) =>
          patchThread(t, targetThreadId, (s) => ({
            ...patchAssistant(s, assistantId, (m) => ({
              ...m,
              status: 'error',
              error: `network: ${err.message}`,
            })),
            status: 'error',
          })),
        )
      }
    } finally {
      if (abortRefs.current.get(targetThreadId) === ac) {
        abortRefs.current.delete(targetThreadId)
      }
      // Belt-and-suspenders: if the stream ended without ever yielding
      // 'done' (e.g. server hung up), make sure status reflects that.
      setThreads((t) =>
        patchThread(t, targetThreadId, (s) =>
          s.status === 'streaming' ? { ...s, status: 'complete' } : s,
        ),
      )
    }
  }, [])

  return {
    threadId: currentThreadId,
    agent,
    messages,
    busy,
    activeNode,
    isStreaming,
    selectAgent,
    selectThread,
    newChat,
    send,
    stop,
    removeThread,
  }
}
