import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bot, Lock, Plug } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import {
  Directory,
  DirectoryRow,
  EmptyHero,
  FilterTabs,
  PageHeader,
  PageShell,
  SearchInput,
  Toolbar,
  TYPE,
} from '@/components/section-controls'
import { useAgents } from '@/hooks/useAgents'
import { singleAgents } from '@/lib/catalog'
import { cn } from '@/lib/cn'
import type { AgentInfo } from '@/types'

type Filter = 'all' | 'public' | 'delegated'

export function AgentsSection() {
  const { health } = useAgents()
  const all = useMemo(() => singleAgents(health), [health])
  const delegatedSet = useMemo(() => {
    const s = new Set<string>()
    for (const a of health?.agents ?? []) for (const d of a.delegates_to ?? []) s.add(d)
    return s
  }, [health])

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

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
    return {
      all: all.length,
      public: all.length - delegated,
      delegated,
    }
  }, [all, delegatedSet])

  return (
    <PageShell>
      <PageHeader
        title="에이전트"
        subtitle="단일 LLM 에이전트. 도구를 직접 쓰거나, 슈퍼바이저로부터 위임받아 실행됩니다."
        right={
          <span className={TYPE.metaValue}>
            <span className="tabular-nums">{filtered.length}</span>
            <span className="text-[var(--color-ink-ghost)]">/</span>
            <span className="tabular-nums">{all.length}</span>
          </span>
        }
      />

      <Toolbar>
        <SearchInput value={query} onChange={setQuery} placeholder="이름·설명 검색" />
        <FilterTabs
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: '전체', count: counts.all },
            { value: 'public', label: '직접 호출', count: counts.public },
            { value: 'delegated', label: '위임 전용', count: counts.delegated },
          ]}
        />
      </Toolbar>

      <div className="mt-5">
        {filtered.length === 0 ? (
          <EmptyHero
            icon={<Bot className="h-5 w-5 stroke-[1.5]" />}
            title="조건에 맞는 에이전트가 없습니다"
            hint="검색어 또는 필터를 바꿔보세요."
          />
        ) : (
          <Directory>
            {filtered.map((a) => (
              <AgentRow key={a.name} info={a} delegated={delegatedSet.has(a.name)} />
            ))}
          </Directory>
        )}
      </div>
    </PageShell>
  )
}

function AgentRow({ info, delegated }: { info: AgentInfo; delegated: boolean }) {
  const tools = info.mcp_servers ?? []

  return (
    <DirectoryRow>
      {/* Identity */}
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Avatar name={info.name} role="agent" size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className={cn('truncate', TYPE.rowTitle)}>{info.name}</h3>
            {delegated && (
              <span
                title="슈퍼바이저로부터 위임받아 실행되는 워커"
                className="font-mono inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-canvas)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-faint)]"
              >
                <Lock className="h-2.5 w-2.5 stroke-[1.75]" />
                위임 전용
              </span>
            )}
          </div>
          {info.description && (
            <p className={cn('break-keep mt-0.5 line-clamp-2', TYPE.rowDesc)}>
              {info.description}
            </p>
          )}
          {tools.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-faint)]">
                도구
              </span>
              <ul className="flex flex-wrap items-center gap-1">
                {tools.map((t) => (
                  <li
                    key={t}
                    className="font-mono inline-flex items-center gap-1 rounded-md bg-[var(--color-mute)] px-1.5 py-0.5 text-[11px] text-[var(--color-ink-soft)]"
                  >
                    <Plug className="h-2.5 w-2.5 stroke-[1.75] text-[var(--color-brand)]" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <Link
        to="/chat"
        state={{ targetAgent: info.name }}
        className={cn(
          'inline-flex flex-shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5',
          'text-[12px] font-semibold text-[var(--color-brand-ink)]',
          'transition-colors hover:bg-[var(--color-brand-soft)]',
        )}
      >
        테스트 <ArrowRight className="h-3 w-3 stroke-[2.25]" />
      </Link>
    </DirectoryRow>
  )
}
