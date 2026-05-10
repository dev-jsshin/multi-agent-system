import type { ChatRequestBody, StreamEvent } from '@/types'

/**
 * Stream `/api/chat` (POST + SSE) one event at a time.
 *
 * Manual ReadableStream parsing — not EventSource, which only supports GET.
 * Spec: SSE events are separated by a blank line. Each event is a sequence of
 * `field: value` lines. Multiple `data:` lines join with newlines; the single
 * leading space after `:` is stripped per spec.
 */
export async function* streamChat(
  body: ChatRequestBody,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent, void, unknown> {
  const r = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
    signal,
  })

  if (!r.ok) {
    let detail = ''
    try {
      detail = await r.text()
    } catch {
      // ignore
    }
    throw new Error(`chat failed: ${r.status} ${r.statusText} ${detail}`)
  }
  if (!r.body) throw new Error('chat response has no body')

  const reader = r.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      // sse-starlette emits CRLF line endings; normalize so we can split
      // on a single \n\n separator regardless of the server's choice.
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')

      let sep
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const raw = buffer.slice(0, sep)
        buffer = buffer.slice(sep + 2)
        const ev = parseEvent(raw)
        if (ev) yield ev
      }
    }
  } finally {
    reader.releaseLock()
  }
}

function parseEvent(raw: string): StreamEvent | null {
  const lines = raw.split('\n')
  let event = 'message'
  const dataParts: string[] = []

  for (const line of lines) {
    if (line.startsWith(':')) continue // comment
    if (line.startsWith('event:')) {
      event = line.slice(6).trim()
    } else if (line.startsWith('data: ')) {
      dataParts.push(line.slice(6))
    } else if (line === 'data:') {
      dataParts.push('')
    } else if (line.startsWith('data:')) {
      dataParts.push(line.slice(5))
    }
  }
  const data = dataParts.join('\n')

  switch (event) {
    case 'thread':
      return { type: 'thread', data }
    case 'run':
      return { type: 'run', data }
    case 'agent_step':
      return { type: 'agent_step', data }
    case 'token':
      return { type: 'token', data }
    case 'tool_call': {
      try {
        return { type: 'tool_call', data: JSON.parse(data) }
      } catch {
        return null
      }
    }
    case 'tool_result': {
      try {
        return { type: 'tool_result', data: JSON.parse(data) }
      } catch {
        return null
      }
    }
    case 'error': {
      try {
        const parsed = JSON.parse(data) as { type: string; message: string }
        return { type: 'error', data: parsed }
      } catch {
        return { type: 'error', data: { type: 'parse', message: data } }
      }
    }
    case 'done':
      return { type: 'done' }
    default:
      return null
  }
}
