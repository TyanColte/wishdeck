"use client";

import Link from "next/link";
import { useState } from "react";
import {
  BookmarkPlus,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { ThemeSettingsPicker } from "@/components/ThemeToggle";
import { useToast } from "@/components/ToastProvider";
import type {
  ApiTokenSummary,
  ListOption,
  QuickAddTarget,
  User,
} from "@/lib/types";

interface SettingsClientProps {
  initialUser: User;
  lists: ListOption[];
  initialTokens: ApiTokenSummary[];
  effectiveTarget: QuickAddTarget | null;
}

export function SettingsClient({
  initialUser,
  lists,
  initialTokens,
  effectiveTarget,
}: SettingsClientProps) {
  const { toast } = useToast();
  const [user, setUser] = useState<User>(initialUser);
  const [displayName, setDisplayName] = useState(initialUser.displayName);
  const [defaultListId, setDefaultListId] = useState(
    initialUser.defaultListId || ""
  );
  const [quickAddAuto, setQuickAddAuto] = useState(initialUser.quickAddAuto);
  const [savingQuickAdd, setSavingQuickAdd] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [tokens, setTokens] = useState<ApiTokenSummary[]>(initialTokens);
  const [tokenName, setTokenName] = useState("iPhone Shortcut");
  const [newRawToken, setNewRawToken] = useState("");
  const [creatingToken, setCreatingToken] = useState(false);

  const updateQuickAddSettings = async (patch: {
    defaultListId?: string | null;
    quickAddAuto?: boolean;
  }) => {
    setSavingQuickAdd(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { user?: User; error?: string };
      if (!res.ok || !data.user) {
        setDefaultListId(user.defaultListId || "");
        setQuickAddAuto(user.quickAddAuto);
        toast(data.error || "Could not update quick-add settings", "error");
        return;
      }
      setUser(data.user);
      setDefaultListId(data.user.defaultListId || "");
      setQuickAddAuto(data.user.quickAddAuto);
      toast("Quick-add preferences saved", "success");
    } finally {
      setSavingQuickAdd(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
        }),
      });
      const data = (await res.json()) as { user?: User; error?: string };
      if (!res.ok || !data.user) {
        toast(data.error || "Could not update profile", "error");
        return;
      }
      setUser(data.user);
      toast("Profile saved", "success");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast(data.error || "Could not update password", "error");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      toast("Password updated", "success");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingToken(true);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tokenName.trim() || "Personal Token" }),
      });
      const data = (await res.json()) as {
        token?: ApiTokenSummary;
        rawToken?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.rawToken) {
        toast(data.error || "Failed to create token", "error");
        return;
      }
      setTokens((prev) => [data.token!, ...prev]);
      setNewRawToken(data.rawToken);
      toast("API token created — copy it now", "success");
    } finally {
      setCreatingToken(false);
    }
  };

  const handleRevokeToken = async (id: string) => {
    const res = await fetch(`/api/tokens/${id}`, { method: "DELETE" });
    if (res.ok) {
      setTokens((prev) => prev.filter((t) => t.id !== id));
      toast("Token revoked", "info");
    }
  };

  const pinnedList = defaultListId
    ? lists.find((l) => l.id === defaultListId)
    : undefined;
  const activeSummary = pinnedList
    ? `Pinned to "${pinnedList.title}"`
    : lists.length === 1
      ? `Automatic — "${lists[0].title}" (your only wishlist)`
      : lists.length > 1
        ? `Automatic — "${lists[0].title}" (most recently active)`
        : effectiveTarget
          ? `Automatic — "${effectiveTarget.title}"`
          : `Automatic — "My Wishlist" will be created on your first quick-add`;

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <Navbar user={user} />

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">
            Account &amp; Appearance
          </h1>
          <p className="mt-1 text-sm text-muted">
            Customize theme preferences, Quick-Add defaults, and personal API
            tokens.
          </p>
        </div>

        {/* Appearance */}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <div>
            <h2 className="text-base font-bold text-fg">Appearance</h2>
            <p className="text-xs text-muted">
              Saved to your account so your Light/Dark mode and color theme stay
              consistent across devices.
            </p>
          </div>
          <ThemeSettingsPicker />
        </section>

        {/* Quick-Add & Share Defaults */}
        <section
          id="quick-add"
          className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="inline-flex items-center gap-2 text-base font-bold text-fg">
                <BookmarkPlus className="h-4 w-4 text-accent" />
                Quick-Add &amp; Share Defaults
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Used by the Desktop Bookmarklet, Android Share Sheet, and Apple
                Shortcuts.
              </p>
            </div>
            {savingQuickAdd ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving…
              </span>
            ) : (
              <Link
                href="/tools"
                className="text-xs font-semibold text-accent hover:underline"
              >
                Open Share Tools →
              </Link>
            )}
          </div>

          <div>
            <label
              htmlFor="set-default-list"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Default Wishlist for Quick-Adds
            </label>
            <select
              id="set-default-list"
              value={defaultListId}
              disabled={savingQuickAdd}
              onChange={(e) => {
                const nextVal = e.target.value;
                setDefaultListId(nextVal);
                updateQuickAddSettings({ defaultListId: nextVal || null });
              }}
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-sm text-fg"
            >
              <option value="">
                Automatic (Only list, or most recently active)
              </option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-muted">
              Current target:{" "}
              <span className="font-medium text-fg">{activeSummary}</span>
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
            <input
              type="checkbox"
              checked={quickAddAuto}
              disabled={savingQuickAdd}
              onChange={(e) => {
                const nextVal = e.target.checked;
                setQuickAddAuto(nextVal);
                updateQuickAddSettings({ quickAddAuto: nextVal });
              }}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span className="space-y-0.5">
              <span className="block text-sm font-semibold text-fg">
                Save instantly from Share Sheet &amp; Bookmarklet
              </span>
              <span className="block text-xs text-muted">
                Skip the confirmation form and add links straight to your target
                wishlist so you aren&apos;t pulled away from your shopping app
                or browser tab. You can still Undo or move lists on the quick
                confirmation card.
              </span>
            </span>
          </label>
        </section>

        {/* Profile */}
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <h2 className="mb-4 text-base font-bold text-fg">Profile</h2>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label
                htmlFor="set-display-name"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
              >
                Display Name
              </label>
              <input
                id="set-display-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full max-w-md rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                Signed in as <strong>@{user.username}</strong> ({user.email})
              </span>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-50"
              >
                {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Profile
              </button>
            </div>
          </form>
        </section>

        {/* Password */}
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <h2 className="mb-1 text-base font-bold text-fg">Password</h2>
          <p className="mb-4 text-xs text-muted">
            Update your local sign-in password.
          </p>
          <form
            onSubmit={handleChangePassword}
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              aria-label="Current password"
              className="rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
            />
            <input
              type="password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (8+ chars)"
              aria-label="New password"
              className="rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
            />
            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 px-4 py-2 text-sm font-semibold text-fg hover:bg-border/60"
            >
              {savingPassword && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </button>
          </form>
        </section>

        {/* API Tokens */}
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-bold text-fg">
              <KeyRound className="h-4 w-4 text-accent" />
              Personal API Tokens
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Used by Apple Shortcuts or scripts calling{" "}
              <code>POST /api/quick-add</code>.
            </p>
          </div>

          <form onSubmit={handleCreateToken} className="flex gap-2">
            <input
              type="text"
              value={tokenName}
              onChange={(e) => setTokenName(e.target.value)}
              placeholder="Token label (e.g., iPhone Shortcut)"
              aria-label="Token label"
              className="flex-1 rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
            />
            <button
              type="submit"
              disabled={creatingToken}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
            >
              <Plus className="h-4 w-4" />
              Create Token
            </button>
          </form>

          {newRawToken && (
            <div className="space-y-2 rounded-xl border border-purchased/40 bg-purchased-soft p-3.5 text-xs">
              <p className="font-semibold text-fg">
                New token created (shown only once — includes{" "}
                <code>Bearer </code> for Shortcuts Authorization header):
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-surface px-2.5 py-1.5 font-mono text-fg">
                  {`Bearer ${newRawToken}`}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        `Bearer ${newRawToken}`
                      );
                      toast("Bearer token copied!", "success");
                    } catch {
                      toast("Please select and copy manually", "error");
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-purchased px-3 py-1.5 font-semibold text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Bearer Token
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(newRawToken);
                      toast("Raw token copied!", "success");
                    } catch {
                      toast("Please select and copy manually", "error");
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-semibold text-fg hover:bg-surface-2"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Raw
                </button>
              </div>
            </div>
          )}

          {tokens.length > 0 && (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {tokens.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-fg">{t.name}</p>
                    <p className="font-mono text-muted">
                      {t.tokenPrefix}•••••••• ·{" "}
                      {t.lastUsedAt
                        ? `Last used ${t.lastUsedAt.slice(0, 10)}`
                        : "Never used"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeToken(t.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium text-danger hover:bg-danger-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
