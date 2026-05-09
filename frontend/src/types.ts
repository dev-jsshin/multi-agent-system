export type AgentKind = 'agent' | 'supervisor'

export interface AgentInfo {
  name: string
  kind: AgentKind
  description: string | null
  delegates_to: string[]
}

export interface HealthResponse {
  status: string
  models: string[]
  agents: AgentInfo[]
}

export type Role = 'user' | 'assistant'

export interface ChatMessage {
  id: string
  role: Role
  agent?: string
  content: string
  status: 'streaming' | 'complete' | 'error'
  error?: string
  createdAt: number
}

export interface ChatRequestBody {
  agent: string
  message: string
  thread_id?: string
}

export type StreamEvent =
  | { type: 'thread'; data: string }
  | { type: 'agent_step'; data: string }
  | { type: 'token'; data: string }
  | { type: 'error'; data: { type: string; message: string } }
  | { type: 'done' }

export type ConnectionState = 'connecting' | 'online' | 'offline'
