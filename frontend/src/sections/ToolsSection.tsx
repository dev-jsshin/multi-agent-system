import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bot,
  CircleSlash2,
  Globe,
  Layers,
  Pencil,
  Plug,
  Plus,
  TerminalSquare,
  Trash2,
  Wrench,
} from 'lucide-react'
import { CatalogMutationError, deleteMCP } from '@/api/admin'
import { fetchMCP } from '@/api/mcp'
import { MCPForm } from '@/components/forms/MCPForm'
import {
  EmptyHero,
  PageHeader,
  PageShell,
  SearchInput,
  StatStrip,
  StatusDot,
  Toolbar,
  TYPE,
} from '@/components/section-controls'
import { cn } from '@/lib/cn'
import { useAdminToken } from '@/state/admin-token'
import type { CatalogSource, MCPServer, MCPTool } from '@/types'

type Focus = 'all' | string
type FormState =
  | { open: false }
  | { open: true; mode: 'create' }
  | { open: true; mode: 'edit'; name: string }

export function ToolsSection() {
  const { isAdmin, token } = useAdminToken()
  const [servers, setServers] = useState<MCPServer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState<Focus>('all')
  const [form, setForm] = useState<FormState>({ open: false })

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const c = await fetchMCP(signal)
      setServers(c.servers)
      setError(null)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    const ac = new AbortController()
    void refresh(ac.signal)
    return () => ac.abort()
  }, [refresh])

  const allTools = useMemo(() => {
    if (!servers) return [] as { tool: MCPTool; server: MCPServer }[]
    return servers.flatMap((s) => s.tools.map((t) => ({ tool: t, server: s })))
  }, [servers])

  const focused = useMemo(() => {
    if (!servers || focus === 'all') return null
    return servers.find((s) => s.name === focus) ?? null
  }, [focus, servers])

  const visibleTools = useMemo(() => {
    const base = focused
      ? focused.tools.map((t) => ({ tool: t, server: focused }))
      : allTools
    if (!query) return base
    const q = query.toLowerCase()
    return base.filter(
      (t) =>
        t.tool.name.toLowerCase().includes(q) ||
        (t.tool.description ?? '').toLowerCase().includes(q),
    )
  }, [allTools, focused, query])

  const counts = useMemo(() => {
    if (!servers) return { servers: 0, online: 0, tools: 0, consumers: 0 }
    const online = servers.filter((s) => s.available).length
    const consumers = new Set<string>()
    for (const s of servers) for (const c of s.consumers) consumers.add(c)
    return { servers: servers.length, online, tools: allTools.length, consumers: consumers.size }
  }, [allTools.length, servers])

  return (
    <PageShell>
      <PageHeader
        title="도구"
        subtitle="MCP 서버가 노출하는 모든 도구. 어떤 서버가 살아있고, 어느 에이전트가 어떤 도구를 쓰는지 한눈에."
        right={
          isAdmin ? (
            <button
              onClick={() => setForm({ open: true, mode: 'create' })}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 py-1.5 text-[12px] font-bold text-white shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.25]" />
              새 MCP 서버
            </button>
          ) : undefined
        }
      />

      <StatStrip
        items={[
          {
            label: 'MCP 서버',
            value: counts.servers,
            hint: counts.servers > 0 ? `${counts.online} 연결됨` : undefined,
            accent: counts.online === counts.servers ? 'go' : 'stop',
          },
          { label: '제공 도구', value: counts.tools, accent: 'brand' },
          { label: '사용 에이전트', value: counts.consumers, hint: '소비자' },
          {
            label: '오프라인',
            value: counts.servers - counts.online,
            accent: counts.servers === counts.online ? 'mute' : 'stop',
          },
        ]}
      />

      {error && (
        <div className="mt-4 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2.5 text-[12px] text-[var(--color-stop)]">
          도구 카탈로그를 불러오지 못했습니다: {error}
        </div>
      )}

      <Toolbar>
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={focused ? `${focused.name} 안에서 검색` : '모든 도구 검색'}
          width="w-[320px]"
        />
        <span className="ml-auto text-[11.5px] text-[var(--color-ink-faint)]">
          <span className="font-mono tabular-nums text-[var(--color-ink-soft)]">
            {visibleTools.length}
          </span>{' '}
          개 표시 중
        </span>
      </Toolbar>

      {/* Two-column: server rail + tool catalog. The duality the user wants —
          서버 단위로 보고, 동시에 툴 단위로도 본다 — without the chip+row redundancy. */}
      <div className="mt-5 grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <ServerRail
          servers={servers}
          focus={focus}
          onFocus={setFocus}
          totalTools={allTools.length}
        />
        <div className="min-w-0">
          {focused && (
            <ServerInfoCard
              info={focused}
              isAdmin={isAdmin}
              onEdit={() => setForm({ open: true, mode: 'edit', name: focused.name })}
              onDelete={async () => {
                if (!token) return
                if (focused.source !== 'db') {
                  alert('내장 (YAML) MCP 서버는 API 로 삭제할 수 없습니다.')
                  return
                }
                if (
                  !confirm(
                    `"${focused.name}" 서버를 삭제하시겠습니까? 프로세스 재시작 시점부터 비활성화됩니다.`,
                  )
                )
                  return
                try {
                  await deleteMCP(token, focused.name)
                  setFocus('all')
                  await refresh()
                } catch (e) {
                  alert(
                    `삭제 실패: ${
                      e instanceof CatalogMutationError ? e.detail : String(e)
                    }`,
                  )
                }
              }}
            />
          )}
          <div className={cn(focused && 'mt-3')}>
            <ToolCatalog
              loading={!servers}
              tools={visibleTools}
              showServerColumn={!focused}
            />
          </div>
        </div>
      </div>

      <MCPForm
        open={form.open}
        mode={form.open ? form.mode : 'create'}
        editName={form.open && form.mode === 'edit' ? form.name : null}
        onClose={() => setForm({ open: false })}
        onSaved={() => void refresh()}
      />
    </PageShell>
  )
}

/* ─────────── Left rail: servers as cards (clickable, focusable) ─────────── */

function ServerRail({
  servers,
  focus,
  onFocus,
  totalTools,
}: {
  servers: MCPServer[] | null
  focus: Focus
  onFocus: (v: Focus) => void
  totalTools: number
}) {
  return (
    <aside className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
      <header className="flex items-center justify-between border-b border-[var(--color-line)] px-4 py-2.5">
        <h2 className={TYPE.sectionTitle}>서버</h2>
        <span className={TYPE.metaValue}>
          <span className="tabular-nums">{servers?.length ?? 0}</span>
        </span>
      </header>

      {!servers ? (
        <p className="px-4 py-3 text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      ) : servers.length === 0 ? (
        <p className="break-keep px-4 py-3 text-[12px] text-[var(--color-ink-faint)]">
          연결된 MCP 서버가 없습니다.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--color-line)]">
          <ServerRailItem
            active={focus === 'all'}
            onClick={() => onFocus('all')}
            title="전체"
            subtitle="모든 서버의 도구"
            tone="all"
            count={totalTools}
            available
          />
          {servers.map((s) => (
            <ServerRailItem
              key={s.name}
              active={focus === s.name}
              onClick={() => onFocus(s.name)}
              title={s.name}
              subtitle={transportLabel(s.transport)}
              tone="server"
              count={s.tools.length}
              available={s.available}
              transport={s.transport}
              source={s.source}
            />
          ))}
        </ul>
      )}
    </aside>
  )
}

function ServerRailItem({
  active,
  onClick,
  title,
  subtitle,
  count,
  tone,
  available,
  transport,
  source,
}: {
  active: boolean
  onClick: () => void
  title: string
  subtitle: string
  count: number
  tone: 'all' | 'server'
  available: boolean
  transport?: MCPServer['transport']
  source?: CatalogSource
}) {
  const Icon =
    tone === 'all' ? Layers : transport === 'stdio' ? TerminalSquare : Globe
  return (
    <li>
      <button
        onClick={onClick}
        className={cn(
          'flex w-full items-center gap-2.5 px-4 py-2.5 text-left transition-colors',
          active
            ? 'bg-[var(--color-brand-soft)]/60'
            : 'hover:bg-[var(--color-mute)]/60',
        )}
      >
        <span
          className={cn(
            'relative grid h-7 w-7 flex-shrink-0 place-items-center rounded-md',
            active
              ? 'bg-[var(--color-brand)] text-white'
              : 'bg-[var(--color-mute)] text-[var(--color-ink-soft)]',
          )}
        >
          <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
          {tone === 'server' && (
            <span className="absolute -right-0.5 -top-0.5 rounded-full ring-2 ring-[var(--color-surface)]">
              <StatusDot on={available} size="xs" />
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              'font-mono truncate text-[12px] font-bold',
              active ? 'text-[var(--color-brand-deep)]' : 'text-[var(--color-ink)]',
            )}
          >
            {title}
          </div>
          <div className="font-mono mt-0.5 flex items-center gap-1 truncate text-[10px] uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
            <span>{subtitle}</span>
            {source === 'db' && (
              <span
                className="rounded-sm bg-[var(--color-go)]/15 px-1 text-[9px] font-bold text-[var(--color-go)]"
                title="사용자 정의 (DB)"
              >
                DB
              </span>
            )}
          </div>
        </div>
        <span
          className={cn(
            'font-mono flex-shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums',
            active
              ? 'bg-white/70 text-[var(--color-brand-ink)]'
              : 'bg-[var(--color-mute)] text-[var(--color-ink-faint)]',
          )}
        >
          {count}
        </span>
      </button>
    </li>
  )
}

function transportLabel(t: MCPServer['transport']): string {
  if (t === 'stdio') return 'stdio'
  if (t === 'sse') return 'sse'
  return 'http'
}

/* ─────────── Server info card — the focused-server "spec sheet" ─────────── */

function ServerInfoCard({
  info,
  isAdmin,
  onEdit,
  onDelete,
}: {
  info: MCPServer
  isAdmin: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const isDb = info.source === 'db'
  return (
    <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
      <header className="flex items-start justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              'grid h-9 w-9 flex-shrink-0 place-items-center rounded-md',
              info.available
                ? 'bg-[var(--color-brand)] text-white shadow-brand-glow'
                : 'bg-[var(--color-stop)]/10 text-[var(--color-stop)]',
            )}
          >
            {info.transport === 'stdio' ? (
              <TerminalSquare className="h-4 w-4 stroke-[1.75]" />
            ) : (
              <Globe className="h-4 w-4 stroke-[1.75]" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono truncate text-[14px] font-bold tracking-tight text-[var(--color-ink)]">
                {info.name}
              </span>
              <span
                className={cn(
                  'inline-flex items-center rounded bg-[var(--color-mute)] px-1.5 py-0.5 text-[var(--color-ink-faint)]',
                  TYPE.badge,
                )}
              >
                {info.transport}
              </span>
              <span
                title={isDb ? '관리자 API 로 등록된 사용자 정의 서버' : 'YAML 로 정의된 내장 서버'}
                className={cn(
                  'inline-flex items-center rounded-full px-1.5 py-0.5',
                  TYPE.badge,
                  isDb
                    ? 'bg-[var(--color-go)]/10 text-[var(--color-go)]'
                    : 'bg-[var(--color-mute)] text-[var(--color-ink-faint)]',
                )}
              >
                {isDb ? '사용자' : '내장'}
              </span>
            </div>
            {info.description && (
              <p className={cn('break-keep mt-0.5 line-clamp-1', TYPE.caption)}>
                {info.description}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {isAdmin && (
            <>
              <button
                onClick={onEdit}
                title={isDb ? '수정' : '내장을 DB 오버레이로 덮어쓰기'}
                className="grid h-7 w-7 place-items-center rounded-md text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
              >
                <Pencil className="h-3 w-3 stroke-[1.75]" />
              </button>
              <button
                onClick={onDelete}
                disabled={!isDb}
                title={isDb ? '삭제' : '내장은 삭제 불가'}
                className="grid h-7 w-7 place-items-center rounded-md text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-stop)]/10 hover:text-[var(--color-stop)] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[var(--color-ink-ghost)]"
              >
                <Trash2 className="h-3 w-3 stroke-[1.75]" />
              </button>
            </>
          )}
          <ConnectionPill available={info.available} />
        </div>
      </header>

      <dl className="grid gap-x-6 gap-y-2 px-4 py-3 text-[11.5px] sm:grid-cols-2">
        {info.command && (
          <Spec label="실행">
            <code className="font-mono break-all text-[var(--color-ink-soft)]">
              {info.command} {(info.args ?? []).join(' ')}
            </code>
          </Spec>
        )}
        {info.url && (
          <Spec label="엔드포인트">
            <code className="font-mono break-all text-[var(--color-ink-soft)]">{info.url}</code>
          </Spec>
        )}
        <Spec label="사용 에이전트">
          {info.consumers.length === 0 ? (
            <span className="text-[var(--color-ink-ghost)]">없음</span>
          ) : (
            <span className="flex flex-wrap items-center gap-1">
              {info.consumers.map((c) => (
                <ConsumerChip key={c} name={c} />
              ))}
            </span>
          )}
        </Spec>
        {info.error && (
          <Spec label="오류">
            <code className="font-mono inline-flex items-center gap-1 break-all text-[var(--color-stop)]">
              <CircleSlash2 className="h-3 w-3 stroke-[1.75]" />
              {info.error}
            </code>
          </Spec>
        )}
      </dl>
    </section>
  )
}

function Spec({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className={cn('w-[78px] flex-shrink-0', TYPE.meta)}>{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  )
}

function ConnectionPill({ available }: { available: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5',
        TYPE.badge,
        available
          ? 'bg-[var(--color-go)]/10 text-[var(--color-go)]'
          : 'bg-[var(--color-stop)]/10 text-[var(--color-stop)]',
      )}
    >
      <StatusDot on={available} size="xs" />
      {available ? '연결됨' : '오프라인'}
    </span>
  )
}

function ConsumerChip({ name }: { name: string }) {
  return (
    <span className="font-mono inline-flex items-center gap-1 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 py-0.5 text-[10.5px] text-[var(--color-ink-soft)]">
      <Bot className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
      {name}
    </span>
  )
}

/* ─────────── Tool catalog — flat list of (server, tool) ─────────── */

function ToolCatalog({
  loading,
  tools,
  showServerColumn,
}: {
  loading: boolean
  tools: { tool: MCPTool; server: MCPServer }[]
  showServerColumn: boolean
}) {
  if (loading) {
    return (
      <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-5 py-6 shadow-card">
        <p className="text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
      </div>
    )
  }

  if (tools.length === 0) {
    return (
      <EmptyHero
        icon={<Wrench className="h-5 w-5 stroke-[1.5]" />}
        title="조건에 맞는 도구가 없습니다"
        hint={
          <>
            <code className="font-mono rounded bg-[var(--color-mute)] px-1 py-px">
              backend/config/mcp.yaml
            </code>
            에서 서버를 추가하면 표시됩니다.
          </>
        }
      />
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
      <header className="flex items-center justify-between border-b border-[var(--color-line)] px-4 py-2.5">
        <h2 className={TYPE.sectionTitle}>도구</h2>
        <span className={TYPE.metaValue}>
          <span className="tabular-nums">{tools.length}</span>
        </span>
      </header>
      <ul className="divide-y divide-[var(--color-line)]">
        {tools.map((t) => (
          <ToolRow
            key={`${t.server.name}.${t.tool.name}`}
            tool={t.tool}
            server={t.server}
            showServer={showServerColumn}
          />
        ))}
      </ul>
    </div>
  )
}

function ToolRow({
  tool,
  server,
  showServer,
}: {
  tool: MCPTool
  server: MCPServer
  showServer: boolean
}) {
  return (
    <li className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-[var(--color-mute)]/60">
      <span className="mt-0.5 grid h-7 w-7 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
        <Wrench className="h-3.5 w-3.5 stroke-[1.75]" />
      </span>
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <code className="font-mono text-[12.5px] font-bold text-[var(--color-ink)]">
            {tool.name}
          </code>
          {showServer && (
            <span className={cn('inline-flex items-center gap-1', TYPE.meta)}>
              <span className="font-mono lowercase">{server.name}</span>
              <span className="text-[var(--color-ink-ghost)]">·</span>
              <span>{server.transport}</span>
            </span>
          )}
        </header>
        {tool.description && (
          <p className={cn('break-keep mt-0.5 line-clamp-2', TYPE.rowDesc)}>{tool.description}</p>
        )}
      </div>

      {!server.available && (
        <span
          title="서버 오프라인"
          className={cn(
            'inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-[var(--color-stop)]/10 px-2 py-0.5 text-[var(--color-stop)]',
            TYPE.badge,
          )}
        >
          <Plug className="h-2.5 w-2.5 stroke-[1.75]" />
          오프라인
        </span>
      )}
    </li>
  )
}
