import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchHealth } from '@/api/health'
import type { ConnectionState, HealthResponse } from '@/types'

export function useAgents() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [state, setState] = useState<ConnectionState>('connecting')
  const cancelledRef = useRef(false)

  const load = useCallback(async () => {
    try {
      const ac = new AbortController()
      const timer = setTimeout(() => ac.abort(), 4000)
      const data = await fetchHealth(ac.signal)
      clearTimeout(timer)
      if (cancelledRef.current) return
      setHealth(data)
      setState('online')
    } catch {
      if (cancelledRef.current) return
      setState('offline')
    }
  }, [])

  useEffect(() => {
    cancelledRef.current = false
    void load()
    const id = window.setInterval(load, 8000)
    return () => {
      cancelledRef.current = true
      window.clearInterval(id)
    }
  }, [load])

  return { health, state, refresh: load }
}
