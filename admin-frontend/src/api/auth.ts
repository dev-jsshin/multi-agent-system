export type Role = 'admin' | 'user'

export interface Me {
  id: number
  email: string
  role: Role
  created_at: number
}

/** 로그인. 성공 시 백엔드가 auth_token 쿠키 세팅. */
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

/** 현재 세션 확인. 미로그인 시 null 반환 (throw 안 함). */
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

// ─────────── admin 전용 ───────────

export async function listUsers(): Promise<Me[]> {
  const r = await fetch('/api/auth/users', { credentials: 'same-origin' })
  if (!r.ok) throw new Error(`list users failed ${r.status}`)
  const data = (await r.json()) as { users: Me[] }
  return data.users
}

export async function adminCreateUser(input: {
  email: string
  password: string
  role: Role
}): Promise<Me> {
  const r = await fetch('/api/auth/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    credentials: 'same-origin',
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
  const r = await fetch(`/api/auth/users/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
    credentials: 'same-origin',
  })
  if (!r.ok) {
    const detail = await r.json().catch(() => ({ detail: 'update failed' }))
    throw new Error(detail.detail || `update failed (${r.status})`)
  }
  return (await r.json()) as Me
}

export async function adminDeleteUser(id: number): Promise<void> {
  const r = await fetch(`/api/auth/users/${id}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  })
  if (!r.ok && r.status !== 204) {
    const detail = await r.json().catch(() => ({ detail: 'delete failed' }))
    throw new Error(detail.detail || `delete failed (${r.status})`)
  }
}
