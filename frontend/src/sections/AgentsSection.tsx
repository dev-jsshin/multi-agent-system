import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bot,
  ChevronRight,
  Lock,
  Pencil,
  Plug,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react'
import { CatalogMutationError, deleteAgent } from '@/api/admin'
import { Avatar } from '@/components/Avatar'
import { AgentForm } from '@/components/forms/AgentForm'
import {
  EmptyHero,
  FilterTabs,
  PageHeader,
  PageShell,
  SearchInput,
  StatStrip,
  Toolbar,
  TYPE,
} from '@/components/section-controls'
import { useAgents } from '@/hooks/useAgents'
import { singleAgents } from '@/lib/catalog'
import { cn } from '@/lib/cn'
import { useAdminToken } from '@/state/admin-token'
import type { AgentInfo } from '@/types'

type Filter = 'all' | 'public' | 'delegated'
type FormState = { open: false } | { open: true; mode: 'create' } | { open: true; mode: 'edit'; name: string }

export function AgentsSection() {
  const { health, refresh } = useAgents()
  const { isAdmin } = useAdminToken()
  const all = useMemo(() => singleAgents(health), [health])
  const delegatedSet = useMemo(() => {
    const s = new Set<string>()
    for (const a of health?.agents ?? []) for (const d of a.delegates_to ?? []) s.add(d)
    return s
  }, [health])

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [form, setForm] = useState<FormState>({ open: false })

  const filtered = useMemo(() => {
    return all.filter((a) => {
      const isDelegated = delegatedSet.has(a.name)
      if (filter === 'public' && isDelegated) return false
      if (filter === 'delegated' && !isDelegated) return false
      if (query) {
        const q = query.toLowerCase()
        if (
          !a.name.toLowerCase().includes(q) &&
          !(a.description ?? '').toLowerCase().includes(q)
        )
          return false
      }
      return true
    })
  }, [all, delegatedSet, filter, query])

  const counts = useMemo(() => {
    const delegated = all.filter((a) => delegatedSet.has(a.name)).length
    const withTools = all.filter((a) => (a.mcp_servers ?? []).length > 0).length
    const direct = all.length - delegated
    return { total: all.length, direct, delegated, withTools }
  }, [all, delegatedSet])

  return (
    <PageShell>
      <PageHeader
        title="에이전트"
        subtitle="이 플랫폼에 등록된 단일 LLM 에이전트. 행을 클릭해 모델·프롬프트·도구·실행 이력을 확인하세요."
        right={
          isAdmin ? (
            <button
              onClick={() => setForm({ open: true, mode: 'create' })}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 py-1.5 text-[12px] font-bold text-white shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.25]" />
              새 에이전트
            </button>
          ) : undefined
        }
      />

      <StatStrip
        items={[
          { label: '전체 에이전트', value: counts.total, accent: 'brand' },
          { label: '직접 호출', value: counts.direct, hint: '/chat 가능', accent: 'go' },
          { label: '위임 전용', value: counts.delegated, hint: '슈퍼바이저 경유' },
          { label: '도구 보유', value: counts.withTools, hint: 'MCP 연결' },
        ]}
      />

      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="이름·설명 검색" />
        <FilterTabs
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: '전체', count: counts.total },
            { value: 'public', label: '직접 호출', count: counts.direct },
            { value: 'delegated', label: '위임 전용', count: counts.delegated },
          ]}
        />
        <span className="ml-auto hidden text-[11.5px] text-[var(--color-ink-faint)] sm:inline">
          <span className="font-mono tabular-nums text-[var(--color-ink-soft)]">
            {filtered.length}
          </span>{' '}
          개 표시 중
        </span>
      </Toolbar>

      <div className="mt-5">
        {filtered.length === 0 ? (
          <EmptyHero
            icon={<Bot className="h-5 w-5 stroke-[1.5]" />}
            title="조건에 맞는 에이전트가 없습니다"
            hint="검색어 또는 필터를 바꿔보세요."
          />
        ) : (
          <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {filtered.map((a) => (
              <AgentRow
                key={a.name}
                info={a}
                delegated={delegatedSet.has(a.name)}
                isAdmin={isAdmin}
                onEdit={() => setForm({ open: true, mode: 'edit', name: a.name })}
                onDeleted={refresh}
              />
            ))}
          </ul>
        )}
      </div>

      <AgentForm
        open={form.open}
        mode={form.open ? form.mode : 'create'}
        editName={form.open && form.mode === 'edit' ? form.name : null}
        health={health}
        onClose={() => setForm({ open: false })}
        onSaved={refresh}
      />
    </PageShell>
  )
}

function AgentRow({
  info,
  delegated,
  isAdmin,
  onEdit,
  onDeleted,
}: {
  info: AgentInfo
  delegated: boolean
  isAdmin: boolean
  onEdit: () => void
  onDeleted: () => void
}) {
  const tools = info.mcp_servers ?? []
  const hasTools = tools.length > 0
  const isDb = info.source === 'db'

  return (
    <li className="group border-t border-[var(--color-line)] first:border-t-0">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors hover:bg-[var(--color-mute)]/60">
        {/* Identity */}
        <Link
          to={`/agents/${encodeURIComponent(info.name)}`}
          className="contents"
          aria-label={`${info.name} 상세`}
        >
          <Avatar name={info.name} role="agent" size="lg" kind={info.kind} />

          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h3 className={cn('truncate', TYPE.rowTitle)}>{info.name}</h3>
              <SourceBadge source={info.source} />
              {delegated ? (
                <Pill tone="ghost" icon={<Lock className="h-2.5 w-2.5 stroke-[2]" />}>
                  위임 전용
                </Pill>
              ) : (
                <Pill tone="brand" icon={<Sparkles className="h-2.5 w-2.5 stroke-[2]" />}>
                  직접 호출
                </Pill>
              )}
            </div>
            {info.description && (
              <p
                className={cn('break-keep mt-1 line-clamp-2', TYPE.rowDesc)}
                title={info.description}
              >
                {info.description}
              </p>
            )}
          </div>
        </Link>

        {/* Capabilities trail + (admin) edit/delete */}
        <div className="flex flex-shrink-0 items-center gap-2">
          <Capability
            icon={<Plug className="h-3 w-3 stroke-[1.75]" />}
            label="도구"
            value={tools.length}
            on={hasTools}
          />
          <Capability
            icon={<Users className="h-3 w-3 stroke-[1.75]" />}
            label="위임"
            value={info.delegates_to?.length ?? 0}
            on={(info.delegates_to?.length ?? 0) > 0}
          />
          {isAdmin && (
            <RowAdminActions
              name={info.name}
              isDb={isDb}
              onEdit={onEdit}
              onDeleted={onDeleted}
            />
          )}
          <Link
            to={`/agents/${encodeURIComponent(info.name)}`}
            className="ml-1 grid h-6 w-6 place-items-center text-[var(--color-ink-ghost)] transition-colors hover:text-[var(--color-brand-ink)]"
            aria-label="상세 열기"
            title="상세"
          >
            <ChevronRight className="h-3.5 w-3.5 stroke-[1.75] transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </li>
  )
}

function RowAdminActions({
  name,
  isDb,
  onEdit,
  onDeleted,
}: {
  name: string
  isDb: boolean
  onEdit: () => void
  onDeleted: () => void
}) {
  const { token } = useAdminToken()
  const [busy, setBusy] = useState(false)

  const onDelete = async () => {
    if (!token) return
    if (!isDb) {
      alert('내장 (YAML) 에이전트는 API 로 삭제할 수 없습니다. 같은 이름으로 DB 오버레이를 만들어 동작을 덮어쓸 수 있습니다.')
      return
    }
    if (!confirm(`"${name}" 에이전트를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`)) return
    setBusy(true)
    try {
      await deleteAgent(token, name)
      onDeleted()
    } catch (e) {
      alert(`삭제 실패: ${e instanceof CatalogMutationError ? e.detail : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="ml-1 flex items-center gap-0.5">
      <button
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          onEdit()
        }}
        title={isDb ? '수정' : '내장을 DB 오버레이로 덮어쓰기'}
        className="grid h-6 w-6 place-items-center rounded text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-ink)]"
      >
        <Pencil className="h-3 w-3 stroke-[1.75]" />
      </button>
      <button
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          void onDelete()
        }}
        disabled={busy || !isDb}
        title={isDb ? '삭제' : '내장은 삭제 불가'}
        className="grid h-6 w-6 place-items-center rounded text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-stop)]/10 hover:text-[var(--color-stop)] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[var(--color-ink-ghost)]"
      >
        <Trash2 className="h-3 w-3 stroke-[1.75]" />
      </button>
    </span>
  )
}

function SourceBadge({ source }: { source: AgentInfo['source'] }) {
  if (!source) return null
  const isDb = source === 'db'
  return (
    <span
      title={isDb ? '관리자 API 로 등록된 사용자 정의 에이전트' : 'YAML 로 정의된 내장 에이전트'}
      className={cn(
        'inline-flex flex-shrink-0 items-center rounded-full px-1.5 py-0.5',
        TYPE.badge,
        isDb
          ? 'bg-[var(--color-go)]/10 text-[var(--color-go)]'
          : 'bg-[var(--color-mute)] text-[var(--color-ink-faint)]',
      )}
    >
      {isDb ? '사용자' : '내장'}
    </span>
  )
}

function Capability({
  icon,
  label,
  value,
  on,
}: {
  icon: React.ReactNode
  label: string
  value: number
  on: boolean
}) {
  return (
    <span
      title={`${label} ${value}`}
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-md border px-1.5',
        on
          ? 'border-[var(--color-brand)]/25 bg-[var(--color-brand-soft)]/60 text-[var(--color-brand-ink)]'
          : 'border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-ghost)]',
      )}
    >
      {icon}
      <span className="font-mono text-[10.5px] font-bold tabular-nums leading-none">
        {value}
      </span>
      <span className="hidden text-[10px] font-semibold uppercase tracking-[0.06em] sm:inline">
        {label}
      </span>
    </span>
  )
}

function Pill({
  tone,
  icon,
  children,
}: {
  tone: 'brand' | 'ghost'
  icon?: React.ReactNode
  children: React.ReactNode
}) {
  const cls =
    tone === 'brand'
      ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]'
      : 'border border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-faint)]'
  return (
    <span
      className={cn(
        'inline-flex flex-shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5',
        TYPE.badge,
        cls,
      )}
    >
      {icon}
      {children}
    </span>
  )
}
