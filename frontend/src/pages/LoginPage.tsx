import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { Mail, Lock, AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { useAuthStore } from "../stores/auth";
import { cn } from "../lib/utils";

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuthStore();
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ identifier: string; password: string }>({
    defaultValues: { identifier: "", password: "" },
  });

  const onSubmit = async (data: { identifier: string; password: string }) => {
    setError("");
    setIsLoading(true);
    try {
      await login(data.identifier, data.password);
      navigate("/", { replace: true });
    } catch (e: unknown) {
      const err = e as { status?: number; message?: string };
      setError(err.message || "Login failed. Check your credentials.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-md glass-2 rounded-2xl p-8">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-grad mb-2">ELYTRA</h1>
          <p className="text-ink-soft">Welcome back. Sign in to continue.</p>
        </div>

        {error && (
          <div
            className="mb-6 flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <div>
            <label
              htmlFor="identifier"
              className="block text-sm font-medium text-ink mb-1.5"
            >
              Email or Username
            </label>
            <div className="relative">
              <Mail
                className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint"
                aria-hidden="true"
              />
              <input
                {...register("identifier", { required: "Required" })}
                id="identifier"
                type="text"
                autoComplete="username"
                className={cn(
                  "w-full pl-10 pr-4 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint",
                  errors.identifier && "border-red-500/50",
                )}
                placeholder="you@example.com or username"
                disabled={isLoading}
              />
            </div>
            {errors.identifier && (
              <p className="mt-1 text-xs text-red-400">{errors.identifier.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-ink mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock
                className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint"
                aria-hidden="true"
              />
              <input
                {...register("password", { required: "Required" })}
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className={cn(
                  "w-full pl-10 pr-12 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint",
                  errors.password && "border-red-500/50",
                )}
                placeholder="••••••••"
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <EyeOff className="w-5 h-5" />
                ) : (
                  <Eye className="w-5 h-5" />
                )}
              </button>
            </div>
            {errors.password && (
              <p className="mt-1 text-xs text-red-400">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className={cn(
              "w-full py-3 rounded-xl font-semibold text-sm transition-all",
              "bg-violet text-white hover:bg-violet-bright",
              "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:ring-offset-2 focus:ring-offset-obsidian",
              "disabled:opacity-50 disabled:cursor-not-allowed",
            )}
          >
            {isLoading ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                Signing in…
              </span>
            ) : (
              "Sign in"
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-faint">
          Don't have an account?{" "}
          <Link
            to="/register"
            className="text-violet hover:text-violet-bright font-medium"
          >
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}