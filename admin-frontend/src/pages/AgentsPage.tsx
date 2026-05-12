import { useCallback, useEffect, useState } from 'react'
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react'
import { runnableIcon } from '@/lib/runnable-icons'
import { fetchHealth } from '@/api/catalog'
import { deleteAgent } from '@/api/agents'
import { AgentForm } from '@/components/AgentForm'
import { PageHeader } from '@/components/AdminPrimitives'
import { ErrorBanner } from '@/components/form-controls'
import { cn } from '@/lib/cn'
import type { AgentInfo } from '@/types'

export function AgentsPage() {
  const [agents, setAgents] = useState<AgentInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [readOnlyView, setReadOnlyView] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const h = await fetchHealth()
      setAgents(h.agents)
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

  const onDelete = async (a: AgentInfo) => {
    if (a.source !== 'db') return
    if (!window.confirm(`에이전트 '${a.name}' 를 삭제할까요? 되돌릴 수 없습니다.`)) return
    try {
      await deleteAgent(a.name)
      await refresh()
    } catch (e) {
      window.alert((e as Error).message)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="에이전트"
        hint="플랫폼에 등록된 에이전트. YAML 빌트인은 읽기 전용이고, DB 에이전트만 편집/삭제할 수 있습니다."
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
            새 에이전트
          </button>
        </div>

        {loading ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
        ) : agents.length === 0 ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">등록된 에이전트가 없습니다.</p>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {agents.map((a) => {
              const Icon = runnableIcon(a.name, a.kind)
              const isDb = a.source === 'db'
              const lines = [
                a.delegates_to.length ? `위임 → ${a.delegates_to.join(', ')}` : null,
                a.mcp_servers && a.mcp_servers.length
                  ? `MCP → ${a.mcp_servers.join(', ')}`
                  : null,
              ].filter(Boolean)
              return (
                <li
                  key={a.name}
                  className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 border-t border-[var(--color-line)] px-5 py-3.5 first:border-t-0 hover:bg-[var(--color-mute)]/60"
                >
                  <div className="grid h-9 w-9 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]">
                    <Icon className="h-4 w-4 stroke-[1.75]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="break-keep truncate text-[13px] font-bold tracking-tight text-[var(--color-ink)]">
                        {a.name}
                      </span>
                      <KindBadge kind={a.kind} />
                      <SourceBadge source={a.source} />
                    </div>
                    {a.description && (
                      <p
                        className="break-keep mt-1 line-clamp-2 text-[12px] leading-snug text-[var(--color-ink-soft)]"
                        title={a.description}
                      >
                        {a.description}
                      </p>
                    )}
                    {lines.length > 0 && (
                      <p className="font-mono break-keep mt-1 text-[10.5px] text-[var(--color-ink-faint)]">
                        {lines.join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    {isDb ? (
                      <>
                        <IconBtn onClick={() => setEditing(a.name)} title="편집" tone="default">
                          <Pencil className="h-3 w-3 stroke-[1.75]" />
                        </IconBtn>
                        <IconBtn onClick={() => onDelete(a)} title="삭제" tone="stop">
                          <Trash2 className="h-3 w-3 stroke-[1.75]" />
                        </IconBtn>
                      </>
                    ) : (
                      <IconBtn onClick={() => setReadOnlyView(a.name)} title="보기" tone="default">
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
        <AgentForm
          editing={null}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            void refresh()
          }}
        />
      )}
      {editing && (
        <AgentForm
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            void refresh()
          }}
        />
      )}
      {readOnlyView && (
        <AgentForm
          editing={readOnlyView}
          readOnly
          onClose={() => setReadOnlyView(null)}
          onSaved={() => setReadOnlyView(null)}
        />
      )}
    </div>
  )
}

function KindBadge({ kind }: { kind: AgentInfo['kind'] }) {
  const tone =
    kind === 'supervisor'
      ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-deep)]'
      : kind === 'orchestrator'
        ? 'bg-[var(--color-warn-soft)] text-[var(--color-warn)]'
        : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]'
  return (
    <span
      className={cn(
        'rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider',
        tone,
      )}
    >
      {kind}
    </span>
  )
}

function SourceBadge({ source }: { source: AgentInfo['source'] }) {
  if (!source) return null
  const isDb = source === 'db'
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
