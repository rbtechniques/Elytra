import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { Mail, Lock, User, AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { useAuthStore } from "../stores/auth";
import { cn } from "../lib/utils";

export function RegisterPage() {
  const navigate = useNavigate();
  const { register: registerUser } = useAuthStore();
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<{
    email: string;
    username: string;
    password: string;
    confirmPassword: string;
    full_name: string;
  }>({
    defaultValues: { email: "", username: "", password: "", confirmPassword: "", full_name: "" },
  });

  const password = watch("password");

  const onSubmit = async (data: {
    email: string;
    username: string;
    password: string;
    full_name: string;
  }) => {
    setError("");
    setIsLoading(true);
    try {
      await registerUser({ email: data.email, username: data.username, password: data.password, full_name: data.full_name });
      navigate("/", { replace: true });
    } catch (e: unknown) {
      const err = e as { status?: number; message?: string };
      if (err.status === 400) {
        setError("Email or username already registered.");
      } else {
        setError(err.message || "Registration failed. Please try again.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md glass-2 rounded-2xl p-8">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-grad mb-2">ELYTRA</h1>
          <p className="text-ink-soft">Create your account to get started.</p>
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
              htmlFor="full_name"
              className="block text-sm font-medium text-ink mb-1.5"
            >
              Full Name (optional)
            </label>
            <div className="relative">
              <User
                className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint"
                aria-hidden="true"
              />
              <input
                {...register("full_name")}
                id="full_name"
                type="text"
                autoComplete="name"
                className={cn(
                  "w-full pl-10 pr-4 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint",
                )}
                placeholder="Alex Chen"
                disabled={isLoading}
              />
            </div>
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-ink mb-1.5">
              Email
            </label>
            <div className="relative">
              <Mail
                className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint"
                aria-hidden="true"
              />
              <input
                {...register("email", {
                  required: "Required",
                  pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Invalid email" },
                })}
                id="email"
                type="email"
                autoComplete="email"
                className={cn(
                  "w-full pl-10 pr-4 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint",
                  errors.email && "border-red-500/50",
                )}
                placeholder="you@example.com"
                disabled={isLoading}
              />
            </div>
            {errors.email && (
              <p className="mt-1 text-xs text-red-400">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="username" className="block text-sm font-medium text-ink mb-1.5">
              Username
            </label>
            <div className="relative">
              <User
                className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint"
                aria-hidden="true"
              />
              <input
                {...register("username", {
                  required: "Required",
                  minLength: { value: 3, message: "At least 3 characters" },
                  maxLength: { value: 64, message: "Max 64 characters" },
                  pattern: {
                    value: /^[A-Za-z0-9_.-]+$/,
                    message: "Only letters, numbers, _, ., -",
                  },
                })}
                id="username"
                type="text"
                autoComplete="username"
                className={cn(
                  "w-full pl-10 pr-4 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint",
                  errors.username && "border-red-500/50",
                )}
                placeholder="alexchen"
                disabled={isLoading}
              />
            </div>
            {errors.username && (
              <p className="mt-1 text-xs text-red-400">{errors.username.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-ink mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock
                className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint"
                aria-hidden="true"
              />
              <input
                {...register("password", {
                  required: "Required",
                  minLength: { value: 8, message: "At least 8 characters" },
                })}
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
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
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {errors.password && (
              <p className="mt-1 text-xs text-red-400">{errors.password.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-ink mb-1.5">
              Confirm Password
            </label>
            <div className="relative">
              <Lock
                className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-faint"
                aria-hidden="true"
              />
              <input
                {...register("confirmPassword", {
                  required: "Required",
                  validate: (value) => value === password || "Passwords do not match",
                })}
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                className={cn(
                  "w-full pl-10 pr-4 py-3 rounded-xl glass border border-line",
                  "focus:outline-none focus:ring-2 focus:ring-violet/50 focus:border-transparent",
                  "text-ink placeholder-ink-faint",
                  errors.confirmPassword && "border-red-500/50",
                )}
                placeholder="••••••••"
                disabled={isLoading}
              />
            </div>
            {errors.confirmPassword && (
              <p className="mt-1 text-xs text-red-400">{errors.confirmPassword.message}</p>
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
                Creating account…
              </span>
            ) : (
              "Create account"
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-faint">
          Already have an account?{" "}
          <Link
            to="/login"
            className="text-violet hover:text-violet-bright font-medium"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}