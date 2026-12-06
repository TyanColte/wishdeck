"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Apple,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Send,
  Settings,
  Smartphone,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useToast } from "@/components/ToastProvider";
import { buildBookmarkletCode } from "@/lib/bookmarklet";
import type {
  ApiTokenSummary,
  ListOption,
  QuickAddTarget,
  User,
} from "@/lib/types";

interface ToolsClientProps {
  user: User;
  lists: ListOption[];
  effectiveTarget: QuickAddTarget | null;
  initialTokens: ApiTokenSummary[];
  initialOrigin: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function describeEffectiveTarget(target: QuickAddTarget | null): string {
  if (!target) {
    return `"My Wishlist" (auto-created on first quick-add)`;
  }
  switch (target.reason) {
    case "default":
      return `"${target.title}" (pinned default)`;
    case "only":
      return `"${target.title}" (your only wishlist)`;
    case "recent":
      return `"${target.title}" (most recently active)`;
    default:
      return `"${target.title}"`;
  }
}

export function ToolsClient({
  user,
  lists,
  effectiveTarget,
  initialTokens,
  initialOrigin,
}: ToolsClientProps) {
  const { toast } = useToast();
  const [origin, setOrigin] = useState(initialOrigin);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [iosTab, setIosTab] = useState<"background" | "interactive">(
    "background"
  );
  const [tokens, setTokens] = useState<ApiTokenSummary[]>(initialTokens);
  const [mintedToken, setMintedToken] = useState<string>("");
  const [minting, setMinting] = useState(false);
  const [selectedListId, setSelectedListId] = useState("");
  const [testUrl, setTestUrl] = useState("");
  const [testing, setTesting] = useState(false);
  const bookmarkletRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    setOrigin(window.location.origin);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  const bookmarkletCode = buildBookmarkletCode(origin);

  useEffect(() => {
    if (bookmarkletRef.current) {
      bookmarkletRef.current.setAttribute("href", bookmarkletCode);
    }
  }, [bookmarkletCode]);

  const copyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      toast(`${label} copied!`, "success");
    } catch {
      toast("Please select and copy manually", "error");
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === "accepted") {
      setInstallPrompt(null);
      toast("Wishdeck installed! It will now appear in Android Share.", "success");
    }
  };

  const handleMintToken = async () => {
    setMinting(true);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "iOS Shortcut" }),
      });
      const data = (await res.json()) as {
        token?: ApiTokenSummary;
        rawToken?: string;
        error?: string;
      };
      if (res.ok && data.token && data.rawToken) {
        setTokens((prev) => [data.token!, ...prev]);
        setMintedToken(data.rawToken);
        toast("API token created — copy it below!", "success");
      } else {
        toast(data.error || "Could not create token", "error");
      }
    } finally {
      setMinting(false);
    }
  };

  const handleTestQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testUrl.trim()) return;
    setTesting(true);
    try {
      const res = await fetch("/api/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: testUrl.trim(),
          listId: selectedListId || undefined,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (res.ok) {
        toast(data.message || "Quick-add succeeded!", "success");
        setTestUrl("");
      } else {
        toast(data.error || "Quick-add failed", "error");
      }
    } finally {
      setTesting(false);
    }
  };

  const iosShareUrlTemplate = `${origin}/share?text=SHORTCUT_INPUT`;
  const quickAddEndpoint = `${origin}/api/quick-add`;

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <Navbar user={user} />

      <main className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6">
        <div className="space-y-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">
              Share Sheets &amp; Quick-Add Tools
            </h1>
            <p className="mt-1 text-sm text-muted">
              Send products straight from Amazon, Safari, Chrome, Etsy, or any
              shopping app into Wishdeck without leaving what you&apos;re
              browsing.
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Current Quick-Add Target
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    user.quickAddAuto
                      ? "bg-purchased-soft text-purchased"
                      : "bg-surface-2 text-muted"
                  }`}
                >
                  {user.quickAddAuto ? "Instant Save ON" : "Review before saving"}
                </span>
              </div>
              <p className="text-sm font-semibold text-fg">
                {describeEffectiveTarget(effectiveTarget)}
              </p>
            </div>
            <Link
              href="/settings#quick-add"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-semibold text-fg hover:bg-border/60"
            >
              <Settings className="h-3.5 w-3.5 text-accent" />
              Configure in Settings
            </Link>
          </div>
        </div>

        {/* Android PWA Share Target */}
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-purchased">
                <Smartphone className="h-4 w-4" />
                Android Share Sheet (Native Web Share Target)
              </div>
              <h2 className="text-lg font-bold text-fg">
                Install Wishdeck as a PWA
              </h2>
              <p className="text-sm text-muted">
                Once installed to your Android home screen, Wishdeck registers
                itself directly in the Android system Share Sheet.
              </p>
            </div>
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg shadow-sm hover:bg-accent-hover"
              >
                <Download className="h-4 w-4" />
                Install App
              </button>
            )}
          </div>

          <ol className="mt-4 grid grid-cols-1 gap-3 text-xs text-muted sm:grid-cols-3">
            <li className="rounded-xl bg-surface-2/60 p-3.5">
              <strong className="mb-1 block text-fg">1. Install PWA</strong>
              Open Wishdeck in Chrome on Android and tap{" "}
              <strong>Install app</strong> (or menu → Add to Home screen).
            </li>
            <li className="rounded-xl bg-surface-2/60 p-3.5">
              <strong className="mb-1 block text-fg">2. Share any product</strong>
              Tap <strong>Share</strong> inside Amazon, Chrome, Target, or any
              app and choose <strong>Wishdeck</strong>.
            </li>
            <li className="rounded-xl bg-surface-2/60 p-3.5">
              <strong className="mb-1 block text-fg">3. Instant auto-save</strong>
              Wishdeck extracts the link and saves straight to your default or
              most recently active wishlist, with 1-tap Undo or list switching.
            </li>
          </ol>
        </section>

        {/* Apple iOS / iPadOS / macOS Shortcut */}
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent">
              <Apple className="h-4 w-4" />
              Apple iOS / iPadOS / macOS Share Sheet
            </div>
            <h2 className="text-lg font-bold text-fg">
              Add via Apple Shortcuts
            </h2>
            <p className="text-sm text-muted">
              iOS Safari does not expose PWA Web Share Target, so a short Apple
              Shortcut gives you native Share Sheet access inside Safari,
              Amazon, and every iOS app without ever switching away.
            </p>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIosTab("background")}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                iosTab === "background"
                  ? "bg-fg text-bg"
                  : "border border-border bg-bg text-muted hover:text-fg"
              }`}
            >
              Option A: Silent 1-Tap Background Save (Recommended)
            </button>
            <button
              type="button"
              onClick={() => setIosTab("interactive")}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                iosTab === "interactive"
                  ? "bg-fg text-bg"
                  : "border border-border bg-bg text-muted hover:text-fg"
              }`}
            >
              Option B: Interactive Share URL
            </button>
          </div>

          {iosTab === "interactive" ? (
            <div className="mt-4 space-y-3 text-sm">
              <p className="text-xs text-muted">
                No API token required. When Instant Save is enabled in Settings,
                opening this URL auto-saves immediately to your default or most
                recently active wishlist.
              </p>
              <ol className="list-inside list-decimal space-y-2 rounded-xl bg-surface-2/50 p-4 text-xs leading-relaxed text-fg">
                <li>
                  Open Apple&apos;s <strong>Shortcuts</strong> app and tap{" "}
                  <strong>+</strong>.
                </li>
                <li>
                  Tap the <strong>(i)</strong> / Details icon at the bottom and
                  enable <strong>Show in Share Sheet</strong> (Accept:{" "}
                  <em>URLs, Safari web pages, Text</em>).
                </li>
                <li>
                  Add action <strong>URL Encode</strong> with input set to{" "}
                  <strong>Shortcut Input</strong>.
                </li>
                <li>
                  Add action <strong>Text</strong> containing{" "}
                  <code className="rounded bg-surface px-1.5 py-0.5">
                    {origin}/share?text=
                  </code>{" "}
                  followed immediately by the <strong>URL Encoded Text</strong>{" "}
                  variable.
                </li>
                <li>
                  Add action <strong>Open URLs</strong> pointing to that{" "}
                  <strong>Text</strong> result. Name it{" "}
                  <strong>Save to Wishdeck</strong>!
                </li>
              </ol>

              <div className="flex items-center gap-2 rounded-xl border border-border bg-bg p-2">
                <code className="flex-1 truncate px-2 text-xs text-muted">
                  {iosShareUrlTemplate}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    copyText(`${origin}/share?text=`, "Share base URL")
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg hover:bg-border/60"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Base URL
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/50 p-3.5">
                <div>
                  <p className="font-semibold text-fg">
                    1. Generate a Personal API Token
                  </p>
                  <p className="text-muted">
                    {tokens.length > 0
                      ? `You have ${tokens.length} active token(s).`
                      : "Saves completely in the background without leaving Amazon or Safari."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={minting}
                  onClick={handleMintToken}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg"
                >
                  {minting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="h-3.5 w-3.5" />
                  )}
                  Mint Shortcut Token
                </button>
              </div>

              {mintedToken && (
                <div className="space-y-1.5 rounded-xl border border-purchased/40 bg-purchased-soft p-3.5">
                  <p className="font-semibold text-fg">
                    Copy your new token now (shown once):
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 truncate rounded-lg bg-surface px-2.5 py-1.5 font-mono text-xs text-fg">
                      {mintedToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText(mintedToken, "API token")}
                      className="inline-flex items-center gap-1 rounded-lg bg-purchased px-3 py-1.5 font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Copy
                    </button>
                  </div>
                </div>
              )}

              <ol className="list-inside list-decimal space-y-2 rounded-xl bg-surface-2/50 p-4 leading-relaxed text-fg">
                <li>
                  Create a Share Sheet Shortcut accepting{" "}
                  <strong>URLs &amp; Text</strong>.
                </li>
                <li>
                  Add <strong>Get Contents of URL</strong> pointing to{" "}
                  <code className="rounded bg-surface px-1.5 py-0.5">
                    {quickAddEndpoint}
                  </code>
                  .
                </li>
                <li>
                  Set <strong>Method</strong> to <code>POST</code> and{" "}
                  <strong>Headers</strong> to{" "}
                  <code>Authorization: Bearer YOUR_TOKEN</code>.
                </li>
                <li>
                  Set <strong>Request Body</strong> to <code>JSON</code> with
                  key <code>text</code> = <strong>Shortcut Input</strong>
                  {selectedListId ? (
                    <>
                      {" "}
                      and optional override key <code>listId</code> ={" "}
                      <code>{selectedListId}</code>
                    </>
                  ) : (
                    " (automatically routes to your default or most recently active list)"
                  )}
                  .
                </li>
                <li>
                  Optional: Add <strong>Show Notification</strong> with{" "}
                  <code>Get Dictionary Value (message)</code> so iOS confirms
                  &ldquo;Saved to My Wishlist!&rdquo;.
                </li>
              </ol>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="tool-default-list" className="text-muted">
                  Target list for snippet / test:
                </label>
                <select
                  id="tool-default-list"
                  value={selectedListId}
                  onChange={(e) => setSelectedListId(e.target.value)}
                  className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-fg"
                >
                  <option value="">
                    Use Account Settings default (Automatic)
                  </option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => copyText(quickAddEndpoint, "Endpoint URL")}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 font-semibold text-fg hover:bg-surface-2"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Endpoint
                </button>
              </div>
            </div>
          )}

          {/* Live Quick-Add Tester */}
          <form
            onSubmit={handleTestQuickAdd}
            className="mt-5 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row"
          >
            <input
              type="text"
              value={testUrl}
              onChange={(e) => setTestUrl(e.target.value)}
              placeholder="Test Quick-Add here (e.g. paste a link or 'Great mug https://example.com')..."
              className="flex-1 rounded-xl border border-border bg-bg px-3.5 py-2 text-xs text-fg"
            />
            <button
              type="submit"
              disabled={!testUrl.trim() || testing}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-surface-2 px-4 py-2 text-xs font-semibold text-fg transition hover:bg-border/60 disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5 text-accent" />
              )}
              Test Quick-Add
            </button>
          </form>
        </section>

        {/* Desktop Bookmarklet */}
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                <BookmarkPlus className="h-4 w-4" />
                Desktop Browser Bookmarklet
              </div>
              <h2 className="text-lg font-bold text-fg">
                Save from any desktop tab
              </h2>
              <p className="text-xs text-muted">
                Drag this button onto your browser&apos;s bookmarks bar. It
                reads the title, photo, and price directly from your open tab
                (even on stores like Etsy), opens a tiny confirmation popup to
                save straight to your target wishlist, and closes right back to
                what you were browsing.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                ref={bookmarkletRef}
                onClick={(e) => {
                  e.preventDefault();
                  toast("Drag this button to your bookmarks bar!", "info");
                }}
                className="inline-flex cursor-grab items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
              >
                <BookmarkPlus className="h-4 w-4" />
                Save to Wishdeck
              </a>
              <button
                type="button"
                onClick={() => copyText(bookmarkletCode, "Bookmarklet code")}
                className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2.5 text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted">
            Already saved an older bookmarklet? Drag{" "}
            <strong>Save to Wishdeck</strong> to your bookmarks bar again once
            to upgrade to the auto-closing quick popup. Manage tokens anytime in{" "}
            <Link
              href="/settings"
              className="font-semibold text-accent hover:underline"
            >
              Settings
            </Link>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
