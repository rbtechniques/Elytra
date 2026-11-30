// Shared types — mirrors backend Pydantic schemas.

export interface User {
  id: number;
  email: string;
  username: string;
  full_name?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface Project {
  id: number;
  name: string;
  description?: string | null;
  color: string;
  created_at: string;
  document_count: number;
  conversation_count: number;
  is_archived?: boolean;
  updated_at?: string;
}

export interface Document {
  id: number;
  title: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  chunk_count: number;
  project_id?: number | null;
  created_at: string;
}

export interface ConversationSummary {
  id: number;
  title: string;
  project_id?: number | null;
  is_pinned?: boolean;
  created_at: string;
  updated_at?: string;
  message_count: number;
}

export interface Message {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  citations?: Citation[];
  created_at: string;
}

export interface Citation {
  document_id: number;
  document_title: string;
  chunk_id: number;
  snippet: string;
  page?: number | null;
}

export interface ChatResponse {
  conversation_id: number;
  user_message: Message;
  assistant_message: Message;
  citations: Citation[];
  grounded: boolean;
}

export interface Memory {
  id: number;
  content: string;
  category: "fact" | "preference" | "decision" | "context";
  project_id?: number | null;
  created_at: string;
  updated_at?: string;
}

export interface SearchHit {
  document_id: number;
  document_title: string;
  chunk_id: number;
  snippet: string;
  context: string;
  page?: number | null;
  score: number;
}

export interface SearchResponse {
  query: string;
  hits: SearchHit[];
}

export interface DocumentResponse {
  id: number;
  title: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  chunk_count: number;
  project_id?: number | null;
  created_at: string;
  updated_at?: string;
}

export interface DocumentPreview {
  document_id: number;
  chunks: string[];
  total_chunks: number;
}

export interface MemoryResponse {
  id: number;
  content: string;
  category: "fact" | "preference" | "decision" | "context";
  project_id?: number | null;
  created_at: string;
  updated_at?: string;
}

export interface MemoryCreate {
  content: string;
  category: "fact" | "preference" | "decision" | "context";
  project_id?: number | undefined;
}

export interface MemoryUpdate {
  content?: string;
  category?: "fact" | "preference" | "decision" | "context";
}

export interface ChatRequest {
  message: string;
  conversation_id?: number;
  project_id?: number;
  document_ids?: number[];
  top_k?: number;
}

export interface ProjectResponse {
  id: number;
  name: string;
  description?: string | null;
  color: string;
  created_at: string;
  document_count: number;
  conversation_count: number;
  is_archived?: boolean;
  updated_at?: string;
}

export interface ProjectDuplicateRequest {
  name?: string;
}

export interface BulkDeleteRequest {
  ids: number[];
}

export interface DashboardTrends {
  window_days: number;
  new_projects: number;
  new_documents: number;
  new_conversations: number;
  new_memories: number;
  total_projects: number;
  total_documents: number;
  total_conversations: number;
  total_memories: number;
}

export interface UsageBreakdown {
  prompt_tokens: number;
  completion_tokens: number;
  record_count: number;
}

export interface UsageDailyPoint {
  date: string;
  prompt_tokens: number;
  completion_tokens: number;
  record_count: number;
}

export interface UsageTimeSeries {
  period_days: number;
  points: UsageDailyPoint[];
}

export interface UsageSummary {
  period_days: number;
  prompt_tokens: number;
  completion_tokens: number;
  record_count: number;
  by_kind: Record<string, UsageBreakdown>;
  by_model: Record<string, UsageBreakdown>;
  all_time_prompt_tokens: number;
  all_time_completion_tokens: number;
  all_time_record_count: number;
}

export interface ActivityEntry {
  id: number;
  action: string;
  detail?: string | null;
  created_at: string;
}

export interface ApiTokenCreate {
  name: string;
}

export interface ApiTokenResponse {
  id: number;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at?: string | null;
}

export interface ApiTokenCreated extends ApiTokenResponse {
  token: string;
}

export interface DataExportResponse {
  exported_at: string;
  user: User;
  projects: ProjectResponse[];
  documents: DocumentResponse[];
  memories: MemoryResponse[];
  conversations: ConversationSummary[];
  messages: MessageResponse[];
}

export interface MessageResponse {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  citations: Citation[];
  created_at: string;
}

export interface ConversationExport {
  conversation_id: number;
  title: string;
  markdown: string;
}

export interface ConversationCreate {
  title: string;
  project_id?: number;
}
