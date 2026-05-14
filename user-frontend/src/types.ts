export type AgentKind = 'agent' | 'supervisor' | 'orchestrator'
export type AgentCategory = 'chat' | 'rpa'
export type CatalogSource = 'yaml' | 'db'

export interface AgentInfo {
  name: string
  kind: AgentKind
  /** 'chat' = 일반 챗 picker / 시스템 에이전트 list 에 노출. 'rpa' = 전용 메뉴에서만. */
  category?: AgentCategory
  description: string | null
  delegates_to: string[]
  mcp_servers?: string[]
  /** Provenance — whether this entry came from a YAML built-in or the DB user catalog. */
  source?: CatalogSource
  /** null = 시스템 에이전트 (모두 보임), number = 그 사용자 소유. YAML 빌트인은 undefined. */
  owner_id?: number | null
}

/** `GET /agent-templates` 응답 — 신규 에이전트 생성 시 prefill 출발점. */
export interface AgentTemplate {
  id: string
  title: string
  tagline: string
  kind: AgentKind
  model: string
  temperature: number
  prompt: string
  description: string | null
  delegates_to?: string[]
  mcp_servers?: string[]
  knowledge?: string[]
  max_iterations?: number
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
  source?: CatalogSource
}

export interface HealthResponse {
  status: string
  models: string[]
  agents: AgentInfo[]
  workflows: WorkflowInfo[]
}

export type GraphNodeKind = 'agent' | 'supervisor' | 'orchestrator' | 'sentinel'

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
  /** True for back-edges (worker → orchestrator) in iterative loops. */
  loop?: boolean
}

export type GraphRunnableKind = 'agent' | 'supervisor' | 'orchestrator' | 'workflow'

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
  /** 첫 사용자 메시지 — title 이 사용자에 의해 rename 되어도 보존됨. preview tooltip 용. */
  first_message: string
  created_at: number
  updated_at: number
  message_count: number
}

export interface ThreadDetail extends ThreadSummary {
  messages: ReplayedMessage[]
}

export interface AuthRequiredPayload {
  message: string
  redirect: string
  missing?: Array<{ service: string; label: string }>
}

export interface ReplayedMessage {
  role: 'user' | 'assistant'
  content: string
  agent: string | null
  /** assistant only — backend 가 pre-flight 차단 시 마커로 넣은 페이로드. */
  auth_required?: AuthRequiredPayload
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
  /** Backend pre-flight 가 인증 누락으로 차단했을 때의 카드용 페이로드. */
  authRequired?: AuthRequiredPayload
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
  | { type: 'run'; data: string }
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

export type MCPTransport = 'stdio' | 'sse' | 'streamable_http'

export interface MCPServer {
  name: string
  transport: MCPTransport
  description: string | null
  available: boolean
  error: string | null
  command: string | null
  args: string[] | null
  url: string | null
  tools: MCPTool[]
  consumers: string[]
  source?: CatalogSource
}

export interface MCPCatalog {
  servers: MCPServer[]
}

export type RunStatus = 'running' | 'complete' | 'error' | 'aborted'

export interface RunSummary {
  id: string
  thread_id: string
  agent: string
  user_message: string
  started_at: number
  ended_at: number | null
  duration_ms: number | null
  status: RunStatus
  input_tokens: number
  output_tokens: number
  tool_calls: number
  node_visits: number
  error: string | null
}

export interface RunEvent {
  /** seconds since run start */
  t: number
  /** kind: 'node' | 'tool' | 'tool_done' | 'tokens' | 'agent_step' */
  k: string
  /** node id */
  n?: string
  name?: string
  args?: string
  result?: string
  in?: number
  out?: number
}

export interface RunDetail extends RunSummary {
  events: RunEvent[]
}

export interface KnowledgeBase {
  name: string
  description: string | null
  embedding_model: string
  chunk_chars: number
  chunk_overlap: number
  search_k: number
  documents: number
  chunks: number
  size_bytes: number
  consumers: string[]
}

export interface KnowledgeDocument {
  id: string
  kb_name: string
  filename: string
  size_bytes: number
  uploaded_at: number
  chunk_count: number
}

export interface KnowledgeChunk {
  id: string
  position: number
  content: string
}

export interface KnowledgeSearchResult {
  id: string
  doc_id: string
  filename: string
  position: number
  content: string
  score: number
}

export interface AgentDetail {
  name: string
  kind: AgentKind
  model: string
  temperature: number
  description: string | null
  delegates_to: string[]
  mcp_servers: string[]
  knowledge: string[]
  max_iterations: number | null
  prompt: string
  source?: CatalogSource
}

/** Payload for POST /agents and PUT /agents/{name}. */
export interface AgentUpsert {
  name: string
  kind: AgentKind
  model: string
  temperature: number
  prompt: string
  description: string | null
  delegates_to: string[]
  mcp_servers: string[]
  knowledge: string[]
  max_iterations: number
}

/** Payload for POST /mcp and PUT /mcp/{name}. */
export interface MCPServerUpsert {
  name: string
  transport: MCPTransport
  command: string | null
  args: string[]
  env: Record<string, string>
  url: string | null
  description: string | null
  tool_descriptions: Record<string, string>
}

export interface WorkflowNodeDetail {
  id: string
  agent: string
  label: string
  agent_description: string | null
  agent_model: string | null
}

export interface WorkflowDetailResponse {
  name: string
  description: string | null
  nodes: WorkflowNodeDetail[]
}
