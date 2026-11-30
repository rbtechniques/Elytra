import { useQuery } from "@tanstack/react-query";
import {
  LogIn,
  UserPlus,
  FolderPlus,
  FolderX,
  FilePlus,
  FileX,
  MessageSquarePlus,
  Trash2,
  BrainCircuit,
  KeyRound,
  Download,
  Loader2,
  Activity,
} from "lucide-react";
import { api } from "../api/client";
import type { ActivityEntry } from "../types";
import { timeAgo } from "../lib/utils";

// Map backend action codes to a label + icon so the feed reads naturally.
const ACTION_LABELS: Record<string, { label: string; Icon: typeof LogIn }> = {
  "user.registered": { label: "Account created", Icon: UserPlus },
  "user.logged_in": { label: "Signed in", Icon: LogIn },
  "project.created": { label: "Project created", Icon: FolderPlus },
  "project.updated": { label: "Project updated", Icon: FolderPlus },
  "project.deleted": { label: "Project deleted", Icon: FolderX },
  "projects.deleted": { label: "Projects deleted", Icon: FolderX },
  "project.duplicated": { label: "Project duplicated", Icon: FolderPlus },
  "document.uploaded": { label: "Document uploaded", Icon: FilePlus },
  "document.deleted": { label: "Document deleted", Icon: FileX },
  "documents.deleted": { label: "Documents deleted", Icon: FileX },
  "document.reindexed": { label: "Document reindexed", Icon: FilePlus },
  "conversation.created": { label: "Conversation started", Icon: MessageSquarePlus },
  "conversation.updated": { label: "Conversation updated", Icon: MessageSquarePlus },
  "conversation.exported": { label: "Conversation exported", Icon: Download },
  "conversation.deleted": { label: "Conversation deleted", Icon: Trash2 },
  "memory.created": { label: "Memory saved", Icon: BrainCircuit },
  "memory.updated": { label: "Memory updated", Icon: BrainCircuit },
  "memory.deleted": { label: "Memory deleted", Icon: BrainCircuit },
  "token.created": { label: "API token created", Icon: KeyRound },
  "token.deleted": { label: "API token revoked", Icon: KeyRound },
  "data.deleted": { label: "All data removed", Icon: Trash2 },
};

function describe(entry: ActivityEntry) {
  const match = ACTION_LABELS[entry.action];
  const Icon = match?.Icon ?? Activity;
  const label = match?.label ?? entry.action;
  return { label, Icon, detail: entry.detail ?? "" };
}

export function ActivityPage() {
  const { data: entries, isLoading } = useQuery({
    queryKey: ["activity"],
    queryFn: () => api.listActivity(100),
  });

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-ink">Activity</h2>
        <p className="text-sm text-ink-soft mt-1">
          A recent trail of what happened in your workspace.
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-ink-faint" />
        </div>
      ) : entries && entries.length > 0 ? (
        <ol className="space-y-3" role="list">
          {entries.map((entry) => {
            const { label, Icon, detail } = describe(entry);
            return (
              <li
                key={entry.id}
                className="flex items-start gap-3 glass rounded-xl p-3"
              >
                <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 bg-violet/10">
                  <Icon className="w-4 h-4 text-violet-bright" aria-hidden="true" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-ink">
                    {label}
                    {detail && (
                      <span className="text-ink-soft font-normal"> · {detail}</span>
                    )}
                  </p>
                  <p className="text-xs text-ink-faint mt-0.5">
                    {timeAgo(entry.created_at)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="glass rounded-xl p-10 text-center">
          <Activity className="w-8 h-8 text-ink-faint mx-auto mb-3" />
          <p className="text-sm text-ink-soft">Nothing here yet.</p>
        </div>
      )}
    </div>
  );
}
