import { useEffect, useMemo, useState } from 'react'
import {
  Bot,
  CircleSlash2,
  Globe,
  Plug,
  TerminalSquare,
  Wrench,
} from 'lucide-react'
import { fetchMCP } from '@/api/mcp'
import {
  Directory,
  DirectoryRow,
  EmptyHero,
  PageHeader,
  PageShell,
  SearchInput,
  Toolbar,
  TYPE,
} from '@/components/section-controls'
import { cn } from '@/lib/cn'
import type { MCPServer, MCPTool } from '@/types'

export function ToolsSection() {
  const [servers, setServers] = useState<MCPServer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [serverFilter, setServerFilter] = useState<string>('all')

  useEffect(() => {
    const ac = new AbortController()
    fetchMCP(ac.signal)
      .then((c) => setServers(c.servers))
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message)
      })
    return () => ac.abort()
  }, [])

  const allTools = useMemo(() => {
    if (!servers) return [] as { tool: MCPTool; server: MCPServer }[]
    return servers.flatMap((s) => s.tools.map((t) => ({ tool: t, server: s })))
  }, [servers])

  const filteredTools = useMemo(() => {
    return allTools.filter((t) => {
      if (serverFilter !== 'all' && t.server.name !== serverFilter) return false
      if (query) {
        const q = query.toLowerCase()
        if (
          !t.tool.name.toLowerCase().includes(q) &&
          !(t.tool.description ?? '').toLowerCase().includes(q)
        )
          return false
      }
      return true
    })
  }, [allTools, query, serverFilter])

  const focusedServer =
    serverFilter !== 'all' && servers ? servers.find((s) => s.name === serverFilter) : null

  return (
    <PageShell>
      <PageHeader
        title="도구"
        subtitle="MCP 서버가 노출하는 모든 도구. 어떤 서버가 살아있고, 어느 에이전트가 어떤 도구를 쓰는지 한눈에."
        right={
          servers && (
            <span className={TYPE.metaValue}>
              <span className="tabular-nums">{servers.filter((s) => s.available).length}</span>
              <span className="text-[var(--color-ink-ghost)]">/</span>
              <span className="tabular-nums">{servers.length}</span>
              <span className="ml-1.5 text-[var(--color-ink-ghost)]">·</span>
              <span className="ml-1.5 tabular-nums">{allTools.length}</span> 도구
            </span>
          )
        }
      />

      {error && (
        <div className="mt-4 rounded-md border border-[var(--color-stop)]/30 bg-[var(--color-stop-soft)] px-3 py-2.5 text-[12px] text-[var(--color-stop)]">
          도구 카탈로그를 불러오지 못했습니다: {error}
        </div>
      )}

      {servers && servers.length > 0 && (
        <ServerSelector
          servers={servers}
          value={serverFilter}
          onChange={setServerFilter}
          totalTools={allTools.length}
        />
      )}

      {focusedServer && <ServerInfoStrip info={focusedServer} />}

      <Toolbar>
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="도구 이름·설명 검색"
          width="w-[320px]"
        />
        <span className={TYPE.caption}>
          <span className="font-mono tabular-nums text-[var(--color-ink-soft)]">
            {filteredTools.length}
          </span>{' '}
          개 표시 중
        </span>
      </Toolbar>

      <div className="mt-5">
        {!servers ? (
          <p className="px-1 text-[12px] text-[var(--color-ink-faint)]">불러오는 중…</p>
        ) : filteredTools.length === 0 ? (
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
        ) : (
          <Directory>
            {filteredTools.map((t) => (
              <ToolRow key={`${t.server.name}.${t.tool.name}`} tool={t.tool} server={t.server} />
            ))}
          </Directory>
        )}
      </div>
    </PageShell>
  )
}

/* ─────────────── Server selector strip ─────────────── */

function ServerSelector({
  servers,
  value,
  onChange,
  totalTools,
}: {
  servers: MCPServer[]
  value: string
  onChange: (v: string) => void
  totalTools: number
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-1.5">
      <ServerChip
        active={value === 'all'}
        label="전체"
        count={totalTools}
        onClick={() => onChange('all')}
      />
      {servers.map((s) => (
        <ServerChip
          key={s.name}
          active={value === s.name}
          label={s.name}
          count={s.tools.length}
          available={s.available}
          onClick={() => onChange(s.name)}
        />
      ))}
    </div>
  )
}

function ServerChip({
  active,
  label,
  count,
  available,
  onClick,
}: {
  active: boolean
  label: string
  count: number
  available?: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors',
        active
          ? 'border-[var(--color-brand)]/35 bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)] shadow-card'
          : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]',
      )}
    >
      {available !== undefined && (
        <span
          aria-hidden="true"
          className="inline-block h-1.5 w-1.5 rounded-full"
          style={{ background: available ? 'var(--color-go)' : 'var(--color-stop)' }}
        />
      )}
      <span className="font-mono">{label}</span>
      <span
        className={cn(
          'font-mono rounded px-1 text-[10px] tabular-nums',
          active
            ? 'bg-white text-[var(--color-brand-ink)]'
            : 'bg-[var(--color-mute)] text-[var(--color-ink-faint)]',
        )}
      >
        {count}
      </span>
    </button>
  )
}

/* ─────────────── Focused server info strip ─────────────── */

function ServerInfoStrip({ info }: { info: MCPServer }) {
  return (
    <section className="mt-3 rounded-lg border border-[var(--color-line)] bg-[var(--color-rail)]/60 px-4 py-3">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <TransportIcon transport={info.transport} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[12.5px] font-bold text-[var(--color-ink)]">
                {info.name}
              </span>
              <TransportTag transport={info.transport} />
            </div>
            {info.description && (
              <p className={cn('break-keep mt-0.5 line-clamp-1', TYPE.caption)}>
                {info.description}
              </p>
            )}
          </div>
        </div>
        <ConnectionPill available={info.available} />
      </header>

      <dl className="mt-2.5 grid grid-cols-1 gap-x-6 gap-y-1.5 text-[11.5px] sm:grid-cols-2">
        {info.command && (
          <InfoRow label="실행">
            <code className="font-mono break-all text-[var(--color-ink-soft)]">
              {info.command} {(info.args ?? []).join(' ')}
            </code>
          </InfoRow>
        )}
        {info.url && (
          <InfoRow label="엔드포인트">
            <code className="font-mono break-all text-[var(--color-ink-soft)]">{info.url}</code>
          </InfoRow>
        )}
        <InfoRow label="사용 에이전트">
          {info.consumers.length === 0 ? (
            <span className="text-[var(--color-ink-ghost)]">없음</span>
          ) : (
            <span className="flex flex-wrap items-center gap-1">
              {info.consumers.map((c) => (
                <span
                  key={c}
                  className="font-mono inline-flex items-center gap-1 rounded bg-[var(--color-mute)] px-1.5 py-0.5 text-[10.5px] text-[var(--color-ink-soft)]"
                >
                  <Bot className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
                  {c}
                </span>
              ))}
            </span>
          )}
        </InfoRow>
        {info.error && (
          <InfoRow label="오류">
            <code className="font-mono inline-flex items-center gap-1 break-all text-[var(--color-stop)]">
              <CircleSlash2 className="h-3 w-3 stroke-[1.75]" />
              {info.error}
            </code>
          </InfoRow>
        )}
      </dl>
    </section>
  )
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="w-20 flex-shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
        {label}
      </dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  )
}

function ConnectionPill({ available }: { available: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em]',
        available
          ? 'bg-[var(--color-go)]/10 text-[var(--color-go)]'
          : 'bg-[var(--color-stop)]/10 text-[var(--color-stop)]',
      )}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ background: available ? 'var(--color-go)' : 'var(--color-stop)' }}
      />
      {available ? '연결됨' : '오프라인'}
    </span>
  )
}

function TransportIcon({ transport }: { transport: MCPServer['transport'] }) {
  const Icon = transport === 'stdio' ? TerminalSquare : Globe
  return (
    <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-md bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
      <Icon className="h-4 w-4 stroke-[1.75]" />
    </span>
  )
}

function TransportTag({ transport }: { transport: MCPServer['transport'] }) {
  return (
    <span className="font-mono inline-flex items-center rounded bg-[var(--color-mute)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
      {transport}
    </span>
  )
}

/* ─────────────── Tool row ─────────────── */

function ToolRow({ tool, server }: { tool: MCPTool; server: MCPServer }) {
  return (
    <DirectoryRow>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-md bg-[var(--color-mute)] text-[var(--color-brand-ink)]">
          <Wrench className="h-3.5 w-3.5 stroke-[1.75]" />
        </span>
        <div className="min-w-0 flex-1">
          <header className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <code className="font-mono text-[12.5px] font-bold text-[var(--color-ink)]">
              {tool.name}
            </code>
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]">
              <span className="font-mono">{server.name}</span>
              <span className="mx-1 text-[var(--color-ink-ghost)]">·</span>
              <span>{server.transport}</span>
            </span>
          </header>
          {tool.description && (
            <p className={cn('break-keep mt-0.5 line-clamp-2', TYPE.rowDesc)}>
              {tool.description}
            </p>
          )}
        </div>
      </div>

      {server.consumers.length > 0 && (
        <div className="hidden flex-shrink-0 items-center gap-1.5 md:flex">
          {server.consumers.slice(0, 3).map((c) => (
            <span
              key={c}
              className="font-mono inline-flex items-center gap-1 rounded bg-[var(--color-mute)] px-1.5 py-0.5 text-[10.5px] text-[var(--color-ink-soft)]"
              title={`${c} 가 이 서버를 사용합니다`}
            >
              <Bot className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
              {c}
            </span>
          ))}
          {server.consumers.length > 3 && (
            <span className="font-mono text-[10.5px] text-[var(--color-ink-ghost)]">
              +{server.consumers.length - 3}
            </span>
          )}
        </div>
      )}

      {!server.available && (
        <span
          title="서버 오프라인"
          className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-[var(--color-stop)]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--color-stop)]"
        >
          <Plug className="h-2.5 w-2.5 stroke-[1.75]" />
          오프라인
        </span>
      )}
    </DirectoryRow>
  )
}
