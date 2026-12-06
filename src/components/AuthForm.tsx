"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useTheme } from "@/components/ThemeProvider";
import { WishdeckLogo } from "@/components/WishdeckLogo";
import type { User } from "@/lib/types";

interface AuthFormProps {
  mode: "login" | "register";
  nextPath: string;
  oidcEnabled: boolean;
  oidcProviderName: string | null;
  registrationAllowed: boolean;
  initialError?: string | null;
}

export function AuthForm({
  mode,
  nextPath,
  oidcEnabled,
  oidcProviderName,
  registrationAllowed,
  initialError,
}: AuthFormProps) {
  const router = useRouter();
  const { syncAccountTheme } = useTheme();
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError || "");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body =
        mode === "login"
          ? { identifier, password }
          : { email, username, displayName: displayName || username, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = (await res.json()) as { user?: User; error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }

      if (data.user) {
        syncAccountTheme(data.user.themeMode, data.user.themeAccent);
      }
      router.push(nextPath || "/");
      router.refresh();
    } catch {
      setError("Network error while signing in");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <Navbar user={null} />

      <main className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
          <div className="mb-6 text-center">
            <WishdeckLogo className="mx-auto mb-3 h-12 w-12 drop-shadow-xs" />
            <h1 className="text-2xl font-bold text-fg">
              {mode === "login" ? "Sign in to Wishdeck" : "Create your account"}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {mode === "login"
                ? "Manage your wishlists and saved live lists."
                : "Your first wishlist is ready the moment you join."}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-danger/40 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-fg"
            >
              {error}
            </div>
          )}

          {oidcEnabled && (
            <>
              <a
                href={`/api/auth/oidc/login?next=${encodeURIComponent(nextPath || "/")}`}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-4 py-2.5 text-sm font-semibold text-fg transition hover:bg-border/50"
              >
                Continue with {oidcProviderName || "SSO"}
              </a>
              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs font-medium text-muted">OR</span>
                <div className="h-px flex-1 bg-border" />
              </div>
            </>
          )}

          {mode === "register" && !registrationAllowed ? (
            <p className="rounded-xl bg-surface-2 p-4 text-center text-sm text-muted">
              Self-registration is currently disabled by the administrator.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "login" ? (
                <div>
                  <label
                    htmlFor="auth-identifier"
                    className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                  >
                    Email or Username
                  </label>
                  <input
                    id="auth-identifier"
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-sm text-fg"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                    >
                      Email
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-sm text-fg"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="auth-username"
                        className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                      >
                        Username
                      </label>
                      <input
                        id="auth-username"
                        type="text"
                        required
                        pattern="[a-zA-Z0-9_-]{3,24}"
                        title="3-24 letters, numbers, underscores, or hyphens"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-sm text-fg"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-display"
                        className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                      >
                        Display Name
                      </label>
                      <input
                        id="auth-display"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-sm text-fg"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === "register" ? 8 : 1}
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-sm text-fg"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === "login" ? "Sign In" : "Create Account"}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-muted">
            {mode === "login" ? (
              <>
                New to Wishdeck?{" "}
                <Link
                  href={`/register?next=${encodeURIComponent(nextPath || "/")}`}
                  className="font-semibold text-accent hover:underline"
                >
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link
                  href={`/login?next=${encodeURIComponent(nextPath || "/")}`}
                  className="font-semibold text-accent hover:underline"
                >
                  Sign in
                </Link>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
}
