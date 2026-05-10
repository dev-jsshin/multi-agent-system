import { useCallback, useEffect, useRef, useState } from 'react'
import { streamChat } from '@/api/chat'
import type { ChatMessage } from '@/types'

interface UseChatArgs {
  agent: string
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

export function useChat({ agent }: UseChatArgs) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [threadId, setThreadId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Most recently entered leaf node — used by the trace inspector to
  // highlight which agent / workflow node is currently active.
  const [activeNode, setActiveNode] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  // Always abort in-flight stream on unmount
  useEffect(
    () => () => {
      abortRef.current?.abort()
    },
    [],
  )

  const reset = useCallback(() => {
    abortRef.current?.abort()
    setMessages([])
    setThreadId(null)
    setBusy(false)
    setActiveNode(null)
  }, [])

  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || busy) return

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
        agent,
        content: '',
        status: 'streaming',
        toolCalls: [],
        createdAt: Date.now(),
      }

      setMessages((m) => [...m, userMsg, assistantMsg])
      setBusy(true)

      const ac = new AbortController()
      abortRef.current = ac

      try {
        for await (const ev of streamChat(
          {
            agent,
            message: trimmed,
            thread_id: threadId ?? undefined,
          },
          ac.signal,
        )) {
          if (ev.type === 'thread') {
            setThreadId((cur) => cur ?? ev.data)
          } else if (ev.type === 'agent_step') {
            // Supervisor delegated to a sub-agent (or workflow advanced to
            // its next node) — reflect it in the bubble label and the
            // trace inspector's active-node highlight.
            setActiveNode(ev.data)
            setMessages((m) =>
              m.map((msg) =>
                msg.id === assistantId ? { ...msg, agent: ev.data } : msg,
              ),
            )
          } else if (ev.type === 'token') {
            setMessages((m) =>
              m.map((msg) =>
                msg.id === assistantId
                  ? { ...msg, content: msg.content + ev.data }
                  : msg,
              ),
            )
          } else if (ev.type === 'tool_call') {
            const payload = ev.data
            setMessages((m) =>
              m.map((msg) =>
                msg.id === assistantId
                  ? {
                      ...msg,
                      toolCalls: [
                        ...msg.toolCalls,
                        {
                          id: payload.id,
                          name: payload.name,
                          args: payload.args,
                          node: payload.node,
                          status: 'running',
                          startedAt: Date.now(),
                        },
                      ],
                    }
                  : msg,
              ),
            )
          } else if (ev.type === 'tool_result') {
            const payload = ev.data
            setMessages((m) =>
              m.map((msg) =>
                msg.id === assistantId
                  ? {
                      ...msg,
                      toolCalls: msg.toolCalls.map((tc) =>
                        tc.id === payload.id
                          ? {
                              ...tc,
                              result: payload.result,
                              status: 'success',
                              endedAt: Date.now(),
                            }
                          : tc,
                      ),
                    }
                  : msg,
              ),
            )
          } else if (ev.type === 'error') {
            setMessages((m) =>
              m.map((msg) =>
                msg.id === assistantId
                  ? {
                      ...msg,
                      status: 'error',
                      error: `${ev.data.type}: ${ev.data.message}`,
                    }
                  : msg,
              ),
            )
          } else if (ev.type === 'done') {
            setMessages((m) =>
              m.map((msg) =>
                msg.id === assistantId && msg.status === 'streaming'
                  ? { ...msg, status: 'complete' }
                  : msg,
              ),
            )
          }
        }
      } catch (e) {
        if ((e as Error).name === 'AbortError') {
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId
                ? { ...msg, status: 'complete' }
                : msg,
            ),
          )
        } else {
          const err = e as Error
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantId
                ? {
                    ...msg,
                    status: 'error',
                    error: `network: ${err.message}`,
                  }
                : msg,
            ),
          )
        }
      } finally {
        setBusy(false)
        abortRef.current = null
      }
    },
    [agent, busy, threadId],
  )

  return { messages, threadId, busy, activeNode, send, reset, stop }
}
