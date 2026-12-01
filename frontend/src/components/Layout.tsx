import { useEffect, useState } from "react";
import { Outlet, NavLink, useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  MessageSquare,
  FolderOpen,
  BookOpen,
  Brain,
  Settings,
  LogOut,
  Menu,
  ChevronLeft,
  ChevronRight,
  History,
  Search,
} from "lucide-react";
import { useAuthStore } from "../stores/auth";
import { cn } from "../lib/utils";

const NAV_ITEMS = [
  { path: "/", label: "Home", icon: LayoutDashboard },
  { path: "/workspace", label: "Workspace", icon: MessageSquare },
  { path: "/knowledge", label: "Knowledge", icon: BookOpen },
  { path: "/search", label: "Search", icon: Search },
  { path: "/projects", label: "Projects", icon: FolderOpen },
  { path: "/memory", label: "Memory", icon: Brain },
  { path: "/activity", label: "Activity", icon: History },
  { path: "/settings", label: "Settings", icon: Settings },
] as const;

export function Layout() {
  const { user, logout, refresh } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Refresh user on mount (handles token persistence).
  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-obsidian">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed lg:static z-50 h-full flex flex-col glass transition-all duration-300",
          sidebarCollapsed ? "w-16" : "w-72",
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
        aria-label="Main navigation"
      >
        {/* Header */}
        <div
          className={cn(
            "flex items-center justify-between h-16 px-4 border-b border-line",
            sidebarCollapsed && "justify-center",
          )}
        >
          {!sidebarCollapsed && (
            <NavLink
              to="/"
              className="flex items-center gap-2 text-ink font-semibold text-lg"
              aria-label="ELYTRA Home"
            >
              <span className="text-grad">ELYTRA</span>
            </NavLink>
          )}
          <button
            className={cn(
              "p-2 rounded-lg hover:bg-surface-2 transition-colors",
              sidebarCollapsed && "mx-auto",
            )}
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!sidebarCollapsed}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-5 h-5 text-ink-soft" />
            ) : (
              <ChevronLeft className="w-5 h-5 text-ink-soft" />
            )}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-4 px-3 overflow-y-auto" aria-label="Main navigation">
          <ul className="space-y-1" role="list">
            {NAV_ITEMS.map(({ path, label, icon: Icon }) => {
              const isActive = location.pathname === path ||
                (path !== "/" && location.pathname.startsWith(path + "/"));
              return (
                <li key={path}>
                  <NavLink
                    to={path}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all",
                      "hover:bg-surface-2 hover:text-ink",
                      isActive
                        ? "bg-violet/20 text-violet-bright border border-violet/30"
                        : "text-ink-soft",
                      sidebarCollapsed && "justify-center",
                    )}
                    aria-current={isActive ? "page" : undefined}
                    title={sidebarCollapsed ? label : undefined}
                    onClick={() => setSidebarOpen(false)}
                  >
                    <Icon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                    {!sidebarCollapsed && <span>{label}</span>}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Footer: user info + logout */}
        <div className="p-3 border-t border-line">
          {!sidebarCollapsed && user && (
            <div className="flex items-center gap-3 mb-3">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center text-sm font-semibold text-grad"
                style={{ background: `color-mix(in srgb, var(--color-violet) 15%, transparent)` }}
              >
                {user.full_name
                  ? user.full_name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .toUpperCase()
                  : user.username.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-ink truncate">
                  {user.full_name || user.username}
                </p>
                <p className="text-xs text-ink-faint truncate">{user.email}</p>
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            className={cn(
              "flex items-center gap-3 w-full px-3 py-2 rounded-xl",
              "text-ink-faint hover:text-ink hover:bg-surface-2 transition-colors",
              sidebarCollapsed && "justify-center",
            )}
            title={sidebarCollapsed ? "Log out" : undefined}
          >
            <LogOut className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
            {!sidebarCollapsed && <span>Log out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile menu button */}
      <button
        className="lg:hidden fixed bottom-4 right-4 z-40 glass-2 p-3 rounded-xl glow-violet"
        onClick={() => setSidebarOpen(true)}
        aria-label="Open menu"
        aria-expanded={sidebarOpen}
      >
        <Menu className="w-6 h-6 text-ink" />
      </button>

      {/* Main content */}
      <main className="flex-1 flex flex-col overflow-hidden lg:ml-0">
        <header className="h-16 glass border-b border-line flex items-center px-6 lg:px-8">
          <h1 className="text-lg font-semibold text-ink">
            {NAV_ITEMS.find((i) => location.pathname === i.path || (i.path !== "/" && location.pathname.startsWith(i.path + "/")))?.label || "ELYTRA"}
          </h1>
        </header>
        <div className="flex-1 overflow-auto p-4 lg:p-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

// Need to import useState
