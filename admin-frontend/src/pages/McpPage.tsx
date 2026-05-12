import { useCallback, useEffect, useState } from 'react'
import { CircleAlert, Eye, Pencil, Plug, Plus, Trash2 } from 'lucide-react'
import { deleteMcpServer } from '@/api/mcp'
import { fetchMcpServers } from '@/api/catalog'
import { McpForm } from '@/components/McpForm'
import { PageHeader } from '@/components/AdminPrimitives'
import { ErrorBanner } from '@/components/form-controls'
import { cn } from '@/lib/cn'
import type { MCPServer } from '@/types'

export function McpPage() {
  const [servers, setServers] = useState<MCPServer[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [readOnlyView, setReadOnlyView] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setServers(await fetchMcpServers())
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

  const onDelete = async (s: MCPServer) => {
    if (s.source !== 'db') return
    if (!window.confirm(`MCP 서버 '${s.name}' 를 삭제할까요? (재시작 후 반영)`)) return
    try {
      await deleteMcpServer(s.name)
      await refresh()
    } catch (e) {
      window.alert((e as Error).message)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="MCP 도구"
        hint="외부 시스템 연동 도구 카탈로그. 저장 시 카탈로그는 즉시 업데이트되지만, 서브프로세스는 uvicorn 재시작이 필요합니다."
      />
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        <div className="flex items-center justify-between">
          <ErrorBanner message={error} />
          <button
            onClick={() => setCreating(true)}
            className={cn(
              'ml-auto inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-2.5 py-1.5',
              'text-[12px] font-bold text-white shadow-brand-glow transition-colors',
              'hover:bg-[var(--color-brand-hover)]',
            )}
          >
            <Plus className="h-3 w-3 stroke-[2.25]" />
            새 MCP 서버
          </button>
        </div>

        {loading ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
        ) : servers.length === 0 ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">등록된 MCP 서버가 없습니다.</p>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {servers.map((s) => {
              const isDb = s.source === 'db'
              return (
                <li
                  key={s.name}
                  className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 border-t border-[var(--color-line)] px-5 py-3.5 first:border-t-0 hover:bg-[var(--color-mute)]/60"
                >
                  <div className="grid h-9 w-9 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]">
                    <Plug className="h-4 w-4 stroke-[1.75]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="break-keep truncate text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
                        {s.name}
                      </span>
                      <StatusBadge available={s.available} />
                      <SourceBadge isDb={isDb} />
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--color-ink-faint)]">
                        {s.transport}
                      </span>
                    </div>
                    {s.description && (
                      <p
                        className="break-keep mt-1 line-clamp-2 text-[12px] leading-snug text-[var(--color-ink-soft)]"
                        title={s.description}
                      >
                        {s.description}
                      </p>
                    )}
                    <p className="font-mono break-keep mt-1 text-[10.5px] text-[var(--color-ink-faint)]">
                      {s.tools.length}개 도구 · 사용 에이전트{' '}
                      {s.consumers.length ? s.consumers.join(', ') : '없음'}
                    </p>
                    {s.error && (
                      <p className="font-mono mt-1 inline-flex items-center gap-1 text-[10.5px] text-[var(--color-stop)]">
                        <CircleAlert className="h-3 w-3 stroke-[1.75]" />
                        {s.error}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    {isDb ? (
                      <>
                        <IconBtn onClick={() => setEditing(s.name)} title="편집" tone="default">
                          <Pencil className="h-3 w-3 stroke-[1.75]" />
                        </IconBtn>
                        <IconBtn onClick={() => onDelete(s)} title="삭제" tone="stop">
                          <Trash2 className="h-3 w-3 stroke-[1.75]" />
                        </IconBtn>
                      </>
                    ) : (
                      <IconBtn onClick={() => setReadOnlyView(s.name)} title="보기" tone="default">
                        <Eye className="h-3 w-3 stroke-[1.75]" />
                      </IconBtn>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {creating && (
        <McpForm
          editing={null}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            void refresh()
          }}
        />
      )}
      {editing && (
        <McpForm
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            void refresh()
          }}
        />
      )}
      {readOnlyView && (
        <McpForm
          editing={readOnlyView}
          readOnly
          onClose={() => setReadOnlyView(null)}
          onSaved={() => setReadOnlyView(null)}
        />
      )}
    </div>
  )
}

function StatusBadge({ available }: { available: boolean }) {
  return (
    <span
      className={cn(
        'rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider',
        available
          ? 'bg-[var(--color-go)]/15 text-[var(--color-go)]'
          : 'bg-[var(--color-stop)]/15 text-[var(--color-stop)]',
      )}
    >
      {available ? '연결됨' : '오류'}
    </span>
  )
}

function SourceBadge({ isDb }: { isDb: boolean }) {
  return (
    <span
      title={isDb ? 'DB 정의' : 'YAML 빌트인 (읽기 전용)'}
      className={cn(
        'font-mono rounded px-1.5 py-0.5 text-[9.5px]',
        isDb
          ? 'bg-[var(--color-go)]/10 text-[var(--color-go)]'
          : 'bg-[var(--color-mute-2)] text-[var(--color-ink-faint)]',
      )}
    >
      {isDb ? 'db' : 'yaml'}
    </span>
  )
}

function IconBtn({
  children,
  onClick,
  title,
  tone,
}: {
  children: React.ReactNode
  onClick: () => void
  title: string
  tone: 'default' | 'stop'
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        'grid h-7 w-7 place-items-center rounded-md transition-colors',
        tone === 'stop'
          ? 'text-[var(--color-ink-faint)] hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]'
          : 'text-[var(--color-ink-faint)] hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]',
      )}
    >
      {children}
    </button>
  )
}
