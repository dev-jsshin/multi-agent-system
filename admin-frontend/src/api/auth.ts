import { API_BASE } from '@/lib/config'

export type Role = 'admin' | 'user'

export interface Me {
  id: number
  email: string
  role: Role
  created_at: number
}

const opts: RequestInit = { credentials: 'same-origin' }

export async function login(email: string, password: string): Promise<Me> {
  const r = await fetch(`${API_BASE}/auth/login`, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!r.ok) {
    const detail = await r.json().catch(() => ({ detail: 'login failed' }))
    throw new Error(detail.detail || `login failed (${r.status})`)
  }
  return (await r.json()) as Me
}

export async function logout(): Promise<void> {
  await fetch(`${API_BASE}/auth/logout`, { ...opts, method: 'POST' })
}

export async function fetchMe(): Promise<Me | null> {
  const r = await fetch(`${API_BASE}/auth/me`, opts)
  if (r.status === 401) return null
  if (!r.ok) throw new Error(`/auth/me ${r.status}`)
  return (await r.json()) as Me
}

export async function changeMyPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const r = await fetch(`${API_BASE}/auth/password`, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  })
  if (!r.ok) {
    const detail = await r.json().catch(() => ({ detail: 'change failed' }))
    throw new Error(detail.detail || `change failed (${r.status})`)
  }
}

// ─────────── admin 전용 ───────────

export async function listUsers(): Promise<Me[]> {
  const r = await fetch(`${API_BASE}/auth/users`, opts)
  if (!r.ok) throw new Error(`list users failed ${r.status}`)
  const data = (await r.json()) as { users: Me[] }
  return data.users
}

export async function adminCreateUser(input: {
  email: string
  password: string
  role: Role
}): Promise<Me> {
  const r = await fetch(`${API_BASE}/auth/users`, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!r.ok) {
    const detail = await r.json().catch(() => ({ detail: 'create failed' }))
    throw new Error(detail.detail || `create failed (${r.status})`)
  }
  return (await r.json()) as Me
}

export async function adminUpdateUser(
  id: number,
  patch: { password?: string; role?: Role },
): Promise<Me> {
  const r = await fetch(`${API_BASE}/auth/users/${id}`, {
    ...opts,
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  if (!r.ok) {
    const detail = await r.json().catch(() => ({ detail: 'update failed' }))
    throw new Error(detail.detail || `update failed (${r.status})`)
  }
  return (await r.json()) as Me
}

export async function adminDeleteUser(id: number): Promise<void> {
  const r = await fetch(`${API_BASE}/auth/users/${id}`, { ...opts, method: 'DELETE' })
  if (!r.ok && r.status !== 204) {
    const detail = await r.json().catch(() => ({ detail: 'delete failed' }))
    throw new Error(detail.detail || `delete failed (${r.status})`)
  }
}
