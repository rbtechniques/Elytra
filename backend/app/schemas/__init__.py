"""Pydantic request/response schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# --- Auth ---
class RegisterRequest(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=255)


class LoginRequest(BaseModel):
    # Accepts either the email or the username.
    identifier: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    username: str
    full_name: str | None = None
    is_active: bool
    created_at: datetime


# --- Projects ---
class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    color: str = Field(default="#7C5CFF", pattern=r"^#[0-9A-Fa-f]{6}$")


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    is_archived: bool | None = None


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None = None
    color: str
    is_archived: bool = False
    created_at: datetime
    updated_at: datetime
    document_count: int = 0
    conversation_count: int = 0


class ProjectDuplicateRequest(BaseModel):
    # Optional name for the copy; defaults to "<original> (copy)".
    name: str | None = Field(default=None, min_length=1, max_length=120)


class BulkDeleteRequest(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=200)


class DashboardTrends(BaseModel):
    """Creation counts over a rolling window, for real dashboard trend labels."""

    window_days: int = 7
    new_projects: int = 0
    new_documents: int = 0
    new_conversations: int = 0
    new_memories: int = 0
    total_projects: int = 0
    total_documents: int = 0
    total_conversations: int = 0
    total_memories: int = 0


# --- Documents ---
class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    filename: str
    mime_type: str
    size_bytes: int
    status: str
    chunk_count: int
    project_id: int | None = None
    created_at: datetime
    updated_at: datetime


class DocumentPreview(BaseModel):
    """The first few chunks of a document, for an in-app quick look."""

    document_id: int
    chunks: list[str]
    total_chunks: int


class SearchHit(BaseModel):
    document_id: int
    document_title: str
    chunk_id: int
    snippet: str
    # Full chunk text, fed to the LLM context so answers that sit past the
    # 300-char snippet window are still visible.
    context: str
    page: int | None = None
    score: float


class SearchResponse(BaseModel):
    query: str
    hits: list[SearchHit]


# --- Chat ---
class Citation(BaseModel):
    document_id: int
    document_title: str
    chunk_id: int
    snippet: str
    page: int | None = None


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    conversation_id: int | None = None
    project_id: int | None = None
    # Optional explicit document scope for this question.
    document_ids: list[int] | None = None
    # How many chunks to retrieve into the prompt context (relevance vs. cost).
    top_k: int = Field(default=5, ge=1, le=20)


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: str
    content: str
    citations: list[Citation] = []
    created_at: datetime


class ChatResponse(BaseModel):
    conversation_id: int
    user_message: MessageResponse
    assistant_message: MessageResponse
    citations: list[Citation] = []
    grounded: bool = True


class ConversationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    project_id: int | None = None
    is_pinned: bool = False
    created_at: datetime
    updated_at: datetime
    message_count: int = 0


class ConversationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    is_pinned: bool | None = None


class ConversationExport(BaseModel):
    """A conversation rendered as Markdown, ready to download or copy."""

    conversation_id: int
    title: str
    markdown: str


class ConversationCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    project_id: int | None = None


# --- Memory ---
class MemoryCreate(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    category: str = Field(default="fact", pattern=r"^(fact|preference|decision|context)$")
    project_id: int | None = None


class MemoryUpdate(BaseModel):
    content: str | None = Field(default=None, min_length=1, max_length=4000)
    category: str | None = Field(
        default=None, pattern=r"^(fact|preference|decision|context)$"
    )


class MemoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    content: str
    category: str
    project_id: int | None = None
    created_at: datetime
    updated_at: datetime


# --- Dashboard ---
class DashboardStats(BaseModel):
    total_projects: int
    total_documents: int
    total_conversations: int
    total_memories: int


# --- Usage ---
class UsageBreakdown(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    record_count: int = 0


class UsageDailyPoint(BaseModel):
    """Tokens consumed on a single day, for time-series charts."""

    date: str  # YYYY-MM-DD (UTC)
    prompt_tokens: int
    completion_tokens: int
    record_count: int = 0


class UsageTimeSeries(BaseModel):
    period_days: int
    points: list[UsageDailyPoint]


# --- Activity ---
class ActivityEntry(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    action: str
    detail: str | None = None
    created_at: datetime


# --- API Tokens ---
class ApiTokenCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class ApiTokenResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    prefix: str
    created_at: datetime
    last_used_at: datetime | None = None


class ApiTokenCreated(ApiTokenResponse):
    """Returned once on creation: carries the raw token. Never stored."""

    token: str


# --- Data export ---
class DataExportResponse(BaseModel):
    """Full JSON export of a user's data, for backup or migration."""

    exported_at: datetime
    user: UserResponse
    projects: list[ProjectResponse]
    documents: list[DocumentResponse]
    memories: list[MemoryResponse]
    conversations: list[ConversationSummary]
    messages: list[MessageResponse]


class UsageSummary(BaseModel):
    # The window the period-scoped numbers cover.
    period_days: int
    prompt_tokens: int
    completion_tokens: int
    record_count: int
    # Period-scoped breakdowns (a key with 0 tokens may be absent).
    by_kind: dict[str, UsageBreakdown]
    by_model: dict[str, UsageBreakdown]
    # All-time totals for this user.
    all_time_prompt_tokens: int
    all_time_completion_tokens: int
    all_time_record_count: int
