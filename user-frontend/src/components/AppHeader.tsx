import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  KeyRound,
  Link as LinkIcon,
  LogOut,
  ShieldAlert,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { ADMIN_URL } from '@/lib/config'
import { useAuth } from '@/hooks/useAuth'
import { useSidebarCollapsed } from '@/hooks/useSidebarCollapsed'
import { ChangePasswordModal } from './ChangePasswordModal'

/**
 * 모든 페이지 상단에 걸리는 슬림 헤더 (44px). 우측에 계정 메뉴.
 *   - 본인 이메일 / role 표시
 *   - 비밀번호 변경 모달 열기
 *   - 관리자 콘솔 외부 링크 (role=admin 일 때만)
 *   - 로그아웃
 */
export function AppHeader() {
  const { me } = useAuth()
  const [collapsed, toggleSidebar] = useSidebarCollapsed()
  const [menuOpen, setMenuOpen] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  if (!me) return null
  const initial = me.email.slice(0, 1).toUpperCase()

  return (
    <header className="flex h-14 flex-shrink-0 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-canvas)] px-3">
      <button
        onClick={toggleSidebar}
        title={collapsed ? '사이드바 펼치기' : '사이드바 접기'}
        aria-label={collapsed ? '사이드바 펼치기' : '사이드바 접기'}
        className={cn(
          'grid h-8 w-8 place-items-center rounded-md',
          'text-[var(--color-ink-faint)] transition-colors',
          'hover:bg-[var(--color-mute)] hover:text-[var(--color-ink-soft)]',
        )}
      >
        {collapsed ? (
          <ChevronsRight className="h-4 w-4 stroke-[1.75]" />
        ) : (
          <ChevronsLeft className="h-4 w-4 stroke-[1.75]" />
        )}
      </button>

      <div ref={ref} className="relative">
        <button
          onClick={() => setMenuOpen((v) => !v)}
          title={me.email}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5',
            'border transition-colors duration-150',
            menuOpen
              ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)]'
              : 'border-transparent hover:bg-[var(--color-mute)]',
          )}
        >
          <span
            className={cn(
              'grid h-6 w-6 place-items-center rounded-full text-[10.5px] font-bold',
              'bg-[var(--color-brand)] text-white',
            )}
          >
            {initial}
          </span>
          <span className="break-keep max-w-[160px] truncate text-[11.5px] font-semibold text-[var(--color-ink-soft)]">
            {me.email}
          </span>
        </button>

        {menuOpen && (
          <AccountMenu
            email={me.email}
            role={me.role}
            onChangePassword={() => {
              setMenuOpen(false)
              setPwOpen(true)
            }}
            onClose={() => setMenuOpen(false)}
          />
        )}
      </div>

      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
    </header>
  )
}

function AccountMenu({
  email,
  role,
  onChangePassword,
  onClose,
}: {
  email: string
  role: 'admin' | 'user'
  onChangePassword: () => void
  onClose: () => void
}) {
  const { logout } = useAuth()
  return (
    <div
      role="menu"
      className="absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-2 shadow-card-hover"
    >
      <div className="border-b border-[var(--color-line)] px-2 py-2">
        <div className="text-[12px] font-bold text-[var(--color-ink)]">{email}</div>
        <div className="font-mono mt-0.5 text-[10px] uppercase tracking-wider text-[var(--color-ink-faint)]">
          role: {role}
        </div>
      </div>
      <div className="py-1">
        {role === 'admin' && (
          <a
            href={ADMIN_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-brand-soft)] hover:text-[var(--color-brand-deep)]"
          >
            <ShieldAlert className="h-3 w-3 stroke-[1.75]" />
            관리자 콘솔
            <ExternalLink className="ml-auto h-3 w-3 stroke-[1.75] opacity-60" />
          </a>
        )}
        <Link
          to="/auth-center"
          onClick={onClose}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <LinkIcon className="h-3 w-3 stroke-[1.75]" />
          인증 센터
        </Link>
        <button
          onClick={onChangePassword}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <KeyRound className="h-3 w-3 stroke-[1.75]" />
          비밀번호 변경
        </button>
        <button
          onClick={() => void logout()}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]"
        >
          <LogOut className="h-3 w-3 stroke-[1.75]" />
          로그아웃
        </button>
      </div>
    </div>
  )
}
