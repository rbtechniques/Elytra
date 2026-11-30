import { useState, useRef, useCallback, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Send,
  Loader2,
  X,
  ChevronLeft,
  Sparkles,
  MessageSquare,
  Paperclip,
  Plus,
  Copy,
  AlertCircle,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type { ConversationSummary, ChatRequest, Message } from "../types";
import { useAuthStore } from "../stores/auth";
import { cn, timeAgo } from "../lib/utils";

export function WorkspacePage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [input, setInput] = useState("");
  const [isComposing, setIsComposing] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Fetch conversations for sidebar
  const { data: conversations, isLoading: convLoading } = useQuery({
    queryKey: ["conversations", conversationId],
    queryFn: () => api.listConversations(),
  });

  // Fetch messages for current conversation
  const { data: messages, isLoading: msgLoading } = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () => api.getMessages(conversationId ? parseInt(conversationId) : 0),
    enabled: !!conversationId,
  });

  // Send message mutation
  const sendMutation = useMutation({
    mutationFn: (req: ChatRequest) => api.chat(req),
    onSuccess: (response) => {
      // Optimistically append the new messages so the UI updates instantly.
      // The active messages query is keyed by the string conversationId from
      // useParams, so mirror that type here.
      if (conversationId) {
        const key = ["messages", conversationId] as const;
        queryClient.setQueryData<Message[]>(key, (prev) => [
          ...(prev ?? []),
          response.user_message,
          response.assistant_message,
        ]);
        queryClient.invalidateQueries({ queryKey: key });
      } else {
        // New conversation: seed the cache under the key the post-navigate
        // query will use, so it renders immediately without a spinner.
        queryClient.setQueryData<Message[]>(
          ["messages", String(response.conversation_id)],
          [response.user_message, response.assistant_message],
        );
      }
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setInput("");
      if (!conversationId) {
        navigate(`/workspace/${response.conversation_id}`, { replace: true });
      }
    },
    onError: (error: unknown) => {
      console.error("Failed to send message:", error);
      if (error instanceof ApiError) {
        setSendError(error.message);
      } else if (error instanceof Error) {
        setSendError(error.message || "Failed to send message");
      } else {
        setSendError("Failed to send message");
      }
    },
  });

  // Create new conversation mutation
  const createConvMutation = useMutation({
    mutationFn: (title: string) => api.post<ConversationSummary>("/chat/conversations", { title }),
    onSuccess: (conv) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      navigate(`/workspace/${conv.id}`, { replace: true });
      setShowNewChat(false);
    },
  });

  // Delete conversation mutation
  const deleteConvMutation = useMutation({
    mutationFn: (id: number) => api.deleteConversation(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      if (conversationId) {
        navigate("/workspace", { replace: true });
      }
    },
  });

  // Scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, sendMutation.isPending, scrollToBottom]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sendMutation.isPending) return;

    setSendError(null);
    sendMutation.mutate({
      message: input,
      conversation_id: conversationId ? parseInt(conversationId) : undefined,
    });
  };

  const handleNewConversation = () => {
    const title = `Chat ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    createConvMutation.mutate(title);
  };

  const handleDeleteConversation = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm("Delete this conversation?")) {
      deleteConvMutation.mutate(id);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Conversation list sidebar (collapsible on mobile) */}
      <aside className="hidden lg:block w-80 flex flex-col glass border-r border-line">
        <div className="h-16 flex items-center justify-between px-4 border-b border-line">
          <h2 className="font-semibold text-ink">Conversations</h2>
          <button
            onClick={handleNewConversation}
            className="p-2 rounded-lg hover:bg-surface-2 transition-colors text-ink-soft"
            aria-label="New conversation"
          >
            <MessageSquare className="w-5 h-5" />
          </button>
        </div>

        {convLoading ? (
          <div className="flex-1 flex items-center justify-center text-ink-soft">
            <div className="w-6 h-6 border-2 border-violet/30 border-t-violet rounded-full animate-spin" />
          </div>
        ) : conversations?.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-4 text-center">
            <MessageSquare className="w-12 h-12 text-ink-faint/50 mb-3" />
            <p className="text-ink-soft">No conversations yet</p>
            <button
              onClick={handleNewConversation}
              className="mt-4 text-sm text-violet hover:text-violet-bright font-medium"
            >
              Start a new chat
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-2">
            <ul className="space-y-1" role="list">
              {conversations?.map((conv) => (
                <li key={conv.id} className="relative group">
                  <button
                    onClick={() => navigate(`/workspace/${conv.id}`)}
                    className={cn(
                      "w-full text-left px-3 py-2.5 pr-10 rounded-xl transition-all",
                      "hover:bg-surface-2",
                      conversationId === String(conv.id)
                        ? "bg-violet/20 text-violet-bright border border-violet/30"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    <span className="font-medium truncate">{conv.title || "Untitled"}</span>
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-xs text-ink-faint">
                        {conv.message_count} messages
                      </span>
                      <span className="text-xs text-ink-faint">
                        {timeAgo(conv.created_at)}
                      </span>
                    </div>
                  </button>
                  <button
                    onClick={(e) => handleDeleteConversation(conv.id, e)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg hover:bg-surface-2 transition-colors opacity-0 group-hover:opacity-100 text-ink-faint"
                    aria-label="Delete conversation"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>

      {/* Main chat area */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Chat header */}
        <header className="h-16 glass border-b border-line flex items-center px-4 gap-4">
          <button
            className="lg:hidden p-2 rounded-lg hover:bg-surface-2 transition-colors"
            onClick={() => setShowNewChat(true)}
            aria-label="Show conversations"
          >
            <ChevronLeft className="w-5 h-5 text-ink" />
          </button>
          <div className="flex-1">
            {conversationId && conversations ? (
              <>
                <p className="font-medium text-ink truncate">
                  {conversations.find((c) => c.id === parseInt(conversationId))?.title || "Conversation"}
                </p>
                <p className="text-xs text-ink-faint">
                  {conversations.find((c) => c.id === parseInt(conversationId))?.message_count || 0} messages
                </p>
              </>
            ) : (
              <>
                <h1 className="font-semibold text-ink">New Conversation</h1>
                <p className="text-xs text-ink-soft">Start chatting with ELYTRA</p>
              </>
            )}
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6" role="log" aria-live="polite">
          {msgLoading ? (
            <div className="flex items-center justify-center h-full">
              <div className="w-8 h-8 border-2 border-violet/30 border-t-violet rounded-full animate-spin" />
            </div>
          ) : messages?.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-4">
              <div className="w-16 h-16 rounded-2xl bg-violet/10 flex items-center justify-center mb-6">
                <Sparkles className="w-8 h-8 text-violet" />
              </div>
              <h2 className="text-xl font-semibold text-ink mb-2">Start a conversation</h2>
              <p className="text-ink-soft max-w-md mb-6">
                Ask questions, analyze documents, or brainstorm ideas. ELYTRA uses your knowledge
                vault to give grounded, cited answers.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 max-w-md">
                <SuggestionChip
                  label="Summarize my documents"
                  onClick={() => setInput("Summarize all documents in my current project")}
                />
                <SuggestionChip
                  label="Brainstorm ideas"
                  onClick={() => setInput("Help me brainstorm ideas for a new project about...")}
                />
                <SuggestionChip
                  label="Explain a concept"
                  onClick={() => setInput("Explain how RAG works in simple terms")}
                />
                <SuggestionChip
                  label="Write code"
                  onClick={() => setInput("Write a React component for a chat interface")}
                />
              </div>
            </div>
          ) : (
            <>
              {messages?.map((msg) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  userId={user?.id}
                />
              ))}
              {sendMutation.isPending && (
                <MessageBubble
                  message={{
                    id: -1,
                    role: "assistant",
                    content: "",
                    created_at: new Date().toISOString(),
                  } as Message}
                  isStreaming
                />
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Error banner */}
        {sendError && (
          <div className="mx-4 mt-4 p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-200 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="flex-1">{sendError}</span>
            <button
              type="button"
              onClick={() => setSendError(null)}
              className="p-1 rounded-lg hover:bg-red-500/20 transition-colors"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Input area */}
        <form onSubmit={handleSubmit} className="p-4 border-t border-line glass">
          <div className="flex items-end gap-3">
            <button
              type="button"
              className="p-2.5 rounded-xl hover:bg-surface-2 transition-colors text-ink-soft"
              aria-label="Attach file"
            >
              <Paperclip className="w-5 h-5" />
            </button>
            <div className="flex-1 relative">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                }}
                onCompositionStart={() => setIsComposing(true)}
                onCompositionEnd={(e) => {
                  setIsComposing(false);
                  setInput(e.currentTarget.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !isComposing) {
                    e.preventDefault();
                    handleSubmit(e as unknown as React.FormEvent);
                  }
                }}
                placeholder="Message ELYTRA… (Shift+Enter for new line)"
                className={cn(
                  "w-full px-4 py-3 rounded-2xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint resize-none",
                  "min-h-[52px] max-h-[160px]",
                )}
                rows={1}
                disabled={sendMutation.isPending}
              />
            </div>
            <button
              type="submit"
              disabled={!input.trim() || sendMutation.isPending}
              className={cn(
                "p-2.5 rounded-xl transition-colors flex-shrink-0",
                "bg-violet text-white hover:bg-violet-bright",
                "disabled:opacity-50 disabled:cursor-not-allowed",
              )}
              aria-label="Send message"
            >
              {sendMutation.isPending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </div>
          <p className="text-xs text-ink-faint mt-2 text-center">
            ELYTRA can make mistakes. Verify important information.
          </p>
        </form>
      </main>

      {/* Mobile conversation drawer */}
      {showNewChat && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setShowNewChat(false)}
            aria-hidden="true"
          />
          <aside className="w-80 max-w-[85vw] h-full glass flex flex-col border-l border-line">
            <div className="h-16 flex items-center justify-between px-4 border-b border-line">
              <h2 className="font-semibold text-ink">Conversations</h2>
              <button
                onClick={() => setShowNewChat(false)}
                className="p-2 rounded-lg hover:bg-surface-2 transition-colors"
              >
                <X className="w-5 h-5 text-ink" />
              </button>
            </div>
            <button
              onClick={handleNewConversation}
              className="m-4 flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors"
            >
              <Plus className="w-5 h-5" />
              New Conversation
            </button>
            <div className="flex-1 overflow-y-auto p-2">
              {conversations?.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => {
                    navigate(`/workspace/${conv.id}`);
                    setShowNewChat(false);
                  }}
                  className={cn(
                    "w-full text-left px-3 py-2.5 rounded-xl transition-all",
                    "hover:bg-surface-2",
                    conversationId === String(conv.id)
                      ? "bg-violet/20 text-violet-bright border border-violet/30"
                      : "text-ink-soft hover:text-ink",
                  )}
                >
                  <p className="font-medium truncate">{conv.title || "Untitled"}</p>
                  <div className="flex items-center justify-between mt-1 text-xs text-ink-faint">
                    <span>{conv.message_count} messages</span>
                    <span>{timeAgo(conv.created_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function MessageBubble({
  message,
  userId,
  isStreaming,
}: {
  message: Message;
  userId?: number;
  isStreaming?: boolean;
}) {
  const isUser = message.role === "user";

  // Citations come from the message itself (the backend attaches them to
  // assistant messages and persists them in citations_json).
  const citations = message.citations ?? [];

  return (
    <div className={cn("flex gap-3", isUser ? "flex-row-reverse" : "")}>
      <div
        className={cn(
          "w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0",
          isUser
            ? "bg-violet/20 text-violet"
            : "bg-surface-2 text-ink-faint",
        )}
      >
        {isUser ? (
          <span className="text-sm font-semibold">{userId?.toString().slice(-2) || "U"}</span>
        ) : (
          <Sparkles className="w-5 h-5" />
        )}
      </div>
      <div className={cn("flex-1 min-w-0", isUser ? "text-right" : "")}>
        <div
          className={cn(
            "inline-block max-w-[85%] px-4 py-3 rounded-2xl",
            isUser
              ? "bg-violet text-white rounded-tr-none"
              : "bg-surface-2 text-ink rounded-tl-none",
          )}
        >
          <p className="whitespace-pre-wrap break-words">{message.content || (isStreaming ? "▋" : "")}</p>
          {isStreaming && <span className="animate-pulse">▋</span>}
        </div>
        <div className="flex items-center gap-2 mt-1.5">
          <span className="text-xs text-ink-faint">
            {new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
          {!isUser && message.content && (
            <button className="p-1.5 rounded-lg hover:bg-surface-2 transition-colors text-ink-faint" aria-label="Copy message">
              <Copy className="w-4 h-4" />
            </button>
          )}
        </div>
        {citations.length > 0 && !isUser && (
          <div className="mt-3" style={{ maxWidth: "85%" }}>
            <div className="p-3 rounded-xl bg-obsidian/50 border border-line/50">
              <p className="text-xs font-medium text-ink-faint mb-2 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                Sources
              </p>
              <div className="space-y-2">
                {citations.map((citation, idx) => (
                  <div key={idx} className="text-xs text-ink-soft p-2 rounded-lg bg-surface-2 border border-line/50">
                    <p className="font-medium text-ink mb-1">{citation.document_title}</p>
                    <p className="line-clamp-2">{citation.snippet}</p>
                    {citation.page && (
                      <span className="inline-block mt-1 text-xs text-ink-faint">
                        Page {citation.page}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SuggestionChip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="glass border border-line p-3 rounded-xl text-left hover:bg-surface-2 transition-all text-sm text-ink-soft hover:text-ink"
    >
      {label}
    </button>
  );
}