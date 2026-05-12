import { useEffect, useState } from 'react'
import { Plug } from 'lucide-react'
import { fetchMcpServers } from '@/api/catalog'
import type { MCPServer } from '@/types'
import { ComingSoonNotice, PageHeader, RowCard } from '@/components/AdminPrimitives'

export function McpPage() {
  const [servers, setServers] = useState<MCPServer[]>([])
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    fetchMcpServers()
      .then(setServers)
      .catch((e) => setErr((e as Error).message))
  }, [])

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="MCP 도구"
        hint="외부 시스템을 연결하는 MCP 서버 카탈로그. 등록·편집·재시작 기능은 곧 추가 예정."
      />
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        <ComingSoonNotice>
          MCP 서버 등록/편집/삭제, 도구 인보크 테스트 등은 다음 turn 에서 포팅합니다.
        </ComingSoonNotice>
        {err && <p className="text-[12px] text-[var(--color-stop)]">{err}</p>}
        {servers.length === 0 ? (
          <p className="text-[12px] text-[var(--color-ink-faint)]">등록된 MCP 서버가 없습니다.</p>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-card">
            {servers.map((s) => (
              <RowCard
                key={s.name}
                icon={<Plug className="h-4 w-4 stroke-[1.75]" />}
                title={s.name}
                badge={s.available ? '연결됨' : '오류'}
                badgeTone={s.available ? 'go' : 'stop'}
                description={s.description}
                meta={`${s.tools.length} 도구 · transport=${s.transport} · consumers=${
                  s.consumers.length ? s.consumers.join(', ') : '없음'
                }`}
                source={s.source}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
