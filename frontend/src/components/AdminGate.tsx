import { useState } from 'react'
import { Eye, EyeOff, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Modal } from '@/components/Modal'
import { useAdminToken } from '@/state/admin-token'
import { cn } from '@/lib/cn'

/**
 * Bottom-of-rail affordance: a small shield icon that turns sky-blue
 * when an admin token is set. Click → modal that takes / clears the
 * token. Phase 4 will replace this with real auth.
 */
export function AdminGate() {
  const { isAdmin, setToken, token } = useAdminToken()
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title={isAdmin ? '관리자 모드 켜짐' : '관리자 모드 꺼짐 — 클릭해 토큰 입력'}
        className={cn(
          'group relative grid h-9 w-9 place-items-center rounded-md transition-colors',
          isAdmin
            ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
            : 'text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink-soft)]',
        )}
        aria-label="관리자 토큰 설정"
      >
        {isAdmin ? (
          <ShieldCheck className="h-[15px] w-[15px] stroke-[1.75]" />
        ) : (
          <ShieldAlert className="h-[15px] w-[15px] stroke-[1.75]" />
        )}
        {isAdmin && (
          <span className="absolute right-1 top-1 inline-block h-1.5 w-1.5 rounded-full bg-[var(--color-brand)]" />
        )}
      </button>

      <AdminGateModal
        open={open}
        onClose={() => setOpen(false)}
        currentToken={token}
        onSave={(t) => {
          setToken(t)
          setOpen(false)
        }}
      />
    </>
  )
}

function AdminGateModal({
  open,
  onClose,
  currentToken,
  onSave,
}: {
  open: boolean
  onClose: () => void
  currentToken: string | null
  onSave: (t: string | null) => void
}) {
  const [value, setValue] = useState(currentToken ?? '')
  const [reveal, setReveal] = useState(false)

  // Reset draft to whatever's stored each time the modal opens
  const onModalOpen = () => {
    setValue(currentToken ?? '')
    setReveal(false)
  }
  // Re-init when opening (cheap workaround instead of useEffect chain)
  if (open && value !== (currentToken ?? '') && value === '') onModalOpen()

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="관리자 토큰"
      subtitle={
        <>
          서버의{' '}
          <code className="font-mono rounded bg-[var(--color-mute)] px-1 py-px text-[11px]">
            ADMIN_TOKEN
          </code>{' '}
          환경변수와 동일한 값을 입력하세요. 토큰은 이 브라우저의 localStorage 에만 저장됩니다.
        </>
      }
      footer={
        <>
          {currentToken && (
            <button
              onClick={() => {
                onSave(null)
              }}
              className="mr-auto inline-flex items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:border-[var(--color-stop)]/40 hover:text-[var(--color-stop)]"
            >
              로그아웃
            </button>
          )}
          <button
            onClick={onClose}
            className="rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:text-[var(--color-ink)]"
          >
            취소
          </button>
          <button
            onClick={() => onSave(value)}
            disabled={!value.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 py-1.5 text-[12px] font-bold text-white shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)] disabled:cursor-not-allowed disabled:bg-[var(--color-ink-ghost)] disabled:shadow-none"
          >
            <KeyRound className="h-3 w-3 stroke-[2.25]" />
            저장
          </button>
        </>
      }
    >
      <label className="block text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
        토큰
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          autoFocus
          type={reveal ? 'text' : 'password'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="ADMIN_TOKEN…"
          className="font-mono flex-1 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-[12.5px] text-[var(--color-ink)] focus:border-[var(--color-brand)]/45 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-soft)]"
        />
        <button
          type="button"
          onClick={() => setReveal((v) => !v)}
          title={reveal ? '숨기기' : '표시'}
          className="grid h-9 w-9 place-items-center rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-faint)] transition-colors hover:text-[var(--color-ink)]"
        >
          {reveal ? (
            <EyeOff className="h-3.5 w-3.5 stroke-[1.75]" />
          ) : (
            <Eye className="h-3.5 w-3.5 stroke-[1.75]" />
          )}
        </button>
      </div>
      <p className="break-keep mt-3 text-[11.5px] leading-relaxed text-[var(--color-ink-faint)]">
        토큰을 저장하면 에이전트·MCP 섹션에서 <strong>+ 새로 만들기 / 수정 / 삭제</strong> 액션이 활성화됩니다. Phase 4 정식 인증 전까지의 임시 게이트입니다.
      </p>
    </Modal>
  )
}
