"use client";

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  EyeOff,
  Globe,
  ListOrdered,
  Lock,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Star,
  Store,
} from "lucide-react";
import { ModalDialog } from "@/components/ModalDialog";
import { useToast } from "@/components/ToastProvider";
import type { SharedViewPreference, Visibility, Wishlist } from "@/lib/types";

interface ShareListModalProps {
  open: boolean;
  list: Wishlist;
  onClose: () => void;
  onUpdated: (updated: Wishlist) => void;
}

export function ShareListModal({
  open,
  list,
  onClose,
  onUpdated,
}: ShareListModalProps) {
  const { toast } = useToast();
  const [origin, setOrigin] = useState("");
  const [qrSvg, setQrSvg] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [busy, setBusy] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const shareUrl = origin ? `${origin}/s/${list.shareSlug}` : `/s/${list.shareSlug}`;

  useEffect(() => {
    setOrigin(window.location.origin);
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open || !origin) return;
    let cancelled = false;
    QRCode.toString(`${origin}/s/${list.shareSlug}`, {
      type: "svg",
      margin: 1,
      width: 176,
      color: { dark: "#18181b", light: "#ffffff" },
    })
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {
        if (!cancelled) setQrSvg("");
      });
    return () => {
      cancelled = true;
    };
  }, [open, origin, list.shareSlug]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast("Share link copied!", "success");
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      toast("Select and copy the URL manually", "error");
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === "undefined" || !navigator.share) {
      await handleCopy();
      return;
    }
    try {
      await navigator.share({
        title: list.title,
        text: `Check out my wishlist "${list.title}" on Wishdeck:`,
        url: shareUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const updateList = async (patch: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/lists/${list.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { list?: Wishlist; error?: string };
      if (!res.ok || !data.list) {
        toast(data.error || "Could not update share settings", "error");
        return;
      }
      onUpdated(data.list);
      toast(msg, "success");
      setConfirmRegen(false);
    } catch {
      toast("Network error while updating share settings", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="share-dialog-title"
      title={`Share "${list.title}"`}
      subtitle="Anyone with this link sees live updates and can reserve or mark gifts purchased."
    >
      <div className="space-y-5">
        {list.visibility === "private" && (
          <div className="rounded-xl border border-reserved/40 bg-reserved-soft px-3.5 py-2.5 text-xs text-fg">
            This wishlist is currently <strong>Private</strong>. Switch it to{" "}
            <strong>Unlisted</strong> or <strong>Public</strong> below before
            sharing so others can open it.
          </div>
        )}

        {/* Share Link Copy Bar */}
        <div className="flex items-center gap-2 rounded-xl border border-border bg-bg p-2">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Shareable wishlist URL"
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 bg-transparent px-2 text-sm font-medium text-fg focus:outline-none"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg transition hover:bg-accent-hover"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        {/* Native Share + QR */}
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface-2/50 p-4 sm:flex-row">
          {qrSvg && (
            <div
              className="shrink-0 overflow-hidden rounded-xl bg-white p-2 shadow-sm"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
              aria-label="QR code for shared wishlist"
            />
          )}
          <div className="flex-1 space-y-3 text-center sm:text-left">
            <p className="text-xs leading-relaxed text-muted">
              Friends and family can scan this QR code or open the link on any
              device. They can save a live copy to their Wishdeck dashboard or
              claim gifts directly.
            </p>
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-fg transition hover:bg-surface-2"
            >
              <Share2 className="h-4 w-4 text-accent" />
              Share via Device Sheet
            </button>
          </div>
        </div>

        {/* Visibility */}
        <div>
          <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-muted">
            Access &amp; Visibility
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: "unlisted", label: "Unlisted", icon: EyeOff },
                { value: "public", label: "Public", icon: Globe },
                { value: "private", label: "Private", icon: Lock },
              ] as Array<{ value: Visibility; label: string; icon: typeof Globe }>
            ).map((opt) => {
              const Icon = opt.icon;
              const active = list.visibility === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    updateList(
                      { visibility: opt.value },
                      `Visibility set to ${opt.label}`
                    )
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? "border-accent bg-accent-soft text-fg"
                      : "border-border bg-bg text-muted hover:text-fg"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Preferred Shared View */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold uppercase tracking-wide text-muted">
            Preferred Shared View
          </span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(
              [
                {
                  value: "none",
                  label: "No Preference",
                  icon: SlidersHorizontal,
                },
                {
                  value: "priority",
                  label:
                    list.priorityMode === "numerical"
                      ? "By Numerical Priority"
                      : "By Priority Category",
                  icon: list.priorityMode === "numerical" ? ListOrdered : Star,
                },
                {
                  value: "shop",
                  label: "By Store",
                  icon: Store,
                },
              ] as Array<{
                value: SharedViewPreference;
                label: string;
                icon: typeof Store;
              }>
            ).map((opt) => {
              const Icon = opt.icon;
              const active = list.sharedViewPreference === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={busy}
                  aria-pressed={active}
                  onClick={() =>
                    updateList(
                      { sharedViewPreference: opt.value },
                      `Preferred shared view set to ${opt.label}`
                    )
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    active
                      ? "border-accent bg-accent-soft text-fg"
                      : "border-border bg-bg text-muted hover:text-fg"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            {list.sharedViewPreference === "none"
              ? "Shared links open in your list order without numerical rank badges, and gift shoppers can sort however they like."
              : list.sharedViewPreference === "shop"
                ? "Shared links open grouped by store with higher-priority items at the top of each group. Shoppers can still switch views anytime."
                : list.priorityMode === "numerical"
                  ? "Shared links open ranked #1–#N in your priority order. Shoppers can still switch views anytime."
                  : "Shared links open grouped by Must Have, Normal, and Nice to Have. Shoppers can still switch views anytime."}
          </p>
          <p className="text-[11px] text-muted">
            {list.priorityMode === "numerical"
              ? "Priority mode: Numerical (#1–#N) — change in Wishlist Settings."
              : "Priority mode: 3-Tier Categories — change in Wishlist Settings."}
          </p>
        </div>

        {/* Regenerate slug */}
        <div className="flex items-center justify-between gap-3 border-t border-border pt-3 text-xs">
          <span className="text-muted">
            Need to invalidate an old link?
          </span>
          {confirmRegen ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  updateList(
                    { regenerateSlug: true },
                    "Generated a new share link"
                  )
                }
                className="rounded-lg bg-danger px-2.5 py-1 font-semibold text-white"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmRegen(false)}
                className="rounded-lg px-2 py-1 text-muted hover:bg-surface-2"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRegen(true)}
              className="inline-flex items-center gap-1 font-semibold text-muted hover:text-fg"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerate Link
            </button>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
