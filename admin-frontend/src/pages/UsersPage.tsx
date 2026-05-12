import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Plus, Shield, ShieldOff, Trash2, UserCircle2, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import {
  adminCreateUser,
  adminDeleteUser,
  adminUpdateUser,
  listUsers,
  type Me,
  type Role,
} from '@/api/auth'
import { useAuth } from '@/hooks/useAuth'

export function UsersPage() {
  const { me } = useAuth()
  const [users, setUsers] = useState<Me[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [resetTarget, setResetTarget] = useState<Me | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setUsers(await listUsers())
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const onToggleRole = async (u: Me) => {
    const nextRole: Role = u.role === 'admin' ? 'user' : 'admin'
    if (
      !window.confirm(
        `${u.email} 의 권한을 '${nextRole}' 로 변경할까요?` +
          (u.id === me?.id ? '\n⚠ 본인 권한을 user 로 낮추면 콘솔 접근이 끊깁니다.' : ''),
      )
    )
      return
    try {
      await adminUpdateUser(u.id, { role: nextRole })
      await refresh()
    } catch (e) {
      window.alert((e as Error).message)
    }
  }

  const onDelete = async (u: Me) => {
    if (!window.confirm(`${u.email} 사용자를 정말 삭제할까요? 되돌릴 수 없습니다.`)) return
    try {
      await adminDeleteUser(u.id)
      await refresh()
    } catch (e) {
      window.alert((e as Error).message)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-baseline justify-between border-b border-[var(--color-line)] px-6 py-4">
        <div>
          <h1 className="text-[18px] font-bold tracking-tight text-[var(--color-ink)]">사용자</h1>
          <p className="break-keep mt-0.5 text-[12px] text-[var(--color-ink-faint)]">
            계정 생성·삭제 + 권한 변경. 비밀번호는 관리자가 강제 재설정 가능.
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-bold',
            'bg-[var(--color-brand)] text-white shadow-brand-glow hover:bg-[var(--color-brand-hover)]',
          )}
        >
          <Plus className="h-3.5 w-3.5 stroke-[2]" />
          사용자 추가
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {error && (
          <div className="mb-4 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2 text-[12px] text-[var(--color-stop)]">
            {error}
          </div>
        )}
        {loading ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
        ) : users.length === 0 ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">등록된 사용자가 없습니다.</p>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {users.map((u) => (
              <li
                key={u.id}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 border-t border-[var(--color-line)] px-5 py-3 first:border-t-0 hover:bg-[var(--color-mute)]/60"
              >
                <div
                  className={cn(
                    'grid h-9 w-9 place-items-center rounded-md',
                    u.role === 'admin'
                      ? 'bg-[var(--color-brand)] text-white'
                      : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]',
                  )}
                >
                  <UserCircle2 className="h-4 w-4 stroke-[1.5]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="break-keep truncate text-[13px] font-bold text-[var(--color-ink)]">
                      {u.email}
                    </span>
                    <RoleBadge role={u.role} />
                    {u.id === me?.id && (
                      <span className="rounded bg-[var(--color-brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-brand-deep)]">
                        나
                      </span>
                    )}
                  </div>
                  <div className="font-mono mt-0.5 text-[10.5px] text-[var(--color-ink-faint)]">
                    id={u.id} · 가입 {fmtDate(u.created_at)}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <IconButton title="비밀번호 재설정" onClick={() => setResetTarget(u)}>
                    <KeyRound className="h-3.5 w-3.5 stroke-[1.75]" />
                  </IconButton>
                  <IconButton
                    title={u.role === 'admin' ? "권한 'user' 로" : "권한 'admin' 으로"}
                    onClick={() => void onToggleRole(u)}
                  >
                    {u.role === 'admin' ? (
                      <ShieldOff className="h-3.5 w-3.5 stroke-[1.75]" />
                    ) : (
                      <Shield className="h-3.5 w-3.5 stroke-[1.75]" />
                    )}
                  </IconButton>
                  <IconButton
                    title="삭제"
                    danger
                    onClick={() => void onDelete(u)}
                    disabled={u.id === me?.id}
                  >
                    <Trash2 className="h-3.5 w-3.5 stroke-[1.75]" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {createOpen && (
        <CreateUserModal
          onClose={() => setCreateOpen(false)}
          onCreated={async () => {
            setCreateOpen(false)
            await refresh()
          }}
        />
      )}

      {resetTarget && (
        <ResetPasswordModal
          target={resetTarget}
          onClose={() => setResetTarget(null)}
          onReset={async () => {
            setResetTarget(null)
          }}
        />
      )}
    </div>
  )
}

function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={cn(
        'rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider',
        role === 'admin'
          ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
          : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]',
      )}
    >
      {role}
    </span>
  )
}

function IconButton({
  children,
  onClick,
  title,
  danger,
  disabled,
}: {
  children: React.ReactNode
  onClick: () => void
  title: string
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={cn(
        'grid h-7 w-7 place-items-center rounded transition-colors',
        disabled
          ? 'cursor-not-allowed text-[var(--color-ink-ghost)]'
          : danger
            ? 'text-[var(--color-ink-faint)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]'
            : 'text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
      )}
    >
      {children}
    </button>
  )
}

function CreateUserModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: () => Promise<void>
}) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [role, setRole] = useState<Role>('user')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    setBusy(true)
    try {
      await adminCreateUser({ email: email.trim(), password: pw, role })
      await onCreated()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="사용자 추가" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <FormField label="이메일">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
            required
            className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
          />
        </FormField>
        <FormField label="초기 비밀번호 (8자 이상)">
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            required
            minLength={8}
            className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
          />
        </FormField>
        <FormField label="권한">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--color-brand)]"
          >
            <option value="user">user — 일반 사용자</option>
            <option value="admin">admin — 콘솔 접근 + mutation</option>
          </select>
        </FormField>
        {err && (
          <p className="rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-2 py-1.5 text-[11.5px] text-[var(--color-stop)]">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)]"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={busy || !email || pw.length < 8}
            className={cn(
              'rounded-md px-3 py-1.5 text-[12px] font-bold',
              busy || !email || pw.length < 8
                ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
                : 'bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)]',
            )}
          >
            {busy ? '생성 중…' : '추가'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ResetPasswordModal({
  target,
  onClose,
  onReset,
}: {
  target: Me
  onClose: () => void
  onReset: () => Promise<void>
}) {
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    setBusy(true)
    try {
      await adminUpdateUser(target.id, { password: pw })
      await onReset()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`비밀번호 재설정: ${target.email}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="break-keep rounded-md border border-[var(--color-warn)]/30 bg-[var(--color-warn-soft)] px-2.5 py-2 text-[11.5px] text-[var(--color-warn)]">
          이 사용자의 기존 비밀번호를 즉시 새 값으로 교체합니다. 사용자에게 새 비밀번호를 안전하게 전달하세요.
        </p>
        <FormField label="새 비밀번호 (8자 이상)">
          <input
            type="text"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoFocus
            required
            minLength={8}
            className="w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
          />
        </FormField>
        {err && (
          <p className="rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-2 py-1.5 text-[11.5px] text-[var(--color-stop)]">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)]"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={busy || pw.length < 8}
            className={cn(
              'rounded-md px-3 py-1.5 text-[12px] font-bold',
              busy || pw.length < 8
                ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
                : 'bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)]',
            )}
          >
            {busy ? '재설정 중…' : '재설정'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </span>
      {children}
    </label>
  )
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/30 px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 shadow-card-hover"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="break-keep truncate text-[14px] font-bold tracking-tight text-[var(--color-ink)]">
            {title}
          </h2>
          <button
            onClick={onClose}
            className="grid h-6 w-6 place-items-center rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
          >
            <X className="h-3.5 w-3.5 stroke-[1.75]" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function fmtDate(unix: number): string {
  const d = new Date(unix * 1000)
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}
