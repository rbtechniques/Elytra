import { useState } from "react";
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
} from "lucide-react";
import { api } from "../api/client";
import type { DocumentResponse } from "../types";
import { cn, formatBytes, timeAgo } from "../lib/utils";

export function KnowledgePage() {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProject, setSelectedProject] = useState<number | "all" | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<File[]>([]);
  const [uploadMsg, setUploadMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Fetch documents
  const { data: documents, isLoading } = useQuery({
    queryKey: ["documents", searchQuery, selectedProject],
    queryFn: () => {
      const params = new URLSearchParams();
      if (searchQuery) params.set("q", searchQuery);
      if (selectedProject !== null && selectedProject !== "all") params.set("project_id", String(selectedProject));
      return api.listDocuments(selectedProject !== null && selectedProject !== "all" ? selectedProject : undefined);
    },
  });

  // Upload mutation
  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      return api.uploadDocument(file, selectedProject !== null && selectedProject !== "all" ? selectedProject : undefined);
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

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteDocument(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });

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

  const handleDelete = (id: number) => {
    if (confirm("Delete this document? This action cannot be undone.")) {
      deleteMutation.mutate(id);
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
              placeholder="Search documents by title or content…"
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
        </div>
      </div>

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
                onDelete={handleDelete}
                isDeleting={deleteMutation.isPending}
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
    </div>
  );
}

function DocumentCard({
  document,
  onDelete,
  isDeleting,
}: {
  document: DocumentResponse;
  onDelete: (id: number) => void;
  isDeleting: boolean;
}) {
  const [showMenu, setShowMenu] = useState(false);

  const iconForMime = (mime: string) => {
    if (mime === "application/pdf") return <FileText className="w-10 h-10 text-red-400" />;
    if (mime === "text/plain") return <FileText className="w-10 h-10 text-blue-400" />;
    return <FileText className="w-10 h-10 text-green-400" />;
  };

  return (
    <div className="glass-2 rounded-2xl p-4 border border-line hover:bg-surface-2 transition-colors group relative">
      <div className="flex items-start justify-between mb-3">
        <div className="w-14 h-14 rounded-xl flex items-center justify-center bg-surface-2">
          {iconForMime(document.mime_type)}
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
            <div className="absolute right-0 top-full mt-1 glass-2 rounded-xl py-1 min-w-[140px] border border-line shadow-lg z-10">
              <button
                onClick={() => window.open(`/uploads/${document.filename}`, "_blank")}
                className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2"
              >
                <Eye className="w-4 h-4" />
                View
              </button>
              <button
                onClick={() => window.open(`/uploads/${document.filename}`, "_blank")}
                className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-ink hover:bg-surface-2"
              >
                <Download className="w-4 h-4" />
                Download
              </button>
              <button
                onClick={() => {
                  onDelete(document.id);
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
        <span>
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