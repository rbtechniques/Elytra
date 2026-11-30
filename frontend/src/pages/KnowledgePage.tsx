import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Upload,
  FileText,
  Search,
  MoreVertical,
  Trash2,
  Download,
  Eye,
  Loader2,
  X,
  ChevronDown,
  FilePlus,
  Filter,
  RefreshCw,
  CheckSquare,
} from "lucide-react";
import { api } from "../api/client";
import type { DocumentResponse, DocumentPreview } from "../types";
import { cn, formatBytes, timeAgo } from "../lib/utils";

// Small debounce hook — fires onIdle after `ms` without a new value.
function useDebounce(value: string, setDebounced: (v: string) => void, ms: number) {
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms, setDebounced]);
}

export function KnowledgePage() {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "ready" | "processing" | "error">("all");
  const [selectedProject, setSelectedProject] = useState<number | "all" | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<File[]>([]);
  const [uploadMsg, setUploadMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ doc: DocumentResponse; preview: DocumentPreview | null } | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const projectId =
    selectedProject !== null && selectedProject !== "all" ? selectedProject : undefined;

  // Defer the keyword search box by ~300ms so typing doesn't fire a request per keystroke.
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useDebounce(searchQuery, setDebouncedQuery, 300);

  // Fetch documents
  const { data: documents, isLoading } = useQuery({
    queryKey: ["documents", debouncedQuery, projectId, statusFilter],
    queryFn: () =>
      api.listDocuments(
        projectId,
        debouncedQuery || undefined,
        statusFilter !== "all" ? statusFilter : undefined,
      ),
  });

  // Upload mutation
  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      return api.uploadDocument(file, projectId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setUploadMsg({ ok: true, text: "Upload complete — document added to your vault." });
    },
    onError: (error) => {
      console.error("Upload failed:", error);
      setUploadMsg({
        ok: false,
        text: error instanceof Error ? error.message : "Upload failed. Please try again.",
      });
    },
  });

  // Bulk delete mutation
  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: number[]) => api.bulkDeleteDocuments(ids),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setUploadMsg({ ok: true, text: `Deleted ${res.deleted} document${res.deleted !== 1 ? "s" : ""}.` });
      setSelected(new Set());
      setBulkMode(false);
    },
    onError: (error) => {
      setUploadMsg({
        ok: false,
        text: error instanceof Error ? error.message : "Bulk delete failed.",
      });
    },
  });

  // Reindex mutation
  const reindexMutation = useMutation({
    mutationFn: (id: number) => api.reindexDocument(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      setUploadMsg({ ok: true, text: "Document reindexed." });
    },
    onError: (error) => {
      setUploadMsg({
        ok: false,
        text: error instanceof Error ? error.message : "Reindex failed.",
      });
    },
  });

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    if (confirm(`Delete ${ids.length} document${ids.length > 1 ? "s" : ""}? This cannot be undone.`)) {
      bulkDeleteMutation.mutate(ids);
    }
  };

  const handleDownload = async (doc: DocumentResponse) => {
    try {
      const blob = await api.downloadDocument(doc.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setUploadMsg({
        ok: false,
        text: error instanceof Error ? error.message : "Download failed.",
      });
    }
  };

  const handlePreview = async (doc: DocumentResponse) => {
    setPreviewDoc({ doc, preview: null });
    try {
      const preview = await api.previewDocument(doc.id);
      setPreviewDoc({ doc, preview });
    } catch (error) {
      setPreviewDoc(null);
      setUploadMsg({
        ok: false,
        text: error instanceof Error ? error.message : "Preview failed.",
      });
    }
  };

  // Match the backend's allowed extensions (.pdf, .txt, .md, .docx) — the
  // MIME list dropped .md files, which browsers often report as text/markdown.
  const isAllowedFile = (file: File) =>
    [".pdf", ".txt", ".md", ".docx"].some((ext) => file.name.toLowerCase().endsWith(ext));

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
    } else if (e.type === "dragleave") {
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files).filter(isAllowedFile);
      if (files.length > 0) {
        setUploadingFiles(files);
        setShowUpload(true);
      }
    }
  };

  const handleAddFiles = (files: File[]) => {
    const allowed = files.filter(isAllowedFile);
    if (allowed.length > 0) {
      setUploadingFiles((prev) => [...prev, ...allowed]);
    }
    setUploadMsg(null);
  };

  const handleUpload = async () => {
    const failed: string[] = [];
    for (const file of uploadingFiles) {
      try {
        await uploadMutation.mutateAsync(file);
      } catch (error) {
        failed.push(`${file.name}: ${error instanceof Error ? error.message : "upload failed"}`);
      }
    }
    setUploadingFiles([]);
    setShowUpload(false);
    if (failed.length > 0) {
      setUploadMsg({ ok: false, text: `Upload failed — ${failed.join("; ")}` });
    } else if (uploadingFiles.length > 0) {
      setUploadMsg({ ok: true, text: `Uploaded ${uploadingFiles.length} ${uploadingFiles.length > 1 ? "documents" : "document"}.` });
    }
  };

  return (
    <div
      className="h-full flex flex-col"
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-ink">Knowledge Vault</h1>
          <p className="text-ink-soft mt-1">Manage your documents and search your library</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setShowUpload(true)}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium",
              "bg-violet text-white hover:bg-violet-bright transition-colors",
            )}
          >
            <Upload className="w-5 h-5" />
            <span>Upload</span>
          </button>
        </div>
      </div>

      {/* Search and filter */}
      <div className="glass-2 rounded-2xl p-4 mb-6 border border-line">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search documents by title or filename…"
              className={cn(
                "w-full pl-10 pr-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint",
              )}
            />
          </div>
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint" />
            <select
              value={selectedProject ?? "all"}
              onChange={(e) => setSelectedProject(e.target.value === "all" ? "all" : parseInt(e.target.value))}
              className={cn(
                "w-full sm:w-48 pl-10 pr-10 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink appearance-none cursor-pointer",
              )}
            >
              <option value="all">All Projects</option>
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint pointer-events-none" />
          </div>
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "ready" | "processing" | "error")}
              className={cn(
                "w-full sm:w-40 px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink appearance-none cursor-pointer",
              )}
              aria-label="Filter by status"
            >
              <option value="all">All Status</option>
              <option value="ready">Ready</option>
              <option value="processing">Processing</option>
              <option value="error">Error</option>
            </select>
          </div>
          <button
            onClick={() => {
              setBulkMode((v) => !v);
              setSelected(new Set());
            }}
            className={cn(
              "flex items-center gap-2 px-4 py-3 rounded-xl font-medium border transition-colors",
              bulkMode
                ? "bg-violet/20 border-violet/40 text-violet-bright"
                : "glass border-line text-ink-soft hover:bg-surface-2",
            )}
            aria-pressed={bulkMode}
          >
            <CheckSquare className="w-5 h-5" />
            {bulkMode ? "Exit bulk" : "Bulk select"}
          </button>
        </div>
      </div>

      {/* Bulk-delete action bar */}
      {bulkMode && (
        <div
          className={cn(
            "glass-2 rounded-2xl px-4 py-3 mb-4 border flex items-center justify-between gap-3",
            selected.size > 0
              ? "border-violet/40 bg-violet/10"
              : "border-line",
          )}
        >
          <p className="text-sm text-ink-soft">
            {selected.size > 0
              ? `${selected.size} document${selected.size !== 1 ? "s" : ""} selected`
              : "Select documents to delete them in one go."}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setSelected(new Set(documents?.map((d) => d.id) ?? []))}
              className="text-sm text-ink-soft hover:text-ink transition-colors"
              disabled={!documents?.length}
            >
              Select all
            </button>
            <button
              onClick={handleBulkDelete}
              disabled={selected.size === 0 || bulkDeleteMutation.isPending}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-red-500/15 text-red-300 hover:bg-red-500/25 disabled:opacity-40 transition-colors"
            >
              {bulkDeleteMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Documents list */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <div className="w-8 h-8 border-2 border-violet/30 border-t-violet rounded-full animate-spin" />
          </div>
        ) : documents?.length === 0 ? (
          <EmptyState
            onUpload={() => setShowUpload(true)}
            hasProject={!!true}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {documents?.map((doc) => (
              <DocumentCard
                key={doc.id}
                document={doc}
                onDownload={() => handleDownload(doc)}
                onPreview={() => handlePreview(doc)}
                onReindex={() => reindexMutation.mutate(doc.id)}
                isReindexing={reindexMutation.isPending}
                bulkMode={bulkMode}
                selected={selected.has(doc.id)}
                onToggleSelect={() => toggleSelect(doc.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Status message (upload success/failure) */}
      {uploadMsg && (
        <div
          className={cn(
            "rounded-xl px-4 py-3 text-sm mb-4 border",
            uploadMsg.ok
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300",
          )}
        >
          {uploadMsg.text}
          <button
            onClick={() => setUploadMsg(null)}
            className="ml-3 underline underline-offset-2 opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Upload modal */}
      {showUpload && (
        <UploadModal
          files={uploadingFiles}
          onAddFiles={handleAddFiles}
          onRemoveFile={(idx) => setUploadingFiles((prev) => prev.filter((_, i) => i !== idx))}
          onClose={() => {
            setShowUpload(false);
            setUploadingFiles([]);
          }}
          onUpload={handleUpload}
          isUploading={uploadMutation.isPending}
          selectedProject={selectedProject}
        />
      )}

      {/* Preview modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="glass-2 rounded-2xl p-6 w-full max-w-lg border border-line max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-ink truncate pr-4" title={previewDoc.doc.title}>
                {previewDoc.doc.title}
              </h2>
              <button
                onClick={() => setPreviewDoc(null)}
                className="p-2 rounded-lg hover:bg-surface-2 transition-colors text-ink-faint shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {previewDoc.preview === null ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-violet" />
              </div>
            ) : previewDoc.preview.chunks.length === 0 ? (
              <p className="text-sm text-ink-soft py-8 text-center">
                No extractable text in this document yet.
              </p>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-3 pr-2">
                {previewDoc.preview.chunks.slice(0, 20).map((chunk, i) => (
                  <blockquote
                    key={i}
                    className="text-sm text-ink-soft glass rounded-xl p-3 border border-line whitespace-pre-wrap"
                  >
                    {chunk}
                  </blockquote>
                ))}
                {previewDoc.preview.total_chunks > 20 && (
                  <p className="text-xs text-ink-faint text-center py-2">
                    Showing first 20 of {previewDoc.preview.total_chunks} chunks
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DocumentCard({
  document,
  onDownload,
  onPreview,
  onReindex,
  isReindexing,
  bulkMode,
  selected,
  onToggleSelect,
}: {
  document: DocumentResponse;
  onDownload: () => void;
  onPreview: () => void;
  onReindex: () => void;
  isReindexing: boolean;
  bulkMode: boolean;
  selected: boolean;
  onToggleSelect: () => void;
}) {
  const [showMenu, setShowMenu] = useState(false);

  const iconForMime = (mime: string) => {
    if (mime === "application/pdf") return <FileText className="w-10 h-10 text-red-400" />;
    if (mime === "text/plain") return <FileText className="w-10 h-10 text-blue-400" />;
    return <FileText className="w-10 h-10 text-green-400" />;
  };

  const statusColor =
    document.status === "ready"
      ? "text-emerald-400"
      : document.status === "error"
        ? "text-red-400"
        : "text-amber-400";

  return (
    <div
      className={cn(
        "glass-2 rounded-2xl p-4 border transition-colors group relative",
        bulkMode ? "cursor-pointer" : "hover:bg-surface-2",
        bulkMode && selected ? "border-violet/50 bg-violet/10" : "border-line",
      )}
      onClick={bulkMode ? onToggleSelect : undefined}
      role={bulkMode ? "checkbox" : undefined}
      aria-checked={bulkMode ? selected : undefined}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          {bulkMode && (
            <span
              className={cn(
                "w-5 h-5 rounded-md flex items-center justify-center border",
                selected ? "bg-violet border-violet" : "border-line",
              )}
            >
              {selected && <CheckSquare className="w-4 h-4 text-white" />}
            </span>
          )}
          <div className="w-14 h-14 rounded-xl flex items-center justify-center bg-surface-2">
            {iconForMime(document.mime_type)}
          </div>
        </div>
        {!bulkMode && (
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
              <div className="absolute right-0 top-full mt-1 glass-2 rounded-xl py-1 min-w-[140px] border border-line shadow-lg z-10">
                <button
                  onClick={() => {
                    onPreview();
                    setShowMenu(false);
                  }}
                  className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2"
                >
                  <Eye className="w-4 h-4" />
                  Preview
                </button>
                <button
                  onClick={() => {
                    onDownload();
                    setShowMenu(false);
                  }}
                  className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2"
                >
                  <Download className="w-4 h-4" />
                  Download
                </button>
                <button
                  onClick={() => {
                    onReindex();
                    setShowMenu(false);
                  }}
                  disabled={isReindexing}
                  className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2 disabled:opacity-50"
                >
                  <RefreshCw className={cn("w-4 h-4", isReindexing && "animate-spin")} />
                  Reindex
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <h3 className="font-medium text-ink mb-1 truncate" title={document.title}>
        {document.title}
      </h3>
      <p className="text-xs text-ink-faint truncate mb-3" title={document.filename}>
        {document.filename}
      </p>

      <div className="flex items-center justify-between text-xs text-ink-faint mb-3">
        <span>{formatBytes(document.size_bytes)}</span>
        <span>{document.chunk_count} chunks</span>
      </div>

      <div className="flex items-center justify-between">
        <span className={cn("text-xs font-medium", statusColor)}>
          {document.status.charAt(0).toUpperCase() + document.status.slice(1)}
        </span>
        <span className="text-xs text-ink-faint">{timeAgo(document.created_at)}</span>
      </div>
    </div>
  );
}

function EmptyState({ onUpload, hasProject }: { onUpload: () => void; hasProject: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center h-64 text-center px-4">
      <div className="w-16 h-16 rounded-2xl bg-violet/10 flex items-center justify-center mb-6">
        <FilePlus className="w-8 h-8 text-violet" />
      </div>
      <h2 className="text-xl font-semibold text-ink mb-2">
        {hasProject ? "No documents yet" : "Create a project first"}
      </h2>
      <p className="text-ink-soft max-w-sm mb-6">
        {hasProject
          ? "Upload PDFs, text files, or Word documents to build your knowledge vault."
          : "Documents belong to projects. Create a project to start adding documents."}
      </p>
      {hasProject && (
        <button
          onClick={onUpload}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors"
        >
          <Upload className="w-4 h-4" />
          Upload Documents
        </button>
      )}
    </div>
  );
}

function UploadModal({
  files,
  onAddFiles,
  onRemoveFile,
  onClose,
  onUpload,
  isUploading,
  selectedProject,
}: {
  files: File[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
  onClose: () => void;
  onUpload: () => Promise<void>;
  isUploading: boolean;
  selectedProject: number | "all" | null;
}) {
  const [inputKey, setInputKey] = useState(0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="glass-2 rounded-2xl p-6 w-full max-w-md border border-line">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">Upload Documents</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-surface-2 transition-colors text-ink-faint">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* File picker — the modal's primary entry point (drag-drop also works on the page) */}
        <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-5 mb-4 cursor-pointer hover:bg-surface-2/50 transition-colors">
          <Upload className="w-6 h-6 text-violet" />
          <span className="text-sm font-medium text-ink">Browse files</span>
          <span className="text-xs text-ink-faint">PDF, TXT, Markdown, or DOCX — up to 20 MB each</span>
          <input
            key={inputKey}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.docx,application/pdf,text/plain"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files ? Array.from(e.target.files) : [];
              if (picked.length > 0) {
                onAddFiles(picked);
                setInputKey((k) => k + 1); // allow re-picking the same file
              }
            }}
          />
        </label>

        {files.length > 0 && (
          <div className="space-y-3 mb-4 max-h-60 overflow-y-auto">
            {files.map((file, idx) => (
              <div key={`${file.name}-${idx}`} className="flex items-center gap-3 p-3 glass rounded-xl border border-line">
                <FileText className="w-6 h-6 text-violet shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{file.name}</p>
                  <p className="text-xs text-ink-faint">{formatBytes(file.size)}</p>
                </div>
                <button
                  onClick={() => onRemoveFile(idx)}
                  disabled={isUploading}
                  className="p-1.5 rounded-lg hover:bg-surface-2 transition-colors text-ink-faint disabled:opacity-50"
                  aria-label={`Remove ${file.name}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {selectedProject && selectedProject !== "all" && (
          <p className="text-xs text-ink-faint mb-4">
            Will be added to the selected project.
          </p>
        )}

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 rounded-xl font-medium glass border border-line text-ink hover:bg-surface-2 transition-colors"
            disabled={isUploading}
          >
            Cancel
          </button>
          <button
            onClick={onUpload}
            className="flex-1 px-4 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors disabled:opacity-50"
            disabled={isUploading || files.length === 0}
          >
            {isUploading ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Uploading…
              </span>
            ) : (
              `Upload ${files.length} file${files.length > 1 ? "s" : ""}`
            )}
          </button>
        </div>
      </div>
    </div>
  );
}