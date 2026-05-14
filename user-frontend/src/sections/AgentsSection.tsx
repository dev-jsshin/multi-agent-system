import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bot,
  Info,
  Lock,
  MessagesSquare,
  Pencil,
  Plug,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react'
import { deleteAgent } from '@/api/agents'
import { AgentEditorModal } from '@/components/AgentEditorModal'
import { Avatar } from '@/components/Avatar'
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
import { useAuth } from '@/hooks/useAuth'
import { singleAgents } from '@/lib/catalog'
import { cn } from '@/lib/cn'
import type { AgentInfo } from '@/types'

type Filter = 'all' | 'public' | 'delegated'

interface Props {
  /** 'system' = 시스템·빌트인 에이전트만, 편집 불가. 'mine' = 본인 소유만, 편집·삭제·생성 가능. */
  scope: 'system' | 'mine'
}

export function AgentsSection({ scope }: Props) {
  const { health, refresh } = useAgents()
  const { me } = useAuth()
  const allAgents = useMemo(() => singleAgents(health), [health])
  // scope 에 따라 가시 집합 분리. 시스템 = owner_id 가 null/undefined (YAML 빌트인 또는
  // admin 생성), 내 = owner_id === me.id.
  const all = useMemo(() => {
    if (scope === 'mine') {
      return me ? allAgents.filter((a) => a.owner_id === me.id) : []
    }
    return allAgents.filter((a) => a.owner_id == null)
  }, [allAgents, scope, me])
  const delegatedSet = useMemo(() => {
    const s = new Set<string>()
    for (const a of health?.agents ?? []) for (const d of a.delegates_to ?? []) s.add(d)
    return s
  }, [health])

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingName, setEditingName] = useState<string | null>(null)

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

  const openNew = () => {
    setEditingName(null)
    setEditorOpen(true)
  }
  const openEdit = (name: string) => {
    setEditingName(name)
    setEditorOpen(true)
  }
  const handleDelete = async (name: string) => {
    if (!window.confirm(`'${name}' 에이전트를 삭제할까요? 되돌릴 수 없습니다.`)) return
    try {
      await deleteAgent(name)
      await refresh()
    } catch (e) {
      window.alert(`삭제 실패: ${(e as Error).message}`)
    }
  }

  return (
    <PageShell>
      <PageHeader
        title={scope === 'mine' ? '내 에이전트' : '시스템 에이전트'}
        subtitle={
          scope === 'mine'
            ? '직접 만든 에이전트. 템플릿에서 시작해 프롬프트만 다듬으면 됩니다. 본인만 사용·편집 가능.'
            : '플랫폼이 기본 제공하는 에이전트 (YAML 빌트인 + 관리자 정의). 누구나 사용 가능, 편집은 관리자.'
        }
      />

      <StatStrip
        items={[
          {
            label: scope === 'mine' ? '내 에이전트' : '시스템 에이전트',
            value: counts.total,
            accent: 'brand',
          },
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
        {scope === 'mine' && (
          <button
            onClick={openNew}
            className={cn(
              'ml-auto inline-flex items-center gap-1.5 rounded-md',
              'bg-[var(--color-brand)] px-3 py-1.5 text-[12.5px] font-bold text-white',
              'shadow-brand-glow transition-colors hover:bg-[var(--color-brand-hover)]',
            )}
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.25]" />
            새 에이전트
          </button>
        )}
        {scope === 'system' && (
          <span className="ml-auto hidden text-[11.5px] text-[var(--color-ink-faint)] sm:inline">
            <span className="font-mono tabular-nums text-[var(--color-ink-soft)]">
              {filtered.length}
            </span>{' '}
            개 표시 중
          </span>
        )}
      </Toolbar>

      <div className="mt-5">
        {filtered.length === 0 ? (
          <EmptyHero
            icon={<Bot className="h-5 w-5 stroke-[1.5]" />}
            title={
              scope === 'mine' && all.length === 0
                ? '아직 만든 에이전트가 없어요'
                : '조건에 맞는 에이전트가 없습니다'
            }
            hint={
              scope === 'mine' && all.length === 0
                ? '오른쪽 위 "새 에이전트" 로 템플릿에서 시작해보세요.'
                : '검색어 또는 필터를 바꿔보세요.'
            }
          />
        ) : (
          <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {filtered.map((a) => (
              <AgentRow
                key={a.name}
                info={a}
                delegated={delegatedSet.has(a.name)}
                isMine={me != null && a.owner_id === me.id}
                onEdit={() => openEdit(a.name)}
                onDelete={() => handleDelete(a.name)}
              />
            ))}
          </ul>
        )}
      </div>

      <AgentEditorModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        editingName={editingName}
        health={health}
        onSaved={() => {
          void refresh()
        }}
      />
    </PageShell>
  )
}

function AgentRow({
  info,
  delegated,
  isMine,
  onEdit,
  onDelete,
}: {
  info: AgentInfo
  delegated: boolean
  isMine: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const navigate = useNavigate()
  const tools = info.mcp_servers ?? []
  const hasTools = tools.length > 0
  const chatable = !delegated

  const enterChat = () => {
    if (!chatable) return
    navigate('/chat', { state: { targetAgent: info.name } })
  }

  return (
    <li className="group border-t border-[var(--color-line)] first:border-t-0">
      <div
        role={chatable ? 'button' : undefined}
        tabIndex={chatable ? 0 : -1}
        onClick={chatable ? enterChat : undefined}
        onKeyDown={
          chatable
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  enterChat()
                }
              }
            : undefined
        }
        className={cn(
          'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors',
          chatable
            ? 'cursor-pointer hover:bg-[var(--color-mute)]/60'
            : 'opacity-90 hover:bg-[var(--color-mute)]/40',
        )}
      >
        <Avatar name={info.name} role="agent" size="lg" kind={info.kind} />

        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className={cn('truncate', TYPE.rowTitle)}>{info.name}</h3>
            <SourceBadge source={info.source} />
            {isMine && (
              <Pill tone="brand">내 에이전트</Pill>
            )}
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
          {/* 상세 — 행 클릭의 chat 흐름을 흩뜨리지 않도록 stopPropagation */}
          <Link
            to={`/agents/${encodeURIComponent(info.name)}`}
            onClick={(e) => e.stopPropagation()}
            className="grid h-6 w-6 place-items-center rounded text-[var(--color-ink-ghost)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-brand-ink)]"
            aria-label={`${info.name} 상세`}
            title="상세 (모델/프롬프트/도구)"
          >
            <Info className="h-3.5 w-3.5 stroke-[1.75]" />
          </Link>
          {isMine && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onEdit()
                }}
                className="grid h-6 w-6 place-items-center rounded text-[var(--color-ink-ghost)] transition-colors hover:bg-[var(--color-mute)] hover:text-[var(--color-brand-ink)]"
                aria-label="편집"
                title="편집"
              >
                <Pencil className="h-3.5 w-3.5 stroke-[1.75]" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onDelete()
                }}
                className="grid h-6 w-6 place-items-center rounded text-[var(--color-ink-ghost)] transition-colors hover:bg-[var(--color-stop-soft)] hover:text-[var(--color-stop)]"
                aria-label="삭제"
                title="삭제"
              >
                <Trash2 className="h-3.5 w-3.5 stroke-[1.75]" />
              </button>
            </>
          )}
          {chatable && (
            <span
              className={cn(
                'hidden items-center gap-1 rounded-md bg-[var(--color-brand)] px-1.5 py-1 text-[10.5px] font-bold text-white sm:inline-flex',
                'opacity-0 transition-opacity group-hover:opacity-100',
              )}
            >
              <MessagesSquare className="h-2.5 w-2.5 stroke-[2.25]" />
              대화 시작
            </span>
          )}
        </div>
      </div>
    </li>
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
