import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { createMcpServer, updateMcpServer } from '@/api/mcp'
import { fetchMcpServers } from '@/api/catalog'
import { Modal } from './Modal'
import {
  ErrorBanner,
  Field,
  GhostButton,
  Select,
  Textarea,
  TextInput,
} from './form-controls'
import { cn } from '@/lib/cn'
import type { MCPServerUpsert, MCPTransport } from '@/types'

interface Props {
  editing: string | null
  readOnly?: boolean
  onClose: () => void
  onSaved: () => void
}

const TRANSPORT_OPTIONS: Array<{ value: MCPTransport; label: string }> = [
  { value: 'stdio', label: 'stdio — 로컬 서브프로세스' },
  { value: 'sse', label: 'sse — 원격 SSE 서버' },
  { value: 'streamable_http', label: 'streamable_http — HTTP 스트리밍' },
]

const NAME_PATTERN = /^[a-zA-Z0-9_-]+$/

export function McpForm({ editing, readOnly, onClose, onSaved }: Props) {
  const isEdit = !!editing
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [transport, setTransport] = useState<MCPTransport>('stdio')
  const [command, setCommand] = useState('')
  const [argsStr, setArgsStr] = useState('')
  const [envPairs, setEnvPairs] = useState<Array<[string, string]>>([])
  const [url, setUrl] = useState('')
  const [description, setDescription] = useState('')
  const [toolDescPairs, setToolDescPairs] = useState<Array<[string, string]>>([])

  useEffect(() => {
    let cancel = false
    ;(async () => {
      try {
        const servers = await fetchMcpServers()
        if (cancel) return
        if (isEdit) {
          const s = servers.find((x) => x.name === editing)
          if (!s) {
            setError(`MCP 서버 ${editing} 를 찾지 못했습니다.`)
            return
          }
          setName(s.name)
          setTransport(s.transport)
          setCommand(s.command ?? '')
          setArgsStr((s.args ?? []).join(' '))
          setUrl(s.url ?? '')
          setDescription(s.description ?? '')
          const pairs: Array<[string, string]> = s.tools
            .map((t): [string, string] => [t.name, t.description ?? ''])
            .filter(([, d]) => d.length > 0)
          setToolDescPairs(pairs)
        }
      } catch (e) {
        if (!cancel) setError((e as Error).message)
      } finally {
        if (!cancel) setLoading(false)
      }
    })()
    return () => {
      cancel = true
    }
  }, [editing, isEdit])

  const nameError = useMemo(() => {
    if (isEdit || !name) return null
    if (!NAME_PATTERN.test(name)) return '영문/숫자/_/- 만 사용 가능합니다.'
    return null
  }, [name, isEdit])

  const transportError = useMemo(() => {
    if (transport === 'stdio' && !command.trim()) return 'stdio 트랜스포트는 command 가 필요합니다.'
    if (transport !== 'stdio' && !url.trim()) return `${transport} 트랜스포트는 URL 이 필요합니다.`
    return null
  }, [transport, command, url])

  const canSubmit = !readOnly && !busy && !loading && name.length > 0 && !nameError && !transportError

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    const payload: MCPServerUpsert = {
      name,
      transport,
      command: transport === 'stdio' ? command.trim() || null : null,
      args: transport === 'stdio' ? splitArgs(argsStr) : [],
      env: transport === 'stdio' ? pairsToMap(envPairs) : {},
      url: transport === 'stdio' ? null : url.trim() || null,
      description: description.trim() || null,
      tool_descriptions: pairsToMap(toolDescPairs),
    }
    try {
      if (isEdit) await updateMcpServer(name, payload)
      else await createMcpServer(payload)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={
        readOnly
          ? `MCP 서버 보기 — ${editing}`
          : isEdit
            ? `MCP 서버 편집 — ${editing}`
            : '새 MCP 서버'
      }
      subtitle={
        readOnly
          ? 'YAML 정의된 서버는 편집할 수 없습니다.'
          : '저장은 즉시 반영되지만, 서브프로세스 재기동이 필요합니다 (uvicorn 재시작).'
      }
      width="lg"
      onClose={onClose}
      footer={
        <>
          <GhostButton onClick={onClose}>{readOnly ? '닫기' : '취소'}</GhostButton>
          {!readOnly && (
            <button
              form="mcp-form"
              type="submit"
              disabled={!canSubmit}
              className={cn(
                'rounded-md px-3 py-1.5 text-[12px] font-bold transition-colors',
                !canSubmit
                  ? 'cursor-not-allowed bg-[var(--color-mute)] text-[var(--color-ink-ghost)]'
                  : 'bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)]',
              )}
            >
              {busy ? '저장 중…' : isEdit ? '변경 저장' : 'MCP 서버 만들기'}
            </button>
          )}
        </>
      }
    >
      {loading ? (
        <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      ) : (
        <form id="mcp-form" onSubmit={submit} className="space-y-4">
          <ErrorBanner message={error} />

          <div className="grid grid-cols-2 gap-3">
            <Field label="이름" required error={nameError}>
              <TextInput
                value={name}
                onChange={setName}
                placeholder="my_mcp_server"
                disabled={isEdit || readOnly}
              />
            </Field>
            <Field label="트랜스포트" required>
              <Select<MCPTransport>
                value={transport}
                onChange={setTransport}
                options={TRANSPORT_OPTIONS}
                disabled={readOnly}
              />
            </Field>
          </div>

          <Field label="설명">
            <TextInput value={description} onChange={setDescription} disabled={readOnly} />
          </Field>

          {transport === 'stdio' ? (
            <>
              <Field label="실행 커맨드" required hint="실행 파일 이름 또는 절대 경로." error={transportError ?? undefined}>
                <TextInput
                  value={command}
                  onChange={setCommand}
                  placeholder="uv"
                  disabled={readOnly}
                />
              </Field>
              <Field label="인자" hint="공백으로 구분 (예: run mcp_servers/myserver/server.py).">
                <TextInput value={argsStr} onChange={setArgsStr} disabled={readOnly} />
              </Field>
              <Field label="환경 변수" hint="key=value 쌍. 비밀키는 .env 에서 주입하는 것을 권장.">
                <PairEditor
                  pairs={envPairs}
                  onChange={setEnvPairs}
                  keyPlaceholder="GOOGLE_API_KEY"
                  valuePlaceholder="..."
                  disabled={readOnly}
                />
              </Field>
            </>
          ) : (
            <Field label="URL" required error={transportError ?? undefined}>
              <TextInput
                value={url}
                onChange={setUrl}
                placeholder="https://example.com/mcp"
                disabled={readOnly}
              />
            </Field>
          )}

          <Field
            label="도구 설명 오버라이드"
            hint="서버가 보고하는 도구 description 을 덮어쓸 때만 사용. 비워두면 서버 원본 사용."
          >
            <PairEditor
              pairs={toolDescPairs}
              onChange={setToolDescPairs}
              keyPlaceholder="tool_name"
              valuePlaceholder="이 도구는 ..."
              disabled={readOnly}
              valueMultiline
            />
          </Field>
        </form>
      )}
    </Modal>
  )
}

function PairEditor({
  pairs,
  onChange,
  keyPlaceholder,
  valuePlaceholder,
  disabled,
  valueMultiline,
}: {
  pairs: Array<[string, string]>
  onChange: (next: Array<[string, string]>) => void
  keyPlaceholder?: string
  valuePlaceholder?: string
  disabled?: boolean
  valueMultiline?: boolean
}) {
  const add = () => onChange([...pairs, ['', '']])
  const remove = (idx: number) => onChange(pairs.filter((_, i) => i !== idx))
  const update = (idx: number, slot: 0 | 1, v: string) =>
    onChange(pairs.map((p, i) => (i === idx ? (slot === 0 ? [v, p[1]] : [p[0], v]) : p)))

  return (
    <div className="space-y-1.5">
      {pairs.length === 0 ? (
        <p className="text-[11px] text-[var(--color-ink-faint)]">없음</p>
      ) : (
        pairs.map(([k, v], idx) => (
          <div key={idx} className="grid grid-cols-[180px_1fr_auto] items-start gap-2">
            <TextInput
              value={k}
              onChange={(val) => update(idx, 0, val)}
              placeholder={keyPlaceholder}
              disabled={disabled}
            />
            {valueMultiline ? (
              <Textarea
                value={v}
                onChange={(val) => update(idx, 1, val)}
                placeholder={valuePlaceholder}
                rows={2}
              />
            ) : (
              <TextInput
                value={v}
                onChange={(val) => update(idx, 1, val)}
                placeholder={valuePlaceholder}
                disabled={disabled}
              />
            )}
            {!disabled && (
              <button
                type="button"
                onClick={() => remove(idx)}
                aria-label="삭제"
                className="grid h-7 w-7 place-items-center rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]"
              >
                <Trash2 className="h-3 w-3 stroke-[1.75]" />
              </button>
            )}
          </div>
        ))
      )}
      {!disabled && (
        <button
          type="button"
          onClick={add}
          className="inline-flex items-center gap-1 rounded-md border border-dashed border-[var(--color-line)] px-2 py-1 text-[11px] font-semibold text-[var(--color-ink-soft)] hover:border-[var(--color-brand)] hover:text-[var(--color-brand-deep)]"
        >
          <Plus className="h-3 w-3 stroke-[2]" />
          행 추가
        </button>
      )}
    </div>
  )
}

function pairsToMap(pairs: Array<[string, string]>): Record<string, string> {
  const m: Record<string, string> = {}
  for (const [k, v] of pairs) {
    const key = k.trim()
    if (key) m[key] = v
  }
  return m
}

function splitArgs(s: string): string[] {
  // 단순 split — 쉘 quoting 필요한 경우 사용자가 따옴표 안 쓰는 ASCII args 를 입력한다고 가정.
  return s
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length > 0)
}
