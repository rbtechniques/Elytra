import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  MessageSquare,
  BookOpen,
  FolderPlus,
  Brain,
  FolderOpen,
  ChevronRight,
  TrendingUp,
  Sparkles,
  BarChart3,
} from "lucide-react";
import { api } from "../api/client";
import type { Project, UsageTimeSeries, UsageDailyPoint } from "../types";
import { cn, timeAgo } from "../lib/utils";
import { useAuthStore } from "../stores/auth";

export function DashboardPage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const { data: projects, isLoading: projectsLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api.listProjects(),
  });

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: () => api.get<{
      total_projects: number;
      total_documents: number;
      total_conversations: number;
      total_memories: number;
    }>("/projects/dashboard/stats"),
  });

  // Real trends data
  const { data: trends } = useQuery({
    queryKey: ["dashboard-trends", 30],
    queryFn: () => api.getDashboardTrends(30),
  });

  // Usage time series for chart
  const { data: usageSeries } = useQuery({
    queryKey: ["usage-series", 30],
    queryFn: () => api.getUsageSeries(30),
  });

  const handleNewProject = () => {
    navigate("/projects?new=true");
  };

  const handleNewChat = () => {
    navigate("/workspace");
  };

  const handleNewDocument = () => {
    navigate("/knowledge?upload=true");
  };

  if (projectsLoading || statsLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="flex flex-col items-center gap-4 text-ink-soft">
          <div className="w-10 h-10 border-3 border-violet/30 border-t-violet rounded-full animate-spin" />
          <p>Loading dashboard…</p>
        </div>
      </div>
    );
  }

  const recentProjects = projects?.slice(0, 4) || [];
  const hasProjects = (projects?.length || 0) > 0;

  return (
    <div className="space-y-6">
      {/* Welcome header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">
            Welcome back, {user?.full_name || user?.username} 👋
          </h1>
          <p className="text-ink-soft mt-1">
            Here&apos;s an overview of your ELYTRA workspace.
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={handleNewChat}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium",
              "bg-violet text-white hover:bg-violet-bright transition-colors",
            )}
          >
            <MessageSquare className="w-5 h-5" />
            <span>New Chat</span>
          </button>
          <button
            onClick={handleNewProject}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium",
              "glass border border-line text-ink hover:bg-surface-2 transition-colors",
            )}
          >
            <Plus className="w-5 h-5" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Projects"
          value={stats?.total_projects || 0}
          trend={trends ? `+${trends.new_projects} this month` : "+12%"}
          icon={FolderPlus}
          href="/projects"
        />
        <StatCard
          label="Documents"
          value={stats?.total_documents || 0}
          trend={trends ? `+${trends.new_documents} this month` : "+8%"}
          icon={BookOpen}
          href="/knowledge"
        />
        <StatCard
          label="Conversations"
          value={stats?.total_conversations || 0}
          trend={trends ? `+${trends.new_conversations} this month` : "+23%"}
          icon={MessageSquare}
          href="/workspace"
        />
        <StatCard
          label="Memories"
          value={stats?.total_memories || 0}
          trend={trends ? `+${trends.new_memories} this month` : "+5%"}
          icon={Brain}
          href="/memory"
        />
      </div>

      {/* Usage Chart */}
      <section aria-label="Usage trends">
        <h2 className="text-lg font-semibold text-ink mb-4 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-violet" />
          AI Usage (Last 30 Days)
        </h2>
        <UsageChart series={usageSeries} />
      </section>

      {/* Quick actions */}
      <section aria-label="Quick actions">
        <h2 className="text-lg font-semibold text-ink mb-4">Quick actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <ActionCard
            icon={MessageSquare}
            iconBg="bg-violet/20"
            title="Start a conversation"
            description="Chat with AI using your knowledge base"
            onClick={handleNewChat}
          >
            <Sparkles className="w-4 h-4" />
          </ActionCard>
          <ActionCard
            icon={BookOpen}
            iconBg="bg-blue/20"
            title="Upload documents"
            description="Add PDFs, text files, or Word docs to your vault"
            onClick={handleNewDocument}
          >
            <Sparkles className="w-4 h-4" />
          </ActionCard>
          <ActionCard
            icon={FolderPlus}
            iconBg="bg-green/20"
            title="Create a project"
            description="Organize work into dedicated project spaces"
            onClick={handleNewProject}
          >
            <Sparkles className="w-4 h-4" />
          </ActionCard>
          <ActionCard
            icon={Brain}
            iconBg="bg-amber/20"
            title="Add a memory"
            description="Store facts AI should remember about you"
            onClick={() => navigate("/memory?new=true")}
          >
            <Sparkles className="w-4 h-4" />
          </ActionCard>
          <ActionCard
            icon={TrendingUp}
            iconBg="bg-pink/20"
            title="Explore settings"
            description="Configure AI providers, appearance, and more"
            onClick={() => navigate("/settings")}
          >
            <Sparkles className="w-4 h-4" />
          </ActionCard>
        </div>
      </section>

      {/* Recent projects */}
      <section aria-label="Recent projects">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">Recent projects</h2>
          {hasProjects && (
            <Link
              to="/projects"
              className="text-sm text-violet hover:text-violet-bright font-medium flex items-center gap-1"
            >
              View all
              <ChevronRight className="w-4 h-4" />
            </Link>
          )}
        </div>

        {hasProjects ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentProjects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={FolderPlus}
            title="No projects yet"
            description="Create your first project to organize conversations and documents."
            actionLabel="Create project"
            onAction={handleNewProject}
          />
        )}
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  trend,
  href,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  trend: string;
  href: string;
}) {
  return (
    <Link to={href} className="glass-2 rounded-2xl p-5 hover:bg-surface-2 transition-colors group">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-ink-faint">{label}</p>
          <p className="text-3xl font-bold text-ink mt-1">{value.toLocaleString()}</p>
        </div>
        <div className={cn(
          "w-12 h-12 rounded-xl flex items-center justify-center",
          "group-hover:scale-110 transition-transform",
          "bg-violet/10 text-violet",
        )}>
          <Icon className="w-6 h-6" />
        </div>
      </div>
      <div className="mt-4 flex items-center gap-1 text-xs text-green-400">
        <TrendingUp className="w-3 h-3" />
        <span>{trend} vs last month</span>
      </div>
    </Link>
  );
}

function ActionCard({
  icon: Icon,
  iconBg,
  title,
  description,
  onClick,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  title: string;
  description: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "glass-2 rounded-2xl p-5 text-left hover:bg-surface-2 transition-all",
        "group border border-transparent hover:border-line",
      )}
    >
      <div className={cn(
        "w-12 h-12 rounded-xl flex items-center justify-center mb-4",
        iconBg,
        "group-hover:scale-110 transition-transform",
      )}>
        <Icon className="w-6 h-6 text-violet" />
      </div>
      <h3 className="font-semibold text-ink mb-1">{title}</h3>
      <p className="text-sm text-ink-faint mb-4">{description}</p>
      <span className="inline-flex items-center gap-1 text-sm font-medium text-violet group-hover:gap-2 transition-all">
        {children}
      </span>
    </button>
  );
}

function ProjectCard({ project }: { project: Project }) {
  return (
    <Link
      to={`/projects/${project.id}`}
      className="glass-2 rounded-2xl p-5 hover:bg-surface-2 transition-colors group border border-line"
    >
      <div className="flex items-start justify-between mb-3">
        <div className={cn(
          "w-10 h-10 rounded-xl flex items-center justify-center",
          "bg-violet/10 text-violet group-hover:bg-violet/20 transition-colors",
        )}>
          <FolderOpen className="w-5 h-5" />
        </div>
      </div>
      <h3 className="font-semibold text-ink mb-1 group-hover:text-violet transition-colors">
        {project.name}
      </h3>
      {project.description && (
        <p className="text-sm text-ink-faint mb-4 line-clamp-2">
          {project.description}
        </p>
      )}
      <div className="flex items-center gap-4 text-xs text-ink-faint">
        <span className="flex items-center gap-1">
          <BookOpen className="w-3.5 h-3.5" />
          {project.document_count || 0} docs
        </span>
        <span className="flex items-center gap-1">
          <MessageSquare className="w-3.5 h-3.5" />
          {project.conversation_count || 0} chats
        </span>
      </div>
      <div className="mt-4 pt-3 border-t border-line flex items-center justify-between">
        <span className="text-xs text-ink-faint">
          Updated {timeAgo(project.created_at)}
        </span>
        <ChevronRight className="w-4 h-4 text-ink-faint group-hover:text-violet transition-colors" />
      </div>
    </Link>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="glass-2 rounded-2xl p-10 text-center border border-line">
      <div className={cn(
        "w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4",
        "bg-violet/10 text-violet",
      )}>
        <Icon className="w-8 h-8" />
      </div>
      <h3 className="text-lg font-semibold text-ink mb-2">{title}</h3>
      <p className="text-ink-soft mb-6 max-w-sm mx-auto">{description}</p>
      <button
        onClick={onAction}
        className={cn(
          "inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium",
          "bg-violet text-white hover:bg-violet-bright transition-colors",
        )}
      >
        <Plus className="w-4 h-4" />
        {actionLabel}
      </button>
    </div>
  );
}

// Usage Chart Component following dataviz skill patterns
function UsageChart({ series }: { series: UsageTimeSeries | undefined }) {
  if (!series?.points?.length) {
    return (
      <div className="glass-2 rounded-2xl p-8 border border-line text-center">
        <p className="text-ink-soft">No usage data available for this period.</p>
      </div>
    );
  }

  const points = series.points;
  const maxTokens = Math.max(...points.map((p) => p.prompt_tokens + p.completion_tokens), 1);
  const width = 600; // Base width for calculations
  const height = 280; // Chart height
  const padding = { top: 20, right: 40, bottom: 40, left: 60 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  // Calculate positions for each point
  const stepX = innerWidth / Math.max(points.length - 1, 1);

  const getX = (i: number) => padding.left + i * stepX;
  const getY = (value: number) => padding.top + innerHeight - (value / maxTokens) * innerHeight;

  // Stacked areas: bottom layer = baseline→total, top band = prompt→total.
  const totalAt = (i: number) => points[i].prompt_tokens + points[i].completion_tokens;

  const totalAreaPath =
    points.map((_, i) => `${i === 0 ? "M" : "L"} ${getX(i)} ${getY(totalAt(i))}`).join(" ") +
    ` L ${getX(points.length - 1)} ${padding.top + innerHeight} L ${padding.left} ${padding.top + innerHeight} Z`;

  const bandPath =
    points.map((p, i) => `${i === 0 ? "M" : "L"} ${getX(i)} ${getY(p.prompt_tokens)}`).join(" ") +
    " " +
    points
      .map((_, i) => `L ${getX(points.length - 1 - i)} ${getY(totalAt(points.length - 1 - i))}`)
      .join(" ") +
    " Z";

  // Y-axis ticks (4 ticks)
  const yTicks = [0, 1, 2, 3].map((i) => {
    const value = Math.round((maxTokens * (3 - i)) / 3);
    const y = padding.top + (innerHeight * i) / 3;
    return { value, y };
  });

  // X-axis ticks (show every nth point to avoid crowding)
  const xTickCount = Math.min(6, points.length);
  const xStep = Math.max(1, Math.floor(points.length / (xTickCount - 1)));
  const xTicks = Array.from({ length: xTickCount }, (_, i) => {
    const idx = Math.min(i * xStep, points.length - 1);
    const date = new Date(points[idx].date);
    return {
      x: getX(idx),
      label: date.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    };
  });

  return (
    <div className="glass-2 rounded-2xl p-6 border border-line" style={{ width: "100%", maxWidth: 700 }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label="AI token usage over time: prompt tokens (bottom) and completion tokens (top)"
      >
        {/* Defs for gradients */}
        <defs>
          <linearGradient id="promptGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.05" />
          </linearGradient>
          <linearGradient id="completionGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.05" />
          </linearGradient>
        </defs>

        {/* Grid lines - horizontal */}
        <g stroke="currentColor" strokeOpacity="0.06" strokeWidth="1">
          {yTicks.map((tick) => (
            <line key={tick.value} x1={padding.left} y1={tick.y} x2={width - padding.right} y2={tick.y} />
          ))}
        </g>

        {/* Y-axis labels */}
        <g fontSize={11} fill="currentColor" fillOpacity="0.5" fontFamily="system-ui, sans-serif" textAnchor="end" dominantBaseline="middle">
          {yTicks.map((tick) => (
            <text key={tick.value} x={padding.left - 8} y={tick.y}>
              {tick.value >= 1000 ? (tick.value / 1000).toFixed(1) + "k" : tick.value.toString()}
            </text>
          ))}
        </g>

        {/* X-axis line */}
        <line
          x1={padding.left}
          y1={padding.top + innerHeight}
          x2={width - padding.right}
          y2={padding.top + innerHeight}
          stroke="currentColor"
          strokeOpacity="0.15"
          strokeWidth="1"
        />

        {/* X-axis ticks and labels */}
        <g fontSize={11} fill="currentColor" fillOpacity="0.5" fontFamily="system-ui, sans-serif" textAnchor="middle" dominantBaseline="hanging">
          {xTicks.map((tick) => (
            <g key={tick.label}>
              <line
                x1={tick.x}
                y1={padding.top + innerHeight}
                x2={tick.x}
                y2={padding.top + innerHeight + 4}
                stroke="currentColor"
                strokeOpacity="0.15"
                strokeWidth="1"
              />
              <text x={tick.x} y={padding.top + innerHeight + 8}>{tick.label}</text>
            </g>
          ))}
        </g>

        {/* Total tokens area (baseline → total) */}
        <path
          d={totalAreaPath}
          fill="url(#promptGradient)"
          stroke="none"
        />

        {/* Completion tokens band (prompt → total) */}
        <path
          d={bandPath}
          fill="url(#completionGradient)"
          stroke="none"
        />

        {/* Hover layer - crosshair and tooltip */}
        <HoverLayer
          points={points}
          getX={getX}
          getY={getY}
          padding={padding}
          innerWidth={innerWidth}
          innerHeight={innerHeight}
          svgWidth={width}
        />
      </svg>

      {/* Legend */}
      <div className="flex items-center justify-center gap-6 mt-4 text-sm">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded" style={{ background: "linear-gradient(180deg, #8b5cf6 0%, #8b5cf633 100%)" }} />
          <span className="text-ink-faint">Prompt tokens</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded" style={{ background: "linear-gradient(180deg, #22d3ee 0%, #22d3ee33 100%)" }} />
          <span className="text-ink-faint">Completion tokens</span>
        </div>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-3 gap-4 mt-4 pt-4 border-t border-line/30 text-center">
        <div>
          <p className="text-2xl font-bold text-ink">
            {points.reduce((sum, p) => sum + p.prompt_tokens, 0).toLocaleString()}
          </p>
          <p className="text-xs text-ink-faint">Prompt tokens</p>
        </div>
        <div>
          <p className="text-2xl font-bold text-ink">
            {points.reduce((sum, p) => sum + p.completion_tokens, 0).toLocaleString()}
          </p>
          <p className="text-xs text-ink-faint">Completion tokens</p>
        </div>
        <div>
          <p className="text-2xl font-bold text-ink">
            {points.reduce((sum, p) => sum + p.prompt_tokens + p.completion_tokens, 0).toLocaleString()}
          </p>
          <p className="text-xs text-ink-faint">Total tokens</p>
        </div>
      </div>
    </div>
  );
}

// Hover interaction layer
function HoverLayer({
  points,
  getX,
  getY,
  padding,
  innerWidth,
  innerHeight,
  svgWidth,
}: {
  points: UsageDailyPoint[];
  getX: (i: number) => number;
  getY: (value: number) => number;
  padding: { top: number; left: number; right: number; bottom: number };
  innerWidth: number;
  innerHeight: number;
  svgWidth: number;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const handleMouseMove = (e: React.MouseEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    // Map screen coords into the SVG viewBox coordinate space (chart scales responsively)
    const x = (e.clientX - rect.left) * (svgWidth / rect.width);

    if (x < padding.left || x > padding.left + innerWidth) {
      setHoverIndex(null);
      return;
    }

    // Find closest point
    let closest = 0;
    let minDist = Infinity;
    points.forEach((_, i) => {
      const px = getX(i);
      const dist = Math.abs(x - px);
      if (dist < minDist) {
        minDist = dist;
        closest = i;
      }
    });
    setHoverIndex(closest);
  };

  const handleMouseLeave = () => setHoverIndex(null);

  const hitRect = (
    <rect
      x={padding.left}
      y={padding.top}
      width={innerWidth}
      height={innerHeight}
      fill="transparent"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    />
  );

  if (hoverIndex === null) return hitRect;

  const point = points[hoverIndex];
  const x = getX(hoverIndex);
  const promptY = getY(point.prompt_tokens);
  const totalY = getY(point.prompt_tokens + point.completion_tokens);
  const date = new Date(point.date).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  // Keep the tooltip inside the chart bounds
  const tooltipX = Math.min(x + 16, svgWidth - 176);
  const tooltipY = Math.max(padding.top, totalY - 110);

  return (
    <>
      {hitRect}
      {/* Crosshair vertical line */}
      <line
        x1={x}
        y1={padding.top}
        x2={x}
        y2={padding.top + innerHeight}
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="1"
        strokeDasharray="4 4"
        pointerEvents="none"
      />

      {/* Prompt token marker (bottom of stack) */}
      <circle
        cx={x}
        cy={promptY}
        r={6}
        fill="#8b5cf6"
        stroke="white"
        strokeWidth={2}
        pointerEvents="none"
      />

      {/* Total token marker (top of stack) */}
      <circle
        cx={x}
        cy={totalY}
        r={6}
        fill="#22d3ee"
        stroke="white"
        strokeWidth={2}
        pointerEvents="none"
      />

      {/* Tooltip */}
      <foreignObject x={tooltipX} y={tooltipY} width={160} height={140} pointerEvents="none">
        <div
          className="rounded-xl p-3 border shadow-lg text-xs"
          style={{
            background: "var(--color-surface, #1a1a2e)",
            borderColor: "var(--color-line, rgba(255,255,255,0.1))",
            fontFamily: "system-ui, sans-serif",
          }}
        >
          <p className="font-semibold mb-2" style={{ color: "var(--color-ink, #fff)" }}>
            {date}
          </p>
          <div className="flex items-center gap-2 mb-1" style={{ color: "var(--color-ink-faint, #888)" }}>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: "#8b5cf6" }} />
            <span>Prompt: {point.prompt_tokens.toLocaleString()}</span>
          </div>
          <div className="flex items-center gap-2 mb-1" style={{ color: "var(--color-ink-faint, #888)" }}>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: "#22d3ee" }} />
            <span>Completion: {point.completion_tokens.toLocaleString()}</span>
          </div>
          <div style={{ color: "var(--color-ink, #fff)" }}>
            Total: <strong>{(point.prompt_tokens + point.completion_tokens).toLocaleString()}</strong>
          </div>
          {point.record_count > 0 && (
            <div className="mt-1" style={{ color: "var(--color-ink-faint, #888)" }}>
              {point.record_count} request{point.record_count !== 1 ? "s" : ""}
            </div>
          )}
        </div>
      </foreignObject>
    </>
  );
}