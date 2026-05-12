import { useCallback, useEffect, useState } from 'react'
import { fetchThreads } from '@/api/threads'
import type { ThreadSummary } from '@/types'

export function useThreads() {
  const [threads, setThreads] = useState<ThreadSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const ac = new AbortController()
      const list = await fetchThreads(ac.signal)
      setThreads(list)
      setError(null)
    } catch (e) {
      const err = e as Error
      if (err.name !== 'AbortError') setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { threads, loading, error, refresh }
}
