import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

/**
 * Phase 3A admin-token store. The mutating catalog endpoints
 * (POST/PUT/DELETE on /agents, /workflows, /mcp) require a Bearer
 * token; we keep it in localStorage so admins don't have to re-paste
 * it after every page reload, and expose a small reactive hook so
 * affordances (+ 새로 만들기, 수정, 삭제) only render when a token is set.
 *
 * Phase 4 will replace this with real per-user identity + RBAC.
 */

const STORAGE_KEY = 'mas-admin-token'

interface AdminTokenContextValue {
  token: string | null
  setToken: (next: string | null) => void
  isAdmin: boolean
}

const AdminTokenContext = createContext<AdminTokenContextValue | null>(null)

export function AdminTokenProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw && raw.length > 0 ? raw : null
    } catch {
      return null
    }
  })

  // Cross-tab sync: if the admin clears the token in another tab the
  // affordances disappear here too.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return
      setTokenState(e.newValue && e.newValue.length > 0 ? e.newValue : null)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const setToken = useCallback((next: string | null) => {
    try {
      if (next && next.trim().length > 0) {
        localStorage.setItem(STORAGE_KEY, next.trim())
        setTokenState(next.trim())
      } else {
        localStorage.removeItem(STORAGE_KEY)
        setTokenState(null)
      }
    } catch {
      // private browsing / disabled storage — fall back to in-memory only
      setTokenState(next && next.trim().length > 0 ? next.trim() : null)
    }
  }, [])

  return (
    <AdminTokenContext.Provider value={{ token, setToken, isAdmin: !!token }}>
      {children}
    </AdminTokenContext.Provider>
  )
}

export function useAdminToken(): AdminTokenContextValue {
  const ctx = useContext(AdminTokenContext)
  if (!ctx) throw new Error('useAdminToken must be used inside AdminTokenProvider')
  return ctx
}
