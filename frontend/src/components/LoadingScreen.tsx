import { Loader2 } from "lucide-react";

export function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-obsidian">
      <div className="flex flex-col items-center gap-4">
        <Loader2 className="w-10 h-10 text-violet animate-spin" />
        <p className="text-ink-soft">Loading ELYTRA…</p>
      </div>
    </div>
  );
}