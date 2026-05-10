export type AgentKind = 'agent' | 'supervisor'

export interface AgentInfo {
  name: string
  kind: AgentKind
  description: string | null
  delegates_to: string[]
  mcp_servers?: string[]
}

export interface WorkflowNodeInfo {
  id: string
  agent: string
  label: string
}

export interface WorkflowInfo {
  name: string
  description: string | null
  nodes: WorkflowNodeInfo[]
}

export interface HealthResponse {
  status: string
  models: string[]
  agents: AgentInfo[]
  workflows: WorkflowInfo[]
}

export type GraphNodeKind = 'agent' | 'supervisor' | 'sentinel'

export interface GraphNode {
  id: string
  kind: GraphNodeKind
  label: string
  agent?: string
  description?: string | null
}

export interface GraphEdge {
  from: string
  to: string
  conditional?: boolean
}

export type GraphRunnableKind = 'agent' | 'supervisor' | 'workflow'

export interface GraphInfo {
  name: string
  kind: GraphRunnableKind
  description: string | null
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface ThreadSummary {
  id: string
  agent: string
  title: string
  created_at: number
  updated_at: number
  message_count: number
}

export interface ThreadDetail extends ThreadSummary {
  messages: ReplayedMessage[]
}

export interface ReplayedMessage {
  role: 'user' | 'assistant'
  content: string
  agent: string | null
}

export type Role = 'user' | 'assistant'

export interface ToolCall {
  id: string
  name: string
  args: unknown
  result?: unknown
  status: 'running' | 'success' | 'error'
  node?: string | null
  startedAt: number
  endedAt?: number
}

export interface ChatMessage {
  id: string
  role: Role
  agent?: string
  content: string
  status: 'streaming' | 'complete' | 'error'
  error?: string
  toolCalls: ToolCall[]
  createdAt: number
}

export interface ChatRequestBody {
  agent: string
  message: string
  thread_id?: string
}

export interface ToolCallPayload {
  id: string
  name: string
  args: unknown
  node?: string | null
}

export interface ToolResultPayload {
  id: string
  result: unknown
}

export type StreamEvent =
  | { type: 'thread'; data: string }
  | { type: 'agent_step'; data: string }
  | { type: 'token'; data: string }
  | { type: 'tool_call'; data: ToolCallPayload }
  | { type: 'tool_result'; data: ToolResultPayload }
  | { type: 'error'; data: { type: string; message: string } }
  | { type: 'done' }

export type ConnectionState = 'connecting' | 'online' | 'offline'

export interface MCPTool {
  name: string
  description: string
}

export interface MCPServer {
  name: string
  transport: 'stdio' | 'sse' | 'streamable_http'
  description: string | null
  available: boolean
  error: string | null
  command: string | null
  args: string[] | null
  url: string | null
  tools: MCPTool[]
  consumers: string[]
}

export interface MCPCatalog {
  servers: MCPServer[]
}
