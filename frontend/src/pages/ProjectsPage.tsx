import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  FolderOpen,
  MessageSquare,
  BookOpen,
  MoreVertical,
  Trash2,
  Edit,
  X,
  Loader2,
  Archive,
  ArchiveRestore,
  Copy,
} from "lucide-react";
import { api } from "../api/client";
import type { ProjectResponse } from "../types";
import { cn, timeAgo } from "../lib/utils";

export function ProjectsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectResponse | null>(null);
  const [formData, setFormData] = useState({ name: "", description: "", color: "#7C5CFF" });
  const [selectedProjects, setSelectedProjects] = useState<Set<number>>(new Set());
  const showNewFromUrl = searchParams.get("new") === "true";

  const { data: projects, isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api.listProjects(),
  });

  // Create project mutation
  const createMutation = useMutation({
    mutationFn: (data: { name: string; description: string; color: string }) =>
      api.createProject(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setShowCreate(false);
      setFormData({ name: "", description: "", color: "#7C5CFF" });
      setSearchParams({}, { replace: true });
    },
    onError: (error) => console.error("Create failed:", error),
  });

  // Update project mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<ProjectResponse> }) =>
      api.updateProject(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setEditingProject(null);
    },
    onError: (error) => console.error("Update failed:", error),
  });

  // Delete project mutation
  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteProject(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (error) => console.error("Delete failed:", error),
  });

  // Archive/restore project mutation
  const archiveMutation = useMutation({
    mutationFn: ({ id, archived }: { id: number; archived: boolean }) =>
      api.updateProject(id, { is_archived: archived }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (error) => console.error("Archive failed:", error),
  });

  // Duplicate project mutation
  const duplicateMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name?: string }) =>
      api.duplicateProject(id, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (error) => console.error("Duplicate failed:", error),
  });

  // Bulk delete projects mutation
  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: number[]) => api.bulkDeleteProjects(ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setSelectedProjects(new Set());
    },
    onError: (error) => console.error("Bulk delete failed:", error),
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return;
    createMutation.mutate(formData);
  };

  const handleUpdateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject || !formData.name.trim()) return;
    updateMutation.mutate({ id: editingProject.id, data: formData });
  };

  const handleEditClick = (project: ProjectResponse) => {
    setEditingProject(project);
    setFormData({
      name: project.name,
      description: project.description || "",
      color: project.color,
    });
  };

  const handleDelete = (id: number) => {
    if (confirm("Delete this project? All conversations and documents will also be removed.")) {
      deleteMutation.mutate(id);
    }
  };

  const handleDuplicate = (project: ProjectResponse) => {
    const name = prompt("Enter name for duplicate:", `${project.name} (copy)`);
    if (name) {
      duplicateMutation.mutate({ id: project.id, name });
    }
  };

  const handleArchiveToggle = (id: number, archived: boolean) => {
    archiveMutation.mutate({ id, archived: !archived });
  };

  const handleSelectToggle = (id: number) => {
    setSelectedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = (projectList: ProjectResponse[]) => {
    if (selectedProjects.size === projectList.length) {
      setSelectedProjects(new Set());
    } else {
      setSelectedProjects(new Set(projectList.map((p) => p.id)));
    }
  };

  const handleBulkDelete = () => {
    if (selectedProjects.size === 0) return;
    if (confirm(`Delete ${selectedProjects.size} project(s)? This cannot be undone.`)) {
      bulkDeleteMutation.mutate(Array.from(selectedProjects));
    }
  };

  const COLORS = [
    "#7C5CFF", // violet
    "#00B4D8", // blue
    "#10B981", // green
    "#F59E0B", // amber
    "#EF4444", // red
    "#EC4899", // pink
    "#8B5CF6", // purple
    "#06B6D4", // cyan
  ];

  // Auto-open create modal if ?new=true
  if (showNewFromUrl && !showCreate) {
    setShowCreate(true);
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-2 border-violet/30 border-t-violet rounded-full animate-spin" />
      </div>
    );
  }

  const activeProjects = projects?.filter((p) => !p.is_archived) || [];
  const archivedProjects = projects?.filter((p) => p.is_archived) || [];

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-ink">Projects</h1>
          <p className="text-ink-soft mt-1">Organize your work into dedicated project spaces</p>
        </div>
        <div className="flex items-center gap-3">
          {selectedProjects.size > 0 && (
            <button
              onClick={handleBulkDelete}
              disabled={bulkDeleteMutation.isPending}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-5 h-5" />
              <span>Delete Selected ({selectedProjects.size})</span>
            </button>
          )}
          <button
            onClick={() => setShowCreate(true)}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium",
              "bg-violet text-white hover:bg-violet-bright transition-colors",
            )}
          >
            <Plus className="w-5 h-5" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {/* Active projects */}
      <section className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">Active Projects</h2>
          <span className="text-sm text-ink-faint">{activeProjects.length} project{activeProjects.length !== 1 ? "s" : ""}</span>
        </div>

        {activeProjects.length === 0 ? (
          <EmptyState onCreate={() => setShowCreate(true)} />
        ) : (
          <>
            <ProjectList
              projects={activeProjects}
              selectedProjects={selectedProjects}
              onSelectToggle={handleSelectToggle}
              onSelectAll={handleSelectAll}
              onEdit={handleEditClick}
              onDelete={handleDelete}
              onDuplicate={handleDuplicate}
              onArchive={handleArchiveToggle}
              isDeleting={deleteMutation.isPending}
            />
          </>
        )}
      </section>

      {/* Archived projects */}
      {archivedProjects.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-ink">Archived</h2>
            <span className="text-sm text-ink-faint">{archivedProjects.length} project{archivedProjects.length !== 1 ? "s" : ""}</span>
          </div>
          <ProjectList
            projects={archivedProjects}
            selectedProjects={selectedProjects}
            onSelectToggle={handleSelectToggle}
            onSelectAll={handleSelectAll}
            onEdit={handleEditClick}
            onDelete={handleDelete}
            onDuplicate={handleDuplicate}
            onArchive={handleArchiveToggle}
            isDeleting={deleteMutation.isPending}
          />
        </section>
      )}

      {/* Create/Edit Modal */}
      {(showCreate || editingProject) && (
        <ProjectModal
          isOpen={showCreate || !!editingProject}
          onClose={() => {
            setShowCreate(false);
            setEditingProject(null);
            setFormData({ name: "", description: "", color: "#7C5CFF" });
            setSearchParams({}, { replace: true });
          }}
          onSubmit={editingProject ? handleUpdateSubmit : handleCreateSubmit}
          isSubmitting={createMutation.isPending || updateMutation.isPending}
          title={editingProject ? "Edit Project" : "Create Project"}
          formData={formData}
          setFormData={setFormData}
          colors={COLORS}
        />
      )}
    </div>
  );
}

function SelectAllCheckbox({
  checked,
  indeterminate,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      className="w-4 h-4 rounded border-line text-violet focus:ring-violet"
    />
  );
}

function ProjectList({
  projects,
  selectedProjects,
  onSelectToggle,
  onSelectAll,
  onEdit,
  onDelete,
  onDuplicate,
  onArchive,
  isDeleting,
}: {
  projects: ProjectResponse[];
  selectedProjects: Set<number>;
  onSelectToggle: (id: number) => void;
  onSelectAll: (projects: ProjectResponse[]) => void;
  onEdit: (project: ProjectResponse) => void;
  onDelete: (id: number) => void;
  onDuplicate: (project: ProjectResponse) => void;
  onArchive: (id: number, archived: boolean) => void;
  isDeleting: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {/* Select all checkbox row (only shown when there are multiple projects) */}
      {projects.length > 1 && (
        <div className="col-span-full sm:col-span-2 lg:col-span-3 glass-2 rounded-2xl p-3 border border-line flex items-center gap-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <SelectAllCheckbox
              checked={selectedProjects.size === projects.length && projects.length > 0}
              indeterminate={selectedProjects.size > 0 && selectedProjects.size < projects.length}
              onChange={() => onSelectAll(projects)}
            />
            <span className="text-sm text-ink-soft">Select all</span>
          </label>
          {selectedProjects.size > 0 && (
            <span className="text-xs text-ink-faint ml-auto">
              {selectedProjects.size} selected
            </span>
          )}
        </div>
      )}

      {projects.map((project) => (
        <ProjectCard
          key={project.id}
          project={project}
          isSelected={selectedProjects.has(project.id)}
          onSelectToggle={() => onSelectToggle(project.id)}
          onEdit={onEdit}
          onDelete={onDelete}
          onDuplicate={onDuplicate}
          onArchive={onArchive}
          isDeleting={isDeleting}
        />
      ))}
    </div>
  );
}

function ProjectCard({
  project,
  isSelected,
  onSelectToggle,
  onEdit,
  onDelete,
  onDuplicate,
  onArchive,
  isDeleting,
}: {
  project: ProjectResponse;
  isSelected: boolean;
  onSelectToggle: () => void;
  onEdit: (project: ProjectResponse) => void;
  onDelete: (id: number) => void;
  onDuplicate: (project: ProjectResponse) => void;
  onArchive: (id: number, archived: boolean) => void;
  isDeleting: boolean;
}) {
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div
      className={cn(
        "glass-2 rounded-2xl p-5 border border-line hover:bg-surface-2 transition-colors group relative flex flex-col h-full",
        isSelected && "ring-2 ring-violet/50 bg-violet/5",
      )}
      style={{ borderLeft: `4px solid ${project.color}` }}
    >
      <div className="flex items-start justify-between mb-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center"
          style={{ background: `color-mix(in srgb, ${project.color} 15%, transparent)` }}
        >
          <FolderOpen className="w-5 h-5" style={{ color: project.color }} />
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
            <div className="absolute right-0 top-full mt-1 glass-2 rounded-xl py-1 min-w-[160px] border border-line shadow-lg z-10">
              <button
                onClick={() => {
                  onEdit(project);
                  setShowMenu(false);
                }}
                className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2"
              >
                <Edit className="w-4 h-4" />
                Edit
              </button>
              <button
                onClick={() => {
                  onDuplicate(project);
                  setShowMenu(false);
                }}
                className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2"
              >
                <Copy className="w-4 h-4" />
                Duplicate
              </button>
              <button
                onClick={() => {
                  onArchive(project.id, project.is_archived || false);
                  setShowMenu(false);
                }}
                className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2"
              >
                {project.is_archived ? (
                  <>
                    <ArchiveRestore className="w-4 h-4" />
                    Restore
                  </>
                ) : (
                  <>
                    <Archive className="w-4 h-4" />
                    Archive
                  </>
                )}
              </button>
              <button
                onClick={() => {
                  onDelete(project.id);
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
        <div className="flex items-start justify-between gap-2">
          <label className="flex items-center gap-2 cursor-pointer flex-1">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={onSelectToggle}
              className="w-4 h-4 rounded border-line text-violet focus:ring-violet"
              aria-label="Select project"
            />
            <h3 className="font-semibold text-ink truncate">{project.name}</h3>
          </label>
        </div>
        {project.description && (
          <p className="text-sm text-ink-faint mb-4 line-clamp-2">{project.description}</p>
        )}
      </div>

      <div className="flex items-center gap-4 text-xs text-ink-faint mb-3">
        <span className="flex items-center gap-1">
          <BookOpen className="w-3.5 h-3.5" />
          {project.document_count} docs
        </span>
        <span className="flex items-center gap-1">
          <MessageSquare className="w-3.5 h-3.5" />
          {project.conversation_count} chats
        </span>
      </div>

      <div className="pt-3 border-t border-line flex items-center justify-between">
        <span className="text-xs text-ink-faint">Updated {timeAgo(project.updated_at || project.created_at)}</span>
        <span
          className="w-3 h-3 rounded-full"
          style={{ background: project.color }}
        />
      </div>
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="glass-2 rounded-2xl p-10 text-center border border-line">
      <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 bg-violet/10 text-violet">
        <FolderOpen className="w-8 h-8" />
      </div>
      <h3 className="text-lg font-semibold text-ink mb-2">No projects yet</h3>
      <p className="text-ink-soft mb-6 max-w-sm mx-auto">
        Create your first project to organize conversations and documents.
      </p>
      <button
        onClick={onCreate}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors"
      >
        <Plus className="w-4 h-4" />
        Create Project
      </button>
    </div>
  );
}

function ProjectModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  title,
  formData,
  setFormData,
  colors,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
  title: string;
  formData: { name: string; description: string; color: string };
  setFormData: React.Dispatch<React.SetStateAction<{ name: string; description: string; color: string }>>;
  colors: string[];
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
            <label htmlFor="name" className="block text-sm font-medium text-ink mb-1.5">
              Project Name
            </label>
            <input
              id="name"
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className={cn(
                "w-full px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint",
              )}
              placeholder="My Project"
              autoFocus
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label htmlFor="description" className="block text-sm font-medium text-ink mb-1.5">
              Description (optional)
            </label>
            <textarea
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              rows={3}
              className={cn(
                "w-full px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint resize-none",
              )}
              placeholder="What's this project about?"
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-ink mb-1.5">Color</label>
            <div className="flex flex-wrap gap-2">
              {colors.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setFormData({ ...formData, color })}
                  className={cn(
                    "w-10 h-10 rounded-xl border-2 transition-all",
                    formData.color === color ? "border-white shadow-lg scale-110" : "border-transparent hover:scale-105",
                  )}
                  style={{ background: color }}
                  aria-label={color}
                  aria-pressed={formData.color === color}
                  disabled={isSubmitting}
                >
                  {formData.color === color && (
                    <span className="w-full h-full flex items-center justify-center">
                      <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </span>
                  )}
                </button>
              ))}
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
              disabled={isSubmitting || !formData.name.trim()}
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