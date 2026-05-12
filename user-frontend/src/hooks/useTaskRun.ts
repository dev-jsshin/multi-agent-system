import { useCallback, useRef, useState } from 'react'
import { streamChat } from '@/api/chat'

interface ToolEvent {
  id: string
  name: string
  args: unknown
  result?: unknown
  status: 'running' | 'success'
}

interface TaskRunState {
  running: boolean
  output: string
  activeNode: string | null
  /** Names of nodes the run has visited so far, in order. */
  history: string[]
  toolCalls: ToolEvent[]
  error: string | null
  threadId: string | null
  runId: string | null
  startedAt: number | null
  endedAt: number | null
}

const initial: TaskRunState = {
  running: false,
  output: '',
  activeNode: null,
  history: [],
  toolCalls: [],
  error: null,
  threadId: null,
  runId: null,
  startedAt: null,
  endedAt: null,
}

/**
 * One-shot single-task runner used by the workflow detail page's
 * 단발 실행 panel. Reuses the /chat SSE stream but renders the
 * response in a single output area + live trace rather than the
 * multi-turn chat bubbles.
 */
export function useTaskRun() {
  const [state, setState] = useState<TaskRunState>(initial)
  const abortRef = useRef<AbortController | null>(null)

  const reset = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setState(initial)
  }, [])

  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const run = useCallback(async (agent: string, input: string) => {
    const trimmed = input.trim()
    if (!trimmed) return
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac

    setState({
      ...initial,
      running: true,
      startedAt: Date.now(),
    })

    try {
      for await (const ev of streamChat({ agent, message: trimmed }, ac.signal)) {
        if (ev.type === 'thread') {
          setState((s) => ({ ...s, threadId: ev.data }))
        } else if (ev.type === 'run') {
          setState((s) => ({ ...s, runId: ev.data }))
        } else if (ev.type === 'agent_step') {
          const nodeName = ev.data
          setState((s) => ({
            ...s,
            activeNode: nodeName,
            history: s.history[s.history.length - 1] === nodeName ? s.history : [...s.history, nodeName],
          }))
        } else if (ev.type === 'token') {
          const text = ev.data
          setState((s) => ({ ...s, output: s.output + text }))
        } else if (ev.type === 'tool_call') {
          const p = ev.data
          setState((s) => ({
            ...s,
            toolCalls: [
              ...s.toolCalls,
              { id: p.id, name: p.name, args: p.args, status: 'running' },
            ],
          }))
        } else if (ev.type === 'tool_result') {
          const p = ev.data
          setState((s) => ({
            ...s,
            toolCalls: s.toolCalls.map((tc) =>
              tc.id === p.id ? { ...tc, result: p.result, status: 'success' } : tc,
            ),
          }))
        } else if (ev.type === 'error') {
          setState((s) => ({
            ...s,
            error: `${ev.data.type}: ${ev.data.message}`,
          }))
        } else if (ev.type === 'done') {
          setState((s) => ({ ...s, endedAt: Date.now() }))
        }
      }
    } catch (e) {
      if (!ac.signal.aborted) {
        setState((s) => ({ ...s, error: (e as Error).message }))
      }
    } finally {
      if (abortRef.current === ac) abortRef.current = null
      setState((s) => ({
        ...s,
        running: false,
        endedAt: s.endedAt ?? Date.now(),
        activeNode: null,
      }))
    }
  }, [])

  return { ...state, run, stop, reset }
}
