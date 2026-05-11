import { useEffect, useState } from 'react'
import { Globe, TerminalSquare } from 'lucide-react'
import { CatalogMutationError, createMCP, updateMCP } from '@/api/admin'
import { fetchMCP } from '@/api/mcp'
import { Modal } from '@/components/Modal'
import {
  Field,
  FormError,
  StringList,
  StringMap,
  inputClass,
} from '@/components/forms/form-primitives'
import { useAdminToken } from '@/state/admin-token'
import { cn } from '@/lib/cn'
import type { MCPServerUpsert, MCPTransport } from '@/types'

interface MCPFormProps {
  open: boolean
  mode: 'create' | 'edit'
  editName?: string | null
  onClose: () => void
  onSaved: () => void
}

const TRANSPORTS: { value: MCPTransport; label: string; hint: string; icon: typeof Globe }[] = [
  { value: 'stdio', label: 'stdio', hint: '서브프로세스 (npx 등)', icon: TerminalSquare },
  { value: 'sse', label: 'sse', hint: 'Server-Sent Events 원격', icon: Globe },
  {
    value: 'streamable_http',
    label: 'streamable_http',
    hint: 'HTTP 스트리밍 원격',
    icon: Globe,
  },
]

export function MCPForm({ open, mode, editName, onClose, onSaved }: MCPFormProps) {
  const { token } = useAdminToken()
  const [draft, setDraft] = useState<MCPServerUpsert>(() => emptyDraft())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (mode === 'edit' && editName) {
      const ac = new AbortController()
      fetchMCP(ac.signal)
        .then((cat) => {
          const found = cat.servers.find((s) => s.name === editName)
          if (!found) {
            setError(`서버 ${editName} 를 찾을 수 없습니다.`)
            return
          }
          setDraft({
            name: found.name,
            transport: found.transport,
            command: found.command,
            args: found.args ?? [],
            env: {}, // GET /mcp doesn't expose env (secrets); admin re-enters if changing
            url: found.url,
            description: found.description,
            tool_descriptions: {},
          })
        })
        .catch((e: Error) => setError(`불러오기 실패: ${e.message}`))
      return () => ac.abort()
    }
    setDraft(emptyDraft())
  }, [open, mode, editName])

  const submit = async () => {
    if (!token) {
      setError('관리자 토큰이 설정되어 있지 않습니다.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const payload: MCPServerUpsert = {
        ...draft,
        name: draft.name.trim(),
        description: draft.description?.trim() || null,
        command: draft.transport === 'stdio' ? draft.command?.trim() || null : null,
        args: draft.transport === 'stdio' ? draft.args.filter(Boolean) : [],
        url: draft.transport !== 'stdio' ? draft.url?.trim() || null : null,
      }
      if (mode === 'create') await createMCP(token, payload)
      else await updateMCP(token, editName!, payload)
      onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof CatalogMutationError ? e.detail : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'create' ? '새 MCP 서버' : `MCP 서버 수정 — ${editName ?? ''}`}
      subtitle={
        <>
          저장 후 <strong>프로세스 재시작</strong> 해야 새 서버에 연결됩니다 (서브프로세스 lifecycle 제약).
        </>
      }
      width="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:text-[var(--color-ink)] disabled:opacity-60"
          >
            취소
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={
              busy ||
              !draft.name.trim() ||
              (draft.transport === 'stdio' ? !draft.command?.trim() : !draft.url?.trim())
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 py-1.5 text-[12px] font-bold text-white shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)] disabled:cursor-not-allowed disabled:bg-[var(--color-ink-ghost)] disabled:shadow-none"
          >
            {busy ? '저장 중…' : mode === 'create' ? '생성' : '저장'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <FormError error={error} />

        <Field label="이름" required hint="영숫자·하이픈·언더스코어">
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            disabled={mode === 'edit'}
            placeholder="예: filesystem"
            className={cn(inputClass, 'font-mono', mode === 'edit' && 'opacity-60')}
          />
        </Field>

        <Field label="전송 방식" required>
          <div className="grid grid-cols-3 gap-1.5">
            {TRANSPORTS.map((t) => {
              const on = draft.transport === t.value
              const Icon = t.icon
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setDraft({ ...draft, transport: t.value })}
                  className={cn(
                    'flex flex-col items-start gap-1 rounded-md border px-2.5 py-2 text-left transition-colors',
                    on
                      ? 'border-[var(--color-brand)]/45 bg-[var(--color-brand-soft)]/60'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-line-strong)]',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 font-mono text-[12px] font-bold',
                      on ? 'text-[var(--color-brand-deep)]' : 'text-[var(--color-ink)]',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
                    {t.label}
                  </span>
                  <span className="break-keep text-[10.5px] text-[var(--color-ink-faint)]">
                    {t.hint}
                  </span>
                </button>
              )
            })}
          </div>
        </Field>

        {draft.transport === 'stdio' ? (
          <>
            <Field label="명령어" required hint="예: npx, python, node">
              <input
                type="text"
                value={draft.command ?? ''}
                onChange={(e) => setDraft({ ...draft, command: e.target.value })}
                placeholder="npx"
                className={cn(inputClass, 'font-mono')}
              />
            </Field>
            <Field label="인자 (args)" hint="순서대로 한 항목씩">
              <StringList
                value={draft.args}
                onChange={(args) => setDraft({ ...draft, args })}
                placeholder="-y"
              />
            </Field>
            <Field label="환경변수 (env)" hint="API 키 등">
              <StringMap
                value={draft.env}
                onChange={(env) => setDraft({ ...draft, env })}
                keyPlaceholder="KEY"
                valuePlaceholder="value"
              />
            </Field>
          </>
        ) : (
          <Field label="엔드포인트 URL" required>
            <input
              type="text"
              value={draft.url ?? ''}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
              placeholder="https://example.com/mcp"
              className={cn(inputClass, 'font-mono')}
            />
          </Field>
        )}

        <Field label="설명" hint="도구 섹션에 표시되는 한 줄">
          <input
            type="text"
            value={draft.description ?? ''}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder="이 MCP 서버가 제공하는 기능 한 문장"
            className={inputClass}
          />
        </Field>
      </div>
    </Modal>
  )
}

function emptyDraft(): MCPServerUpsert {
  return {
    name: '',
    transport: 'stdio',
    command: '',
    args: [],
    env: {},
    url: null,
    description: '',
    tool_descriptions: {},
  }
}
