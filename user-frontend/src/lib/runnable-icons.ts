import {
  Bot,
  CalendarClock,
  FolderCog,
  GitBranch,
  LayoutDashboard,
  Repeat,
  Workflow,
  type LucideIcon,
} from 'lucide-react'

export type RunnableKind = 'agent' | 'supervisor' | 'orchestrator' | 'workflow'

// 이름이 일치하면 우선 적용되는 도메인-맞춤 매핑. 새 에이전트 추가 시 여기에 한 줄.
// 매핑 없으면 kind 기준 fallback (Bot / GitBranch / Workflow / Repeat).
const BY_NAME: Record<string, LucideIcon> = {
  workspace_assistant: LayoutDashboard,
  scheduler: CalendarClock,
  drive_keeper: FolderCog,
}

const BY_KIND: Record<RunnableKind, LucideIcon> = {
  agent: Bot,
  supervisor: GitBranch,
  orchestrator: Repeat,
  workflow: Workflow,
}

export function runnableIcon(name: string, kind: RunnableKind): LucideIcon {
  return BY_NAME[name] ?? BY_KIND[kind]
}
