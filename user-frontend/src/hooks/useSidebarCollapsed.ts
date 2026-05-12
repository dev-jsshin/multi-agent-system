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

/**
 * 사이드바 접힘 상태. localStorage 로 영속 + 같은 탭의 모든 hook 인스턴스
 * (사이드바 / AppHeader 등) 가 custom event 로 sync. 다른 탭 sync 까지는
 * 필요시 'storage' 리스너 추가 가능.
 */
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
        /* incognito 등 — 메모리 only */
      }
      window.dispatchEvent(new Event(EVT))
      return next
    })
  }, [])

  return [collapsed, toggle]
}
