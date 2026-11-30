import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Brain,
  User,
  Loader2,
  CheckCircle,
  AlertCircle,
  Eye,
  EyeOff,
  Trash2,
  Moon,
  Sun,
  Monitor,
  Download,
  BarChart3,
  Key,
  Copy,
  Check,
  Shield,
  RotateCcw,
} from "lucide-react";
import { api } from "../api/client";
import { useAuthStore } from "../stores/auth";
import { cn, timeAgo } from "../lib/utils";
import type { UsageSummary, ApiTokenResponse, ApiTokenCreated } from "../types";

const PROVIDERS = [
  { id: "none", name: "Local (No Provider)", description: "Offline deterministic responses for development", free: true },
  { id: "openai", name: "OpenAI", description: "GPT-4o, GPT-4o-mini, etc.", free: false },
  { id: "anthropic", name: "Anthropic", description: "Claude 3.5 Sonnet, Haiku, etc.", free: false },
] as const;

type ProviderId = (typeof PROVIDERS)[number]["id"];

interface ProviderConfig {
  provider: ProviderId;
  api_key?: string;
  model?: string;
  base_url?: string;
}

interface ApiTokenForm {
  name: string;
}

export function SettingsPage() {
  const { user, updateUser } = useAuthStore();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"ai" | "account" | "appearance" | "data" | "tokens">("ai");
  const [providerConfig, setProviderConfig] = useState<ProviderConfig>({ provider: "none" });
  const [showApiKey, setShowApiKey] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [passwordForm, setPasswordForm] = useState({ current: "", new: "", confirm: "" });
  const [accountForm, setAccountForm] = useState({ full_name: user?.full_name || "", email: user?.email || "" });
  const [theme, setTheme] = useState<"light" | "dark" | "system">("system");

  // Data tab state
  const [exportLoading, setExportLoading] = useState(false);
  const [deleteAllDataLoading, setDeleteAllDataLoading] = useState(false);
  const [tokenForm, setTokenForm] = useState<ApiTokenForm>({ name: "" });
  const [newToken, setNewToken] = useState<ApiTokenCreated | null>(null);
  const [copiedTokenId, setCopiedTokenId] = useState<number | null>(null);

  // Fetch current provider config
  const { data: config, isLoading: configLoading } = useQuery({
    queryKey: ["ai-config"],
    queryFn: () => api.getAIProvider(),
  });

  // Fetch usage summary (30-day window)
  const { data: usage, isLoading: usageLoading } = useQuery({
    queryKey: ["usage-summary"],
    queryFn: () => api.getUsageSummary(30),
  });

  // Sync local state from the loaded config (no render-time side effects).
  useEffect(() => {
    if (config && !configLoading) {
      setProviderConfig({
        provider: config.provider as ProviderId,
        api_key: config.api_key || "",
        model: config.model || "",
        base_url: config.base_url || "",
      });
    }
  }, [config, configLoading]);

  // Save AI provider settings
  const saveProviderMutation = useMutation({
    mutationFn: (data: ProviderConfig) => api.saveAIProvider(data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["ai-config"] });
      setSavedMessage(data.message);
      setTimeout(() => setSavedMessage(null), 3000);
    },
    onError: (error: any) => {
      setSavedMessage(error.response?.data?.detail || "Failed to save settings");
    },
  });

  // Test provider connection
  const testProviderMutation = useMutation({
    mutationFn: (data: ProviderConfig) => api.testAIProvider(data),
    onSuccess: (data) => {
      setTestResult({ success: data.success, message: data.message });
    },
    onError: (error: any) => {
      setTestResult({ success: false, message: error.response?.data?.detail || "Test failed" });
    },
  });

  // Update account settings
  const updateAccountMutation = useMutation({
    mutationFn: (data: { full_name: string; email: string }) => api.updateAccount(data),
    onSuccess: (data) => {
      updateUser(data.user);
      setSavedMessage("Account updated successfully");
      setTimeout(() => setSavedMessage(null), 3000);
    },
    onError: (error: any) => {
      setSavedMessage(error.response?.data?.detail || "Failed to update account");
    },
  });

  // Change password
  const changePasswordMutation = useMutation({
    mutationFn: (data: { current_password: string; new_password: string }) => api.changePassword(data),
    onSuccess: () => {
      setSavedMessage("Password changed successfully");
      setTimeout(() => setSavedMessage(null), 3000);
      setPasswordForm({ current: "", new: "", confirm: "" });
    },
    onError: (error: any) => {
      setSavedMessage(error.response?.data?.detail || "Failed to change password");
    },
  });

  // Delete account
  const deleteAccountMutation = useMutation({
    mutationFn: () => api.deleteAccount(),
    onSuccess: () => {
      // Logout handled by auth store
    },
    onError: (error: any) => {
      setSavedMessage(error.response?.data?.detail || "Failed to delete account");
    },
  });

  // Data tab mutations
  const exportDataMutation = useMutation({
    mutationFn: () => api.exportData(),
    onSuccess: (data) => {
      // Trigger download
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `elytra-export-${new Date().toISOString().split("T")[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setSavedMessage("Data exported successfully");
      setTimeout(() => setSavedMessage(null), 3000);
      setExportLoading(false);
    },
    onError: (error: any) => {
      setSavedMessage(error.response?.data?.detail || "Failed to export data");
      setExportLoading(false);
    },
  });

  const deleteAllDataMutation = useMutation({
    mutationFn: () => api.deleteAllData(),
    onSuccess: () => {
      // Account remains (password + AI config) but is empty. Clear cached data.
      queryClient.clear();
      setSavedMessage("All data deleted. Your account is now empty.");
      setTimeout(() => setSavedMessage(null), 5000);
      setDeleteAllDataLoading(false);
    },
    onError: (error: any) => {
      setSavedMessage(error.response?.data?.detail || "Failed to delete all data");
      setDeleteAllDataLoading(false);
    },
  });

  const createTokenMutation = useMutation({
    mutationFn: (data: ApiTokenForm) => api.createToken(data),
    onSuccess: (data) => {
      setNewToken(data);
      queryClient.invalidateQueries({ queryKey: ["api-tokens"] });
      setTokenForm({ name: "" });
      setSavedMessage("API token created — copy it now, it won't be shown again");
      setTimeout(() => setSavedMessage(null), 5000);
    },
    onError: (error: any) => {
      setSavedMessage(error.response?.data?.detail || "Failed to create token");
    },
  });

  const deleteTokenMutation = useMutation({
    mutationFn: (id: number) => api.deleteToken(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["api-tokens"] });
      setSavedMessage("Token revoked");
      setTimeout(() => setSavedMessage(null), 3000);
    },
    onError: (error: any) => {
      setSavedMessage(error.response?.data?.detail || "Failed to revoke token");
    },
  });

  // Handle provider change
  const handleProviderChange = (provider: ProviderId) => {
    setProviderConfig({ provider, api_key: "", model: "", base_url: "" });
    setTestResult(null);
  };

  const currentProvider = PROVIDERS.find((p) => p.id === providerConfig.provider) || PROVIDERS[0];

  const tabs = [
    { id: "ai", label: "AI Provider", icon: Brain },
    { id: "account", label: "Account", icon: User },
    { id: "appearance", label: "Appearance", icon: Monitor },
    { id: "data", label: "Data & Privacy", icon: Trash2 },
    { id: "tokens", label: "API Tokens", icon: Key },
  ];

  // Tab bodies are defined as closures so they can read the state and
  // mutations declared above. Declaring them before the return keeps the
  // JSX `return` block to plain elements only.
  const AITab = () => (
    <div className="space-y-6 max-w-2xl">
      {/* Current Provider */}
      <div className="glass-2 rounded-2xl p-6 border border-line">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">Current Provider</h2>
          <span
            className={cn(
              "px-3 py-1 rounded-full text-xs font-medium",
              currentProvider.free
                ? "bg-green/20 text-green"
                : "bg-violet/20 text-violet",
            )}
          >
            {currentProvider.name}
          </span>
        </div>
        <p className="text-ink-soft text-sm mb-4">{currentProvider.description}</p>

        {providerConfig.provider !== "none" && providerConfig.model && (
          <p className="text-xs text-ink-faint">Model: {providerConfig.model}</p>
        )}
      </div>

      {/* Provider Selection */}
      <div className="glass-2 rounded-2xl p-6 border border-line">
        <h2 className="text-lg font-semibold text-ink mb-4">Select AI Provider</h2>
        <div className="space-y-3">
          {PROVIDERS.map((provider) => (
            <ProviderOption
              key={provider.id}
              provider={provider}
              isSelected={providerConfig.provider === provider.id}
              onSelect={() => handleProviderChange(provider.id)}
            />
          ))}
        </div>
      </div>

      {/* Provider Configuration */}
      {(providerConfig.provider === "openai" || providerConfig.provider === "anthropic") && (
        <div className="glass-2 rounded-2xl p-6 border border-line">
          <h2 className="text-lg font-semibold text-ink mb-4">{currentProvider.name} Configuration</h2>
          <div className="space-y-4">
            <div>
              <label htmlFor="api_key" className="block text-sm font-medium text-ink mb-1.5">
                API Key
              </label>
              <div className="relative">
                <input
                  id="api_key"
                  type={showApiKey ? "text" : "password"}
                  value={providerConfig.api_key}
                  onChange={(e) => setProviderConfig({ ...providerConfig, api_key: e.target.value })}
                  placeholder="Enter your API key"
                  className={cn(
                    "w-full px-4 py-3 rounded-xl glass border border-line pr-12",
                    "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                    "text-ink placeholder-ink-faint",
                  )}
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
                >
                  {showApiKey ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              <p className="text-xs text-ink-faint mt-1">
                Your API key is stored encrypted and never shared.
              </p>
            </div>

            <div>
              <label htmlFor="model" className="block text-sm font-medium text-ink mb-1.5">
                Model
              </label>
              <select
                id="model"
                value={providerConfig.model}
                onChange={(e) => setProviderConfig({ ...providerConfig, model: e.target.value })}
                className={cn(
                  "w-full px-4 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink appearance-none cursor-pointer",
                )}
              >
                {providerConfig.provider === "openai" ? (
                  <>
                    <option value="gpt-4o-mini">GPT-4o Mini (Recommended)</option>
                    <option value="gpt-4o">GPT-4o</option>
                    <option value="gpt-4-turbo">GPT-4 Turbo</option>
                    <option value="gpt-3.5-turbo">GPT-3.5 Turbo</option>
                  </>
                ) : (
                  <>
                    <option value="claude-3-5-haiku-20241022">Claude 3.5 Haiku (Recommended)</option>
                    <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet</option>
                    <option value="claude-3-opus-20240229">Claude 3 Opus</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="base_url" className="block text-sm font-medium text-ink mb-1.5">
                Base URL (Optional)
              </label>
              <input
                id="base_url"
                type="url"
                value={providerConfig.base_url}
                onChange={(e) => setProviderConfig({ ...providerConfig, base_url: e.target.value })}
                placeholder={providerConfig.provider === "openai" ? "https://api.openai.com/v1" : "https://api.anthropic.com"}
                className={cn(
                  "w-full px-4 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint",
                )}
              />
              <p className="text-xs text-ink-faint mt-1">
                Custom endpoint for compatible APIs (e.g., Azure, local proxies)
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-4 border-t border-line">
            <button
              onClick={() => testProviderMutation.mutate(providerConfig)}
              disabled={testProviderMutation.isPending || !providerConfig.api_key}
              className="flex-1 px-4 py-2.5 rounded-xl font-medium glass border border-line text-ink hover:bg-surface-2 transition-colors disabled:opacity-50"
            >
              {testProviderMutation.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Testing…
                </span>
              ) : (
                "Test Connection"
              )}
            </button>
            <button
              onClick={() => saveProviderMutation.mutate(providerConfig)}
              disabled={saveProviderMutation.isPending || !providerConfig.api_key}
              className="flex-1 px-4 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors disabled:opacity-50"
            >
              {saveProviderMutation.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving…
                </span>
              ) : (
                "Save Settings"
              )}
            </button>
          </div>

          {/* Test Result */}
          {testResult && (
            <div
              className={cn(
                "mt-4 p-3 rounded-xl text-sm",
                testResult.success ? "bg-green/10 text-green border border-green/30" : "bg-red/10 text-red border border-red/30",
              )}
            >
              <div className="flex items-center gap-2">
                {testResult.success ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                {testResult.message}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Local Provider Info */}
      {providerConfig.provider === "none" && (
        <div className="glass-2 rounded-2xl p-6 border border-line bg-violet/5">
          <div className="flex items-start gap-3">
            <Brain className="w-6 h-6 text-violet mt-0.5 flex-shrink-0" />
            <div>
              <h3 className="font-medium text-ink">Using Local Provider</h3>
              <p className="text-ink-soft text-sm mt-1">
                The local provider uses deterministic hash-based embeddings for zero-cost development.
                It returns structured responses based on retrieved context without calling external APIs.
                Perfect for testing RAG workflows offline.
              </p>
              <button
                onClick={() => saveProviderMutation.mutate({ provider: "none" })}
                disabled={saveProviderMutation.isPending}
                className="mt-3 px-4 py-2 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors disabled:opacity-50"
              >
                {saveProviderMutation.isPending ? "Saving…" : "Confirm Local Provider"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Usage */}
      <div className="glass-2 rounded-2xl p-6 border border-line">
        <h2 className="text-lg font-semibold text-ink mb-4 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-violet" />
          Usage
        </h2>
        {usageLoading ? (
          <div className="flex items-center gap-2 text-ink-soft text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading usage…
          </div>
        ) : usage ? (
          <UsagePanel usage={usage} />
        ) : (
          <p className="text-sm text-ink-faint">No usage data yet.</p>
        )}
      </div>
    </div>
  );

  const AccountTab = () => (
    <div className="space-y-6 max-w-xl">
      {/* Profile */}
      <div className="glass-2 rounded-2xl p-6 border border-line">
        <h2 className="text-lg font-semibold text-ink mb-4">Profile</h2>
        <div className="space-y-4">
          <div>
            <label htmlFor="full_name" className="block text-sm font-medium text-ink mb-1.5">
              Full Name
            </label>
            <input
              id="full_name"
              type="text"
              value={accountForm.full_name}
              onChange={(e) => setAccountForm({ ...accountForm, full_name: e.target.value })}
              className={cn(
                "w-full px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint",
              )}
              placeholder="Your name"
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-ink mb-1.5">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={accountForm.email}
              onChange={(e) => setAccountForm({ ...accountForm, email: e.target.value })}
              className={cn(
                "w-full px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint",
              )}
              placeholder="your@email.com"
            />
          </div>

          <button
            onClick={() => updateAccountMutation.mutate(accountForm)}
            disabled={updateAccountMutation.isPending}
            className="px-4 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors disabled:opacity-50"
          >
            {updateAccountMutation.isPending ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving…
              </span>
            ) : (
              "Save Changes"
            )}
          </button>
        </div>
      </div>

      {/* Change Password */}
      <div className="glass-2 rounded-2xl p-6 border border-line">
        <h2 className="text-lg font-semibold text-ink mb-4">Change Password</h2>
        <div className="space-y-4">
          <div>
            <label htmlFor="current_password" className="block text-sm font-medium text-ink mb-1.5">
              Current Password
            </label>
            <input
              id="current_password"
              type="password"
              value={passwordForm.current}
              onChange={(e) => setPasswordForm({ ...passwordForm, current: e.target.value })}
              className={cn(
                "w-full px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint",
              )}
            />
          </div>

          <div>
            <label htmlFor="new_password" className="block text-sm font-medium text-ink mb-1.5">
              New Password
            </label>
            <input
              id="new_password"
              type="password"
              value={passwordForm.new}
              onChange={(e) => setPasswordForm({ ...passwordForm, new: e.target.value })}
              className={cn(
                "w-full px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint",
              )}
              minLength={8}
            />
          </div>

          <div>
            <label htmlFor="confirm_password" className="block text-sm font-medium text-ink mb-1.5">
              Confirm New Password
            </label>
            <input
              id="confirm_password"
              type="password"
              value={passwordForm.confirm}
              onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })}
              className={cn(
                "w-full px-4 py-3 rounded-xl glass border border-line",
                "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                "text-ink placeholder-ink-faint",
              )}
            />
          </div>

          <button
            onClick={() => {
              if (passwordForm.new !== passwordForm.confirm) {
                setSavedMessage("Passwords do not match");
                return;
              }
              if (passwordForm.new.length < 8) {
                setSavedMessage("Password must be at least 8 characters");
                return;
              }
              changePasswordMutation.mutate({
                current_password: passwordForm.current,
                new_password: passwordForm.new,
              });
            }}
            disabled={changePasswordMutation.isPending}
            className="px-4 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors disabled:opacity-50"
          >
            {changePasswordMutation.isPending ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Changing…
              </span>
            ) : (
              "Change Password"
            )}
          </button>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="glass-2 rounded-2xl p-6 border border-red-500/30 bg-red-500/5">
        <h2 className="text-lg font-semibold text-red-400 mb-4 flex items-center gap-2">
          <AlertCircle className="w-5 h-5" />
          Danger Zone
        </h2>
        <p className="text-ink-soft text-sm mb-4">
          Permanently delete your account and all associated data. This action cannot be undone.
        </p>
        <button
          onClick={() => {
            if (confirm("Are you sure you want to delete your account? This cannot be undone.")) {
              if (confirm("This will permanently delete all your projects, documents, conversations, and memories. Type 'DELETE' to confirm.")) {
                deleteAccountMutation.mutate();
              }
            }
          }}
          disabled={deleteAccountMutation.isPending}
          className="px-4 py-2.5 rounded-xl font-medium bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30 transition-colors disabled:opacity-50"
        >
          {deleteAccountMutation.isPending ? "Deleting…" : "Delete Account"}
        </button>
      </div>
    </div>
  );

  const AppearanceTab = () => (
    <div className="space-y-6 max-w-xl">
      <div className="glass-2 rounded-2xl p-6 border border-line">
        <h2 className="text-lg font-semibold text-ink mb-4">Theme</h2>
        <p className="text-ink-soft text-sm mb-4">Choose your preferred color scheme.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { id: "dark", label: "Dark", icon: Moon, desc: "Obsidian background" },
            { id: "light", label: "Light", icon: Sun, desc: "Clean light theme" },
            { id: "system", label: "System", icon: Monitor, desc: "Follow OS setting" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTheme(t.id as typeof theme)}
              className={cn(
                "p-4 rounded-xl border-2 transition-all text-left",
                theme === t.id
                  ? "border-violet bg-violet/10"
                  : "border-line hover:border-violet/30 hover:bg-surface-2",
              )}
            >
              <t.icon className={cn("w-5 h-5 mb-2", theme === t.id ? "text-violet" : "text-ink-faint")} />
              <div className="font-medium text-ink">{t.label}</div>
              <div className="text-xs text-ink-faint">{t.desc}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="glass-2 rounded-2xl p-6 border border-line">
        <h2 className="text-lg font-semibold text-ink mb-4">Sidebar</h2>
        <p className="text-ink-soft text-sm mb-4">Configure sidebar behavior.</p>
        <div className="space-y-3">
          <label className="flex items-center justify-between">
            <div>
              <p className="font-medium text-ink">Collapse on mobile</p>
              <p className="text-xs text-ink-faint">Auto-collapse sidebar on screens &lt;768px</p>
            </div>
            <input type="checkbox" defaultChecked className="w-5 h-5 accent-violet" />
          </label>
          <label className="flex items-center justify-between">
            <div>
              <p className="font-medium text-ink">Show project colors</p>
              <p className="text-xs text-ink-faint">Display colored indicators in navigation</p>
            </div>
            <input type="checkbox" defaultChecked className="w-5 h-5 accent-violet" />
          </label>
        </div>
      </div>
    </div>
  );

  const DataTab = () => (
    <div className="space-y-6 max-w-xl">
      <div className="glass-2 rounded-2xl p-6 border border-line">
        <h2 className="text-lg font-semibold text-ink mb-4 flex items-center gap-2">
          <Download className="w-5 h-5 text-violet" />
          Data Export
        </h2>
        <p className="text-ink-soft text-sm mb-4">Download all your data in JSON format including projects, documents, conversations, memories, and settings.</p>
        <button
          onClick={() => {
            setExportLoading(true);
            exportDataMutation.mutate();
          }}
          disabled={exportLoading || exportDataMutation.isPending}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium glass border border-line text-ink hover:bg-surface-2 transition-colors disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          {exportLoading || exportDataMutation.isPending ? (
            <span className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Exporting…
            </span>
          ) : (
            "Export Data"
          )}
        </button>
      </div>

      <div className="glass-2 rounded-2xl p-6 border border-line">
        <h2 className="text-lg font-semibold text-ink mb-4">Notifications</h2>
        <div className="space-y-3">
          <label className="flex items-center justify-between">
            <div>
              <p className="font-medium text-ink">Email notifications</p>
              <p className="text-xs text-ink-faint">Receive updates via email</p>
            </div>
            <input type="checkbox" className="w-5 h-5 accent-violet" />
          </label>
          <label className="flex items-center justify-between">
            <div>
              <p className="font-medium text-ink">In-app notifications</p>
              <p className="text-xs text-ink-faint">Show notification badge in sidebar</p>
            </div>
            <input type="checkbox" defaultChecked className="w-5 h-5 accent-violet" />
          </label>
        </div>
      </div>

      <div className="glass-2 rounded-2xl p-6 border border-red-500/30 bg-red-500/5">
        <h2 className="text-lg font-semibold text-red-400 mb-4 flex items-center gap-2">
          <Trash2 className="w-5 h-5" />
          Delete All Data
        </h2>
        <p className="text-ink-soft text-sm mb-4">
          Permanently delete all your projects, documents, conversations, and memories.
          Your account will remain but will be empty.
        </p>
        <button
          onClick={() => {
            if (confirm("Are you sure you want to delete ALL your data? This cannot be undone.")) {
              if (prompt("Type 'DELETE ALL DATA' to confirm:") === "DELETE ALL DATA") {
                setDeleteAllDataLoading(true);
                deleteAllDataMutation.mutate();
              }
            }
          }}
          disabled={deleteAllDataLoading || deleteAllDataMutation.isPending}
          className="px-4 py-2.5 rounded-xl font-medium bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30 transition-colors disabled:opacity-50"
        >
          {deleteAllDataLoading || deleteAllDataMutation.isPending ? "Deleting…" : "Delete All Data"}
        </button>
      </div>
    </div>
  );

  const TokensTab = () => {
    const { data: tokens, isLoading: tokensLoading } = useQuery({
      queryKey: ["api-tokens"],
      queryFn: () => api.listTokens(),
    });

    return (
      <div className="space-y-6 max-w-2xl">
        {/* Create Token Form */}
        <div className="glass-2 rounded-2xl p-6 border border-line">
          <h2 className="text-lg font-semibold text-ink mb-4 flex items-center gap-2">
            <Key className="w-5 h-5 text-violet" />
            Create API Token
          </h2>
          <p className="text-ink-soft text-sm mb-4">Generate a token for programmatic API access. The token will only be shown once — save it immediately.</p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTokenMutation.mutate(tokenForm);
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="token_name" className="block text-sm font-medium text-ink mb-1.5">
                Token Name
              </label>
              <input
                id="token_name"
                type="text"
                value={tokenForm.name}
                onChange={(e) => setTokenForm({ ...tokenForm, name: e.target.value })}
                placeholder="e.g., CI/CD, External Script, Mobile App"
                className={cn(
                  "w-full px-4 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint",
                )}
                required
              />
            </div>

            <button
              type="submit"
              disabled={createTokenMutation.isPending || !tokenForm.name.trim()}
              className="w-full px-4 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors disabled:opacity-50"
            >
              {createTokenMutation.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Creating…
                </span>
              ) : (
                "Create Token"
              )}
            </button>
          </form>
        </div>

        {/* New Token Display Modal */}
        {newToken && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
            <div className="glass-2 rounded-2xl p-6 w-full max-w-md border border-line">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-ink">Token Created</h2>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-xl glass border border-line bg-surface-2">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs text-ink-faint font-medium">Your API Token</p>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(newToken.token);
                        setCopiedTokenId(newToken.id);
                        setTimeout(() => setCopiedTokenId(null), 2000);
                      }}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors",
                        copiedTokenId === newToken.id
                          ? "bg-green/20 text-green"
                          : "bg-violet/20 text-violet hover:bg-violet/30"
                      )}
                    >
                      {copiedTokenId === newToken.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <code className="text-sm font-mono text-ink break-all select-all">{newToken.token}</code>
                </div>

                <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/5">
                  <p className="text-sm text-red-400 flex items-center gap-2">
                    <Shield className="w-4 h-4 flex-shrink-0" />
                    <strong>Important:</strong> This token will never be shown again. Store it securely.
                  </p>
                </div>

                <div className="text-xs text-ink-faint space-y-1">
                  <p>Name: {newToken.name}</p>
                  <p>Created: {new Date(newToken.created_at).toLocaleString()}</p>
                  <p>Prefix: {newToken.prefix}…</p>
                </div>

                <button
                  onClick={() => setNewToken(null)}
                  className="w-full px-4 py-2.5 rounded-xl font-medium bg-violet text-white hover:bg-violet-bright transition-colors"
                >
                  I've Saved This Token
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Token List */}
        <div className="glass-2 rounded-2xl p-6 border border-line">
          <h2 className="text-lg font-semibold text-ink mb-4 flex items-center gap-2">
            <Key className="w-5 h-5 text-violet" />
            Your API Tokens
          </h2>

          {tokensLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 border-2 border-violet/30 border-t-violet rounded-full animate-spin" />
            </div>
          ) : tokens?.length === 0 ? (
            <div className="text-center py-8 text-ink-faint">
              <Key className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p>No API tokens yet. Create one above to get started.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {tokens?.map((token) => (
                <TokenRow key={token.id} token={token} onDelete={deleteTokenMutation.mutate} isDeleting={deleteTokenMutation.isPending} />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  function TokenRow({ token, onDelete, isDeleting }: { token: ApiTokenResponse; onDelete: (id: number) => void; isDeleting: boolean }) {
    const [showMenu, setShowMenu] = useState(false);

    return (
      <div className="glass rounded-xl p-4 border border-line flex items-center justify-between group relative">
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-violet/10">
            <Key className="w-5 h-5 text-violet" />
          </div>
          <div className="min-w-0">
            <p className="font-medium text-ink truncate">{token.name}</p>
            <div className="flex items-center gap-3 text-xs text-ink-faint mt-0.5">
              <span>Prefix: <code className="font-mono">{token.prefix}…</code></span>
              <span>Created: {timeAgo(token.created_at)}</span>
              {token.last_used_at && <span>Last used: {timeAgo(token.last_used_at)}</span>}
            </div>
          </div>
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
            <RotateCcw className="w-5 h-5" />
          </button>
          {showMenu && (
            <div className="absolute right-0 top-full mt-1 glass-2 rounded-xl py-1 min-w-[150px] border border-line shadow-lg z-10">
              <button
                onClick={() => {
                  if (confirm(`Revoke token "${token.name}"? This cannot be undone.`)) {
                    onDelete(token.id);
                  }
                  setShowMenu(false);
                }}
                disabled={isDeleting}
                className="w-full px-4 py-2 text-left flex items-center gap-2 text-sm text-red-400 hover:bg-red-500/10"
              >
                <Trash2 className="w-4 h-4" />
                Revoke Token
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-ink">Settings</h1>
        <p className="text-ink-soft mt-1">Manage your preferences and configuration</p>
      </div>

      {/* Tabs */}
      <div className="glass-2 rounded-2xl border border-line p-1 mb-6">
        <div className="flex gap-1" role="tablist">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                role="tab"
                aria-selected={isActive}
                className={cn(
                  "flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all",
                  isActive
                    ? "bg-white/10 text-ink shadow-sm"
                    : "text-ink-faint hover:text-ink hover:bg-white/5",
                )}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-auto">
        {activeTab === "ai" && <AITab />}
        {activeTab === "account" && <AccountTab />}
        {activeTab === "appearance" && <AppearanceTab />}
        {activeTab === "data" && <DataTab />}
        {activeTab === "tokens" && <TokensTab />}
      </div>

      {/* Toast notification */}
      {savedMessage && (
        <div className="fixed bottom-4 right-4 glass-2 border border-line px-4 py-3 rounded-xl shadow-lg z-50 flex items-center gap-2 animate-slide-up">
          <CheckCircle className="w-5 h-5 text-green" />
          <span className="text-sm text-ink">{savedMessage}</span>
        </div>
      )}
    </div>
  );
}

function ProviderOption({
  provider,
  isSelected,
  onSelect,
}: {
  provider: (typeof PROVIDERS)[number];
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        "w-full p-4 rounded-xl border-2 transition-all text-left flex items-center gap-4",
        isSelected
          ? "border-violet bg-violet/10"
          : "border-line hover:border-violet/30 hover:bg-surface-2",
      )}
    >
      <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0", isSelected ? "bg-violet/20" : "bg-surface-2")}>
        <Brain className={cn("w-5 h-5", isSelected ? "text-violet" : "text-ink-faint")} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="font-medium text-ink truncate">{provider.name}</h3>
          {provider.free && (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green/20 text-green">Free</span>
          )}
        </div>
        <p className="text-sm text-ink-faint truncate">{provider.description}</p>
      </div>
      {isSelected && (
        <svg className="w-5 h-5 text-violet flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      )}
    </button>
  );
}

function UsagePanel({ usage }: { usage: UsageSummary }) {
  const totalPeriod = usage.prompt_tokens + usage.completion_tokens;
  const totalAllTime = usage.all_time_prompt_tokens + usage.all_time_completion_tokens;

  const kindRows: { label: string; breakdown?: UsageSummary["by_kind"][string]; }[] = [
    { label: "Chat", breakdown: usage.by_kind["chat"] },
    { label: "Embedding", breakdown: usage.by_kind["embedding"] },
  ];

  const modelRows = Object.entries(usage.by_model).map(([model, b]) => ({ model, b }));

  return (
    <div className="space-y-5">
      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3">
        <div className="p-4 rounded-xl glass border border-line">
          <p className="text-xs text-ink-faint mb-1">Tokens · last 30 days</p>
          <p className="text-2xl font-bold text-ink">{totalPeriod.toLocaleString()}</p>
        </div>
        <div className="p-4 rounded-xl glass border border-line">
          <p className="text-xs text-ink-faint mb-1">Tokens · all time</p>
          <p className="text-2xl font-bold text-ink">{totalAllTime.toLocaleString()}</p>
        </div>
      </div>

      {/* By kind */}
      <div>
        <p className="text-sm font-medium text-ink-soft mb-2">By type (last 30 days)</p>
        <div className="space-y-2">
          {kindRows.map(({ label, breakdown }) => (
            <div
              key={label}
              className="flex items-center justify-between px-4 py-3 rounded-xl glass border border-line text-sm"
            >
              <span className="text-ink">{label}</span>
              {breakdown ? (
                <span className="text-ink-faint tabular-nums">
                  {(breakdown.prompt_tokens + breakdown.completion_tokens).toLocaleString()} tokens · {breakdown.record_count} calls
                </span>
              ) : (
                <span className="text-ink-faint">—</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* By model */}
      {modelRows.length > 0 && (
        <div>
          <p className="text-sm font-medium text-ink-soft mb-2">By model (last 30 days)</p>
          <div className="space-y-2">
            {modelRows.map(({ model, b }) => (
              <div
                key={model}
                className="flex items-center justify-between px-4 py-3 rounded-xl glass border border-line text-sm"
              >
                <span className="text-ink font-mono text-xs truncate max-w-[50%]">{model}</span>
                <span className="text-ink-faint tabular-nums">
                  {(b.prompt_tokens + b.completion_tokens).toLocaleString()} tokens · {b.record_count} calls
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
