import { useEffect, useState } from 'react'
import { fetchHealth } from '@/api/health'
import type { ConnectionState, HealthResponse } from '@/types'

export function useAgents() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [state, setState] = useState<ConnectionState>('connecting')

  useEffect(() => {
    let cancelled = false

    const load = async () => {
      try {
        const ac = new AbortController()
        const timer = setTimeout(() => ac.abort(), 4000)
        const data = await fetchHealth(ac.signal)
        clearTimeout(timer)
        if (cancelled) return
        setHealth(data)
        setState('online')
      } catch {
        if (cancelled) return
        setState('offline')
      }
    }

    void load()
    const id = window.setInterval(load, 8000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [])

  return { health, state }
}
