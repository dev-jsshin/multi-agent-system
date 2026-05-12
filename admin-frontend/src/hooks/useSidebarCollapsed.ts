import { useCallback, useEffect, useState } from 'react'

const KEY = 'sidebar-collapsed'
const EVT = 'sidebar-collapsed-change'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState<boolean>(read)

  useEffect(() => {
    const sync = () => setCollapsed(read())
    window.addEventListener(EVT, sync)
    return () => window.removeEventListener(EVT, sync)
  }, [])

  const toggle = useCallback(() => {
    setCollapsed((v) => {
      const next = !v
      try {
        localStorage.setItem(KEY, next ? '1' : '0')
      } catch {
        /* incognito 등 */
      }
      window.dispatchEvent(new Event(EVT))
      return next
    })
  }, [])

  return [collapsed, toggle]
}
