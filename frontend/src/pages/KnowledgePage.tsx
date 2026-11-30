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
    },
    onError: (error) => {
      console.error("Upload failed:", error);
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
      const files = Array.from(e.dataTransfer.files).filter((file) =>
        ["application/pdf", "text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(file.type)
      );
      if (files.length > 0) {
        setUploadingFiles(files);
        setShowUpload(true);
      }
    }
  };

  const handleUpload = async () => {
    for (const file of uploadingFiles) {
      await uploadMutation.mutateAsync(file);
    }
    setUploadingFiles([]);
    setShowUpload(false);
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

      {/* Upload modal */}
      {showUpload && (
        <UploadModal
          files={uploadingFiles}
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
  onClose,
  onUpload,
  isUploading,
  selectedProject,
}: {
  files: File[];
  onClose: () => void;
  onUpload: () => Promise<void>;
  isUploading: boolean;
  selectedProject: number | "all" | null;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="glass-2 rounded-2xl p-6 w-full max-w-md border border-line">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">Upload Documents</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-surface-2 transition-colors text-ink-faint">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 mb-4 max-h-60 overflow-y-auto">
          {files.map((file, idx) => (
            <div key={idx} className="flex items-center gap-3 p-3 glass rounded-xl border border-line">
              <FileText className="w-6 h-6 text-violet" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-ink truncate">{file.name}</p>
                <p className="text-xs text-ink-faint">{formatBytes(file.size)}</p>
              </div>
            </div>
          ))}
        </div>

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