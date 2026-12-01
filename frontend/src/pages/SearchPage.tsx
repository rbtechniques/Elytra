import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Search as SearchIcon,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { Project, SearchHit } from "../types";
import { cn } from "../lib/utils";

function useDebounce<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

function HitCard({ hit }: { hit: SearchHit }) {
  const pct = Math.round(hit.score * 100);
  return (
    <li className="glass-2 rounded-2xl p-4 border border-line">
      <div className="flex items-center gap-2 mb-2">
        <FileText className="w-4 h-4 text-violet-bright shrink-0" aria-hidden="true" />
        <span className="font-medium text-ink truncate flex-1">{hit.document_title}</span>
        {hit.page != null && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs text-ink-faint bg-surface-2">
            p. {hit.page}
          </span>
        )}
        <span
          className="px-2 py-0.5 rounded-full text-xs font-medium bg-violet/10 text-violet"
          title="Similarity score"
        >
          {pct}%
        </span>
      </div>
      <p className="text-sm text-ink-soft whitespace-pre-wrap">
        {hit.context && <span className="text-ink-faint">…{hit.context} </span>}
        <mark className="bg-violet/20 text-ink rounded px-0.5">{hit.snippet}</mark>
        {hit.context && <span className="text-ink-faint"> …</span>}
      </p>
    </li>
  );
}

export function SearchPage() {
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 300);
  const [projectId, setProjectId] = useState<string>("");

  const { data: projects } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api.listProjects(),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["search", debouncedQuery, projectId],
    queryFn: () =>
      api.search(debouncedQuery, {
        projectId: projectId ? Number(projectId) : undefined,
      }),
    enabled: debouncedQuery.length >= 2,
  });

  const hasQuery = debouncedQuery.length >= 2;

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-ink">Search</h2>
        <p className="text-sm text-ink-soft mt-1">
          Find content across all your documents — semantic when AI is configured,
          keyword matching otherwise.
        </p>
      </div>

      {/* Search + project filter */}
      <div className="mb-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-faint" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search documents… (e.g. “deployment steps”)"
            className={cn(
              "w-full pl-9 pr-9 py-2.5 rounded-xl glass border border-line",
              "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
              "text-ink placeholder-ink-faint",
            )}
            aria-label="Search query"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-surface-2 transition-colors text-ink-faint"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="relative sm:w-52">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={cn(
              "w-full pl-4 pr-4 py-2.5 rounded-xl glass border border-line appearance-none",
              "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
              "text-ink",
            )}
            aria-label="Filter by project"
          >
            <option value="">All projects</option>
            {(projects ?? []).map((p: Project) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results */}
      {hasQuery && isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-ink-faint" />
        </div>
      ) : hasQuery && data ? (
        data.hits.length > 0 ? (
          <>
            <p className="text-xs text-ink-faint mb-3">
              {data.hits.length} result{data.hits.length === 1 ? "" : "s"} for “{debouncedQuery}”
            </p>
            <ol className="space-y-3" role="list">
              {data.hits.map((hit) => (
                <HitCard key={hit.chunk_id} hit={hit} />
              ))}
            </ol>
          </>
        ) : (
          <div className="glass-2 rounded-2xl p-10 text-center border border-line">
            <SearchIcon className="w-8 h-8 text-ink-faint mx-auto mb-3" />
            <p className="text-sm text-ink-soft">No matches found.</p>
            <p className="text-xs text-ink-faint mt-1">
              Try different words, or check that you've uploaded documents to this project.
            </p>
          </div>
        )
      ) : (
        <div className="glass-2 rounded-2xl p-10 text-center border border-line">
          <SearchIcon className="w-8 h-8 text-ink-faint mx-auto mb-3" />
          <p className="text-sm text-ink-soft">
            Type at least two characters to search your knowledge vault.
          </p>
        </div>
      )}
    </div>
  );
}
