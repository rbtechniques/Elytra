import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  MoreVertical,
  Trash2,
  Edit,
  X,
  Loader2,
  Brain,
  Heart,
  GitBranch,
  FileText,
  Search,
} from "lucide-react";
import { api } from "../api/client";
import type { MemoryResponse, MemoryCreate, MemoryUpdate } from "../types";
import { cn, timeAgo } from "../lib/utils";

function useDebounce(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

const CATEGORY_ICONS = {
  fact: Brain,
  preference: Heart,
  decision: GitBranch,
  context: FileText,
};

const CATEGORY_LABELS = {
  fact: "Fact",
  preference: "Preference",
  decision: "Decision",
  context: "Context",
};

const CATEGORY_COLORS = {
  fact: "bg-violet/20 text-violet",
  preference: "bg-pink/20 text-pink-400",
  decision: "bg-amber/20 text-amber",
  context: "bg-blue/20 text-blue",
};

export function MemoryPage() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryResponse | null>(null);
  const [formData, setFormData] = useState<MemoryCreate>({ content: "", category: "fact", project_id: undefined });
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebounce(searchQuery, 300);

  const { data: memories, isLoading } = useQuery({
    queryKey: ["memories", debouncedQuery],
    queryFn: () => api.listMemories(undefined, undefined, debouncedQuery || undefined),
  });

  // Create memory mutation
  const createMutation = useMutation({
    mutationFn: (data: MemoryCreate) => api.createMemory(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memories"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setShowCreate(false);
      setFormData({ content: "", category: "fact", project_id: undefined });
    },
    onError: (error) => console.error("Create failed:", error),
  });

  // Update memory mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: MemoryUpdate }) =>
      api.updateMemory(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memories"] });
      setEditingMemory(null);
    },
    onError: (error) => console.error("Update failed:", error),
  });

  // Delete memory mutation
  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteMemory(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memories"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (error) => console.error("Delete failed:", error),
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.content.trim()) return;
    createMutation.mutate(formData);
  };

  const handleUpdateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMemory || !formData.content.trim()) return;
    updateMutation.mutate({ id: editingMemory.id, data: formData });
  };

  const handleEditClick = (memory: MemoryResponse) => {
    setEditingMemory(memory);
    setFormData({
      content: memory.content,
      category: memory.category as "fact" | "preference" | "decision" | "context",
      project_id: memory.project_id ?? undefined,
    });
  };

  const handleDelete = (id: number) => {
    if (confirm("Delete this memory? This action cannot be undone.")) {
      deleteMutation.mutate(id);
    }
  };

  const categories = ["fact", "preference", "decision", "context"] as const;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-2 border-violet/30 border-t-violet rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-ink">AI Memory</h1>
          <p className="text-ink-soft mt-1">Store facts, preferences, and context for grounded responses</p>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memories…"
              className={cn(
                "w-full pl-10 pr-4 py-2.5 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint",
              )}
            />
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium",
              "bg-violet text-white hover:bg-violet-bright transition-colors",
              "shrink-0",
            )}
          >
            <Plus className="w-5 h-5" />
            <span>Add Memory</span>
          </button>
        </div>
      </div>

      {/* Memories list */}
      <div className="flex-1 overflow-auto">
        {memories?.length === 0 ? (
          <EmptyState onCreate={() => setShowCreate(true)} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {memories?.map((memory) => (
              <MemoryCard
                key={memory.id}
                memory={memory}
                onEdit={handleEditClick}
                onDelete={handleDelete}
                isDeleting={deleteMutation.isPending}
              />
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {(showCreate || editingMemory) && (
        <MemoryModal
          isOpen={showCreate || !!editingMemory}
          onClose={() => {
            setShowCreate(false);
            setEditingMemory(null);
            setFormData({ content: "", category: "fact", project_id: undefined });
          }}
          onSubmit={editingMemory ? handleUpdateSubmit : handleCreateSubmit}
          isSubmitting={createMutation.isPending || updateMutation.isPending}
          title={editingMemory ? "Edit Memory" : "Add Memory"}
          formData={formData}
          setFormData={setFormData}
          categories={categories}
        />
      )}
    </div>
  );
}

function MemoryCard({
  memory,
  onEdit,
  onDelete,
  isDeleting,
}: {
  memory: MemoryResponse;
  onEdit: (memory: MemoryResponse) => void;
  onDelete: (id: number) => void;
  isDeleting: boolean;
}) {
  const [showMenu, setShowMenu] = useState(false);
  const Icon = CATEGORY_ICONS[memory.category as keyof typeof CATEGORY_ICONS] || Brain;

  return (
    <div
      className={cn(
        "glass-2 rounded-2xl p-5 border border-line hover:bg-surface-2 transition-colors group relative",
        "flex flex-col h-full",
      )}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-surface-2">
          <Icon className="w-5 h-5" style={{ color: "var(--color-violet)" }} />
        </div>
        <div className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
            className="p-2 rounded-lg hover:bg-surface-2 transition-colors text-ink-faint opacity-0 group-hover:opacity-100"
            aria-label="More options"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
          {showMenu && (
            <div className="absolute right-0 top-full mt-1 glass-2 rounded-xl py-1 min-w-[150px] border border-line shadow-lg z-10">
              <button
                onClick={() => {
                  onEdit(memory);
                  setShowMenu(false);
                }}
                className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2"
              >
                <Edit className="w-4 h-4" />
                Edit
              </button>
              <button
                onClick={() => {
                  onDelete(memory.id);
                  setShowMenu(false);
                }}
                disabled={isDeleting}
                className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-red-400 hover:bg-red-500/10"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex-1">
        <p className="text-ink mb-4 line-clamp-3">{memory.content}</p>
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-line">
        <span
          className={cn(
            "px-2 py-1 rounded-full text-xs font-medium",
            CATEGORY_COLORS[memory.category as keyof typeof CATEGORY_COLORS] || "bg-surface-2 text-ink-faint",
          )}
        >
          {CATEGORY_LABELS[memory.category as keyof typeof CATEGORY_LABELS] || memory.category}
        </span>
        <span className="text-xs text-ink-faint">{timeAgo(memory.created_at)}</span>
      </div>
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-64 text-center px-4">
      <div className="w-16 h-16 rounded-2xl bg-violet/10 flex items-center justify-center mb-6">
        <Brain className="w-8 h-8 text-violet" />
      </div>
      <h2 className="text-xl font-semibold text-ink mb-2">No memories yet</h2>
      <p className="text-ink-soft max-w-sm mb-6">
        Add facts, preferences, decisions, and context that the AI should remember
        across conversations.
      </p>
      <button
        onClick={onCreate}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors"
      >
        <Plus className="w-4 h-4" />
        Add Memory
      </button>
    </div>
  );
}

function MemoryModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  title,
  formData,
  setFormData,
  categories,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
  title: string;
  formData: MemoryCreate;
  setFormData: React.Dispatch<React.SetStateAction<MemoryCreate>>;
  categories: readonly ("fact" | "preference" | "decision" | "context")[];
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="glass-2 rounded-2xl p-6 w-full max-w-md border border-line">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-surface-2 transition-colors text-ink-faint">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="content" className="block text-sm font-medium text-ink mb-1.5">
              Content
            </label>
            <textarea
              id="content"
              value={formData.content}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              rows={5}
              className={cn(
                "w-full px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint resize-none",
              )}
              placeholder="What should the AI remember? (e.g., 'I prefer TypeScript over JavaScript', 'Project deadline is March 15')"
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-ink mb-1.5">Category</label>
            <div className="flex flex-wrap gap-2">
              {categories.map((category) => {
                const Icon = CATEGORY_ICONS[category];
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setFormData({ ...formData, category })}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-xl border-2 transition-all",
                      formData.category === category
                        ? "border-white bg-surface-2 shadow-lg"
                        : "border-transparent hover:bg-surface-2 hover:border-line/50",
                      "text-ink",
                    )}
                    aria-pressed={formData.category === category}
                    disabled={isSubmitting}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="capitalize">{category}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 rounded-xl font-medium glass border border-line text-ink hover:bg-surface-2 transition-colors"
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors disabled:opacity-50"
              disabled={isSubmitting || !formData.content.trim()}
            >
              {isSubmitting ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving…
                </span>
              ) : (
                title
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}