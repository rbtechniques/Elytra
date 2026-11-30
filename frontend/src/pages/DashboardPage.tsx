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
} from "lucide-react";
import { api } from "../api/client";
import type { Project } from "../types";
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
          icon={FolderPlus}
          trend="+12%"
          href="/projects"
        />
        <StatCard
          label="Documents"
          value={stats?.total_documents || 0}
          icon={BookOpen}
          trend="+8%"
          href="/knowledge"
        />
        <StatCard
          label="Conversations"
          value={stats?.total_conversations || 0}
          icon={MessageSquare}
          trend="+23%"
          href="/workspace"
        />
        <StatCard
          label="Memories"
          value={stats?.total_memories || 0}
          icon={Brain}
          trend="+5%"
          href="/memory"
        />
      </div>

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