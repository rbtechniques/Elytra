// Minimal fetch-based API client for ELYTRA backend.
// No axios: keeps the dependency tree small.

import type {
  ActivityEntry,
  ApiTokenCreate,
  ApiTokenCreated,
  ApiTokenResponse,
  ChatResponse,
  ConversationSummary,
  ConversationExport,
  DataExportResponse,
  DashboardTrends,
  Document,
  DocumentPreview,
  Memory,
  Message,
  Project,
  TokenResponse,
  UsageSummary,
  UsageTimeSeries,
  User,
} from "../types";

const BASE = "/api/v1";

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken() {
  return authToken;
}

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  // Don't set a default Content-Type on multipart uploads.
  if (!(options.body instanceof FormData) && options.body) {
    headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
  }

  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }

  const res = await fetch(`${BASE}${path}`, { ...options, headers });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    let detail: unknown =
      data?.detail ?? (typeof data === "string" ? data : res.statusText);
    // FastAPI validation errors arrive as an array of {loc, msg} objects —
    // flatten them into readable text instead of "[object Object]".
    if (Array.isArray(detail)) {
      detail = detail
        .map((item) => {
          const err = item as { msg?: string; loc?: Array<string | number> };
          return err?.msg
            ? `${(err.loc ?? []).join(".")}: ${err.msg}`
            : String(item);
        })
        .join("; ");
    } else if (typeof detail === "object" && detail !== null) {
      detail = JSON.stringify(detail);
    }
    throw new ApiError(res.status, String(detail));
  }

  return data as T;
}

export const api = {
  // --- Auth ---
  register: (payload: {
    email: string;
    username: string;
    password: string;
    full_name?: string;
  }) =>
    request<TokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { identifier: string; password: string }) =>
    request<TokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  me: () => request<User>("/auth/me"),

  // --- Projects ---
  listProjects: () => request<Project[]>("/projects"),
  createProject: (payload: {
    name: string;
    description?: string;
    color?: string;
  }) => request<Project>("/projects", { method: "POST", body: JSON.stringify(payload) }),
  getProject: (id: number) => request<Project>(`/projects/${id}`),
  updateProject: (id: number, payload: Partial<Project>) =>
    request<Project>(`/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: number) =>
    request<void>(`/projects/${id}`, { method: "DELETE" }),

  // --- Documents ---
  uploadDocument: (file: File, projectId?: number) => {
    const form = new FormData();
    form.append("file", file);
    if (projectId !== undefined) {
      form.append("project_id", String(projectId));
    }
    return request<Document>(
      `/documents/upload${projectId !== undefined ? `?project_id=${projectId}` : ""}`,
      { method: "POST", body: form },
    );
  },
  listDocuments: (projectId?: number, q?: string, status?: string) => {
    const params = new URLSearchParams();
    if (projectId !== undefined) params.set("project_id", String(projectId));
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    const qs = params.toString();
    return request<Document[]>(`/documents${qs ? `?${qs}` : ""}`);
  },
  getDocument: (id: number) => request<Document>(`/documents/${id}`),
  deleteDocument: (id: number) =>
    request<void>(`/documents/${id}`, { method: "DELETE" }),

  // --- Chat ---
  chat: (payload: {
    message: string;
    conversation_id?: number;
    project_id?: number;
    document_ids?: number[];
  }) =>
    request<ChatResponse>("/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listConversations: (projectId?: number) =>
    request<ConversationSummary[]>(
      `/chat/conversations${projectId !== undefined ? `?project_id=${projectId}` : ""}`,
    ),
  getMessages: (conversationId: number) =>
    request<Message[]>(`/chat/conversations/${conversationId}/messages`),
  deleteConversation: (id: number) =>
    request<void>(`/chat/conversations/${id}`, { method: "DELETE" }),

  // --- Memory ---
  createMemory: (payload: {
    content: string;
    category?: Memory["category"];
    project_id?: number;
  }) => request<Memory>("/memory", { method: "POST", body: JSON.stringify(payload) }),
  updateMemory: (
    id: number,
    payload: { content?: string; category?: Memory["category"] },
  ) =>
    request<Memory>(`/memory/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteMemory: (id: number) =>
    request<void>(`/memory/${id}`, { method: "DELETE" }),

  // --- Settings ---
  getAIProvider: () => request<{ provider: string; api_key: string | null; model: string | null; base_url: string | null }>("/settings/ai-provider"),
  saveAIProvider: (payload: { provider: string; api_key?: string; model?: string; base_url?: string }) =>
    request<{ message: string }>("/settings/ai-provider", { method: "POST", body: JSON.stringify(payload) }),
  testAIProvider: (payload: { provider: string; api_key?: string; model?: string; base_url?: string }) =>
    request<{ success: boolean; message: string }>("/settings/ai-provider/test", { method: "POST", body: JSON.stringify(payload) }),
  updateAccount: (payload: { full_name?: string; email: string }) =>
    request<{ user: { id: number; email: string; username: string; full_name: string | null } }>("/settings/account", { method: "PATCH", body: JSON.stringify(payload) }),
  changePassword: (payload: { current_password: string; new_password: string }) =>
    request<{ message: string }>("/settings/password", { method: "POST", body: JSON.stringify(payload) }),
  deleteAccount: () =>
    request<void>("/settings/account", { method: "DELETE" }),

  // --- Usage ---
  getUsageSummary: (days?: number) =>
    request<UsageSummary>(
      `/usage/summary${days !== undefined ? `?days=${days}` : ""}`,
    ),
  getUsageSeries: (days?: number) =>
    request<UsageTimeSeries>(
      `/usage/series${days !== undefined ? `?days=${days}` : ""}`,
    ),
  exportUsageCsv: async (days?: number) => {
    const qs = days !== undefined ? `?days=${days}` : "";
    const res = await rawFetch(`/usage/export.csv${qs}`);
    return res.text();
  },

  // --- Activity ---
  listActivity: (limit?: number) =>
    request<ActivityEntry[]>(
      `/activity${limit !== undefined ? `?limit=${limit}` : ""}`,
    ),

  // --- API Tokens ---
  createToken: (payload: ApiTokenCreate) =>
    request<ApiTokenCreated>("/tokens", { method: "POST", body: JSON.stringify(payload) }),
  listTokens: () => request<ApiTokenResponse[]>("/tokens"),
  deleteToken: (id: number) =>
    request<void>(`/tokens/${id}`, { method: "DELETE" }),

  // --- Data Operations ---
  exportData: () => request<DataExportResponse>("/settings/export"),
  deleteAllData: () =>
    request<void>("/settings/delete-all-data", { method: "POST" }),

  // --- Projects (extended) ---
  duplicateProject: (id: number, name?: string) =>
    request<Project>(`/projects/${id}/duplicate`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  bulkDeleteProjects: (ids: number[]) =>
    request<void>("/projects/bulk-delete", {
      method: "POST",
      body: JSON.stringify({ ids }),
    }),
  getDashboardTrends: (days?: number) =>
    request<DashboardTrends>(
      `/projects/dashboard/trends${days !== undefined ? `?days=${days}` : ""}`,
    ),

  // --- Documents (extended) ---
  bulkDeleteDocuments: (ids: number[]) =>
    request<{ deleted: number }>("/documents/bulk-delete", {
      method: "POST",
      body: JSON.stringify({ ids }),
    }),
  previewDocument: (id: number) =>
    request<DocumentPreview>(`/documents/${id}/preview`),
  downloadDocument: async (id: number) => {
    const res = await rawFetch(`/documents/${id}/download`);
    return res.blob();
  },
  reindexDocument: (id: number) =>
    request<Document>(`/documents/${id}/reindex`, { method: "POST" }),

  // --- Chat (extended) ---
  updateConversation: (id: number, payload: { title?: string; is_pinned?: boolean }) =>
    request<ConversationSummary>(`/chat/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  exportConversation: (id: number) =>
    request<ConversationExport>(`/chat/conversations/${id}/export`),

  // --- Memory (extended) ---
  listMemories: (projectId?: number, category?: string, query?: string) => {
    const params = new URLSearchParams();
    if (projectId !== undefined) params.set("project_id", String(projectId));
    if (category) params.set("category", category);
    if (query) params.set("q", query);
    const qs = params.toString();
    return request<Memory[]>(`/memory${qs ? `?${qs}` : ""}`);
  },

  // --- Generic HTTP methods (for pages not yet migrated to named methods) ---
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) => request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};

export { ApiError };

// Raw fetch for endpoints that return non-JSON bodies (CSV, binary downloads).
// request() JSON-parses every body, which breaks on these.
async function rawFetch(path: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const data = await res.json();
      detail = data?.detail ?? detail;
      if (Array.isArray(detail)) {
        detail = detail.map((i: { msg?: string }) => i?.msg ?? String(i)).join("; ");
      }
    } catch {
      /* non-JSON error body — keep statusText */
    }
    throw new ApiError(res.status, String(detail));
  }
  return res;
}
