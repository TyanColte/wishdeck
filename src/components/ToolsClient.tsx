"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Apple,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  ExternalLink,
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
  iosShortcutUrl: string | null;
}

interface CopyPillProps {
  value: string;
  label: string;
  toastLabel: string;
  variant?: "subtle" | "accent";
  className?: string;
}

function CopyPill({
  value,
  label,
  toastLabel,
  variant = "subtle",
  className = "",
}: CopyPillProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast(`${toastLabel} copied!`, "success");
      timerRef.current = setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 2000);
    } catch {
      toast("Please select and copy manually", "error");
    }
  };

  const styles =
    variant === "accent"
      ? "bg-purchased text-white hover:opacity-95"
      : "border border-border bg-surface text-fg hover:bg-surface-2";

  return (
    <span className={`inline-flex shrink-0 items-center ${className}`}>
      <button
        type="button"
        onClick={handleCopy}
        className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${styles}`}
      >
        {copied ? (
          <Check className="h-3 w-3" aria-hidden="true" />
        ) : (
          <Copy className="h-3 w-3" aria-hidden="true" />
        )}
        <span>{copied ? "Copied" : label}</span>
      </button>
      <span className="sr-only" role="status">
        {copied ? `${toastLabel} copied` : ""}
      </span>
    </span>
  );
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
  iosShortcutUrl,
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
              iOS Safari does not expose PWA Web Share Target, so an Apple
              Shortcut adds <strong>Save to Wishdeck</strong> to your iPhone,
              iPad, or Mac Share Sheet inside Safari, Amazon, Target, and any
              shopping app.
            </p>
          </div>

          {iosShortcutUrl ? (
            <div className="mt-4 space-y-3 rounded-xl border border-accent/35 bg-accent/5 p-4 text-xs">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-fg">
                    1-Tap Install via iCloud Shortcut
                  </p>
                  <p className="text-muted">
                    Tap install on your iPhone/iPad, then paste your Endpoint
                    URL and Shortcut Token during Apple&apos;s{" "}
                    <strong>Set Up Shortcut</strong> prompts.
                  </p>
                </div>
                <a
                  href={iosShortcutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-fg shadow-xs hover:bg-accent-hover"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Install Apple Shortcut
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-accent/20 pt-2.5">
                <span className="text-muted">Quick copy for setup:</span>
                <CopyPill
                  value={quickAddEndpoint}
                  label="Copy Endpoint URL"
                  toastLabel="Endpoint URL"
                />
                {mintedToken && (
                  <CopyPill
                    value={mintedToken}
                    label="Copy Token"
                    toastLabel="API token"
                    variant="accent"
                  />
                )}
              </div>
            </div>
          ) : (
            <details className="mt-4 rounded-xl border border-border bg-surface-2/40 px-4 py-3 text-xs">
              <summary className="cursor-pointer select-none font-semibold text-fg">
                Want a 1-tap Apple Shortcut import button?
              </summary>
              <div className="mt-2 space-y-1.5 leading-relaxed text-muted">
                <p>
                  Apple blocks unsigned <code>.shortcut</code> file downloads on
                  iOS 15+, so 1-tap installation requires an Apple-signed{" "}
                  <code>icloud.com/shortcuts/...</code> link with{" "}
                  <strong>Import Questions</strong> configured in the Shortcuts
                  app.
                </p>
                <p>
                  Server admins can build the shortcut below once (with Import
                  Questions for Endpoint URL and Authorization Token), share its
                  iCloud link, and set{" "}
                  <code className="rounded bg-surface px-1.5 py-0.5 text-fg">
                    IOS_SHORTCUT_URL
                  </code>{" "}
                  in <code>.env</code> to show a 1-tap Install button here.
                </p>
              </div>
            </details>
          )}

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
              Option A: Silent Background Save (Recommended)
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
              Option B: Interactive Share URL (No Token Needed)
            </button>
          </div>

          {iosTab === "interactive" ? (
            <div className="mt-4 space-y-3 text-xs">
              <p className="text-muted">
                Opens Wishdeck in Safari and uses your Safari login session (just
                like the desktop bookmarklet — no API token needed). When
                Instant Save is enabled in Settings, it saves automatically as
                soon as the tab opens.
              </p>
              <ol className="space-y-2.5 leading-relaxed text-fg">
                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1 block text-fg">
                    1. Create shortcut &amp; enable Share Sheet
                  </strong>
                  Open Apple&apos;s <strong>Shortcuts</strong> app → tap{" "}
                  <strong>+</strong> → tap the <strong>(i)</strong> info icon at
                  the bottom <em>(top right on iPad/Mac)</em> → turn on{" "}
                  <strong>Show in Share Sheet</strong> → tap{" "}
                  <strong>Done</strong>. Tap the blue <strong>Any</strong> pill
                  in <em>&ldquo;Receive Any input from Share Sheet&rdquo;</em> →
                  tap <strong>Clear</strong> → select only <strong>URLs</strong>{" "}
                  and <strong>Text</strong> → tap <strong>Done</strong>.
                </li>
                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1 block text-fg">
                    2. Add <code>URL Encode</code>
                  </strong>
                  Search and add <strong>URL Encode</strong>. Set its input to
                  the <strong>Shortcut Input</strong> variable pill above your
                  keyboard.
                </li>
                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1.5 block text-fg">
                    3. Build the Share URL with a <code>Text</code> action
                  </strong>
                  <p className="text-muted">
                    Add a <strong>Text</strong> action and paste this exact
                    prefix, followed immediately by the{" "}
                    <strong className="text-fg">URL Encoded Text</strong> pill
                    above your keyboard (no space between them):
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-2">
                    <code className="min-w-0 flex-1 truncate text-fg">
                      {`${origin}/share?text=`}
                    </code>
                    <CopyPill
                      value={`${origin}/share?text=`}
                      label="Copy Prefix"
                      toastLabel="Share URL prefix"
                    />
                  </div>
                </li>
                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1 block text-fg">
                    4. Add <code>Open URLs</code>
                  </strong>
                  Add <strong>Open URLs</strong> and set its URL to your{" "}
                  <strong>Text</strong> variable from step 3.
                </li>
                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1 block text-fg">
                    5. Rename &amp; test
                  </strong>
                  Tap the shortcut title at the top → <strong>Rename</strong> →{" "}
                  <strong>Save to Wishdeck</strong>. Tap <strong>Share</strong>{" "}
                  on any product link in Safari or an app and choose{" "}
                  <strong>Save to Wishdeck</strong>.
                </li>
              </ol>

              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-bg p-2.5 text-xs">
                <span className="px-1 font-medium text-muted">Result URL:</span>
                <code className="min-w-0 flex-1 truncate text-muted">
                  {iosShareUrlTemplate}
                </code>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/50 p-3.5">
                <div>
                  <p className="font-semibold text-fg">
                    First: Mint a Personal Shortcut Token
                  </p>
                  <p className="text-muted">
                    {tokens.length > 0
                      ? `You have ${tokens.length} active token(s).`
                      : "Tied to your account so iOS can save in the background without leaving your shopping app."}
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
                <div className="space-y-2.5 rounded-xl border border-purchased/40 bg-purchased-soft p-3.5">
                  <p className="font-semibold text-fg">
                    Copy your new token now (shown once):
                  </p>
                  <div className="space-y-2">
                    <div>
                      <span className="mb-1 block text-[11px] font-medium text-muted">
                        1) Authorization Header Value (ready to paste in Step 3):
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="min-w-0 flex-1 truncate rounded-lg bg-surface px-2.5 py-1.5 font-mono text-xs text-fg">
                          {`Bearer ${mintedToken}`}
                        </code>
                        <CopyPill
                          value={`Bearer ${mintedToken}`}
                          label="Copy Header Value"
                          toastLabel="Authorization header value"
                          variant="accent"
                        />
                      </div>
                    </div>
                    <div>
                      <span className="mb-1 block text-[11px] font-medium text-muted">
                        2) Raw Token (for 1-Tap iCloud Import or manual typing):
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="min-w-0 flex-1 truncate rounded-lg bg-surface px-2.5 py-1.5 font-mono text-xs text-fg">
                          {mintedToken}
                        </code>
                        <CopyPill
                          value={mintedToken}
                          label="Copy Token"
                          toastLabel="API token"
                        />
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-muted">
                    Wishdeck accepts both <code>Bearer wd_...</code> and bare{" "}
                    <code>wd_...</code> tokens.
                  </p>
                </div>
              )}

              <ol className="space-y-2.5 leading-relaxed text-fg">
                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1 block text-fg">
                    1. Create shortcut &amp; enable Share Sheet
                  </strong>
                  Open Apple&apos;s <strong>Shortcuts</strong> app → tap{" "}
                  <strong>+</strong> → tap the <strong>(i)</strong> info icon at
                  the bottom <em>(top right on iPad/Mac)</em> → turn on{" "}
                  <strong>Show in Share Sheet</strong> → tap{" "}
                  <strong>Done</strong>. Tap the blue <strong>Any</strong> pill
                  in <em>&ldquo;Receive Any input from Share Sheet&rdquo;</em> →
                  tap <strong>Clear</strong> → select only <strong>URLs</strong>{" "}
                  and <strong>Text</strong> → tap <strong>Done</strong>.
                  <span className="mt-1 block text-[11px] text-muted">
                    Tip: Leave <strong>Safari web pages</strong> unchecked so
                    Safari hands over the clean product link instead of webpage
                    text.
                  </span>
                </li>

                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1.5 block text-fg">
                    2. Add <code>Get Contents of URL</code> &amp; expand its
                    settings
                  </strong>
                  <p className="text-muted">
                    Tap <strong>Add Action</strong> → search{" "}
                    <strong className="text-fg">Get Contents of URL</strong> and
                    tap it. Paste this URL into the blue <strong>URL</strong>{" "}
                    field, then tap the small <strong className="text-fg">&gt;</strong>{" "}
                    arrow on the right side of the card to show Method, Headers,
                    and Request Body:
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-2">
                    <code className="min-w-0 flex-1 truncate text-fg">
                      {quickAddEndpoint}
                    </code>
                    <CopyPill
                      value={quickAddEndpoint}
                      label="Copy URL"
                      toastLabel="Endpoint URL"
                    />
                  </div>
                </li>

                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1.5 block text-fg">
                    3. Set Method to <code>POST</code> &amp; add your{" "}
                    <code>Authorization</code> header
                  </strong>
                  <p className="text-muted">
                    Tap <strong>Method</strong> (currently <code>GET</code>) and
                    change it to <strong className="text-fg">POST</strong>. Next,
                    tap <strong>Headers</strong> →{" "}
                    <strong className="text-fg">Add new header</strong> and fill
                    in the two boxes:
                  </p>
                  <div className="mt-2 space-y-1.5 rounded-lg border border-border bg-bg p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <span className="font-semibold text-muted">
                          Key (left):
                        </span>{" "}
                        <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">
                          Authorization
                        </code>
                      </span>
                      <CopyPill
                        value="Authorization"
                        label="Copy Key"
                        toastLabel="Header key"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-1.5">
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-semibold text-muted">
                          Text (right):
                        </span>{" "}
                        <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">
                          {mintedToken
                            ? `Bearer ${mintedToken}`
                            : "Bearer <your minted token>"}
                        </code>
                      </span>
                      {mintedToken ? (
                        <CopyPill
                          value={`Bearer ${mintedToken}`}
                          label="Copy Header"
                          toastLabel="Authorization header value"
                          variant="accent"
                        />
                      ) : (
                        <CopyPill
                          value="Bearer "
                          label='Copy "Bearer "'
                          toastLabel="Bearer prefix"
                        />
                      )}
                    </div>
                  </div>
                </li>

                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1.5 block text-fg">
                    4. Set the JSON Request Body
                  </strong>
                  <p className="text-muted">
                    Keep <strong>Request Body</strong> set to{" "}
                    <strong className="text-fg">JSON</strong> → tap{" "}
                    <strong className="text-fg">Add new field</strong> → choose{" "}
                    <strong className="text-fg">Text</strong>, then enter:
                  </p>
                  <div className="mt-2 space-y-1.5 rounded-lg border border-border bg-bg p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <span className="font-semibold text-muted">
                          Key (left):
                        </span>{" "}
                        <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">
                          text
                        </code>
                      </span>
                      <CopyPill
                        value="text"
                        label="Copy Key"
                        toastLabel="JSON key"
                      />
                    </div>
                    <div className="border-t border-border/60 pt-1.5 text-muted">
                      <span className="font-semibold">Text (right):</span> Tap
                      inside the box, then tap{" "}
                      <strong className="text-fg">Shortcut Input</strong> on the
                      suggestion bar above your keyboard{" "}
                      <em>
                        (or long-press the box → Select Variable → Shortcut Input)
                      </em>
                      .
                    </div>
                    {selectedListId && (
                      <div className="space-y-1 border-t border-border/60 pt-1.5">
                        <span className="block text-[11px] font-semibold text-accent">
                          Optional 2nd Text row (pins target list selected below):
                        </span>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <span className="font-semibold text-muted">Key:</span>{" "}
                            <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">
                              listId
                            </code>{" "}
                            <span className="font-semibold text-muted">
                              Text:
                            </span>{" "}
                            <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">
                              {selectedListId}
                            </code>
                          </span>
                          <div className="flex gap-1.5">
                            <CopyPill
                              value="listId"
                              label="Copy Key"
                              toastLabel="listId key"
                            />
                            <CopyPill
                              value={selectedListId}
                              label="Copy ID"
                              toastLabel="Target list ID"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </li>

                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1.5 block text-fg">
                    5. Optional: Show a confirmation banner (2 separate actions)
                  </strong>
                  <ul className="space-y-1.5 text-muted">
                    <li className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        • Add <strong className="text-fg">Get Dictionary Value</strong>{" "}
                        → leave it set to{" "}
                        <em>Get Value for Key in Contents of URL</em> → set{" "}
                        <strong className="text-fg">Key</strong> to{" "}
                        <code className="rounded bg-surface px-1.5 py-0.5 text-fg">
                          message
                        </code>
                      </span>
                      <CopyPill
                        value="message"
                        label="Copy Key"
                        toastLabel="Response key"
                      />
                    </li>
                    <li>
                      • Add <strong className="text-fg">Show Notification</strong>{" "}
                      → clear <em>Hello World</em>, then tap{" "}
                      <strong className="text-fg">Dictionary Value</strong> above
                      your keyboard{" "}
                      <em>(optional: tap &gt; and set Title to Wishdeck)</em>.
                    </li>
                  </ul>
                </li>

                <li className="rounded-xl bg-surface-2/50 p-3.5">
                  <strong className="mb-1 block text-fg">
                    6. Rename &amp; test via Share Sheet
                  </strong>
                  Tap the shortcut name at the top → <strong>Rename</strong> →{" "}
                  <strong>Save to Wishdeck</strong>. To test, open any product
                  in Safari or Amazon, tap <strong>Share</strong> →{" "}
                  <strong>Save to Wishdeck</strong> → tap{" "}
                  <strong>Always Allow</strong> on iOS&apos;s one-time prompt.{" "}
                  <em>
                    (Do not test with the ▶ Play button inside Shortcuts — it
                    runs with empty input.)
                  </em>
                </li>
              </ol>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="tool-default-list" className="text-muted">
                  Target list override (optional):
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
                <CopyPill
                  value={quickAddEndpoint}
                  label="Copy Endpoint"
                  toastLabel="Endpoint URL"
                  className="ml-auto"
                />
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
            Saves dynamically to whichever account is currently signed into
            Wishdeck in that browser (no personal token embedded). Already saved
            an older bookmarklet? Drag <strong>Save to Wishdeck</strong> to your
            bookmarks bar again once to upgrade to the auto-closing quick popup.
            Manage tokens anytime in{" "}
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
