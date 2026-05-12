export type Role = 'admin' | 'user'

export interface Me {
  id: number
  email: string
  role: Role
  created_at: number
}

export async function login(email: string, password: string): Promise<Me> {
  const r = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    credentials: 'same-origin',
  })
  if (!r.ok) {
    const detail = await r.json().catch(() => ({ detail: 'login failed' }))
    throw new Error(detail.detail || `login failed (${r.status})`)
  }
  return (await r.json()) as Me
}

export async function logout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
}

export async function fetchMe(): Promise<Me | null> {
  const r = await fetch('/api/auth/me', { credentials: 'same-origin' })
  if (r.status === 401) return null
  if (!r.ok) throw new Error(`/auth/me ${r.status}`)
  return (await r.json()) as Me
}

export async function changeMyPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const r = await fetch('/api/auth/password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
    credentials: 'same-origin',
  })
  if (!r.ok) {
    const detail = await r.json().catch(() => ({ detail: 'change failed' }))
    throw new Error(detail.detail || `password change failed (${r.status})`)
  }
}
