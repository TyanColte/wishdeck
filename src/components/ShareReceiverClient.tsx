"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Gift,
  Loader2,
  Pencil,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import {
  findClipboardImageFile,
  ImagePreviewPicker,
  uploadImageFile,
} from "@/components/ImagePreviewPicker";
import { Navbar } from "@/components/Navbar";
import { useToast } from "@/components/ToastProvider";
import { WishdeckLogo } from "@/components/WishdeckLogo";
import type {
  ItemPriority,
  ListOption,
  PriorityMode,
  QuickAddTarget,
  QuickAddTargetReason,
  ScrapedMetadata,
  User,
  WishlistItem,
} from "@/lib/types";

interface ShareReceiverClientProps {
  user: User;
  lists: ListOption[];
  resolvedTarget: QuickAddTarget | null;
  initialUrl: string;
  initialTitle: string;
  initialImageUrl?: string;
  initialPrice?: string;
  initialStore?: string;
  popupMode?: boolean;
  reviewMode?: boolean;
}

function getReasonLabel(reason: QuickAddTargetReason | null): string | null {
  switch (reason) {
    case "default":
      return "Pinned default";
    case "only":
      return "Only wishlist";
    case "recent":
      return "Most recently active";
    case "created":
      return "New starter list";
    default:
      return null;
  }
}

export function ShareReceiverClient({
  user,
  lists,
  resolvedTarget,
  initialUrl,
  initialTitle,
  initialImageUrl = "",
  initialPrice = "",
  initialStore = "",
  popupMode = false,
  reviewMode = false,
}: ShareReceiverClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  const shouldAutoSave = Boolean(
    (initialUrl || initialTitle) && !reviewMode && user.quickAddAuto
  );

  const [availableLists, setAvailableLists] = useState<ListOption[]>(lists);
  const [phase, setPhase] = useState<"auto_saving" | "saved" | "form">(
    shouldAutoSave ? "auto_saving" : "form"
  );
  const [targetListId, setTargetListId] = useState(
    resolvedTarget?.id || lists[0]?.id || ""
  );
  const [url, setUrl] = useState(initialUrl);
  const [title, setTitle] = useState(initialTitle);
  const [imageUrl, setImageUrl] = useState(initialImageUrl);
  const [imageCandidates, setImageCandidates] = useState<string[]>(
    initialImageUrl ? [initialImageUrl] : []
  );
  const [priceText, setPriceText] = useState(initialPrice);
  const [storeName, setStoreName] = useState(initialStore);
  const [priority, setPriority] = useState<ItemPriority>("normal");
  const [notes, setNotes] = useState("");
  const [scraping, setScraping] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [scrapeWarning, setScrapeWarning] = useState("");
  const [saving, setSaving] = useState(false);

  const [savedItem, setSavedItem] = useState<WishlistItem | null>(null);
  const [savedList, setSavedList] = useState<{ id: string; title: string } | null>(
    null
  );
  const [savedReason, setSavedReason] = useState<QuickAddTargetReason | null>(
    null
  );
  const [savedPartial, setSavedPartial] = useState(false);
  const [editingSavedItemId, setEditingSavedItemId] = useState<string | null>(
    null
  );
  const [movingList, setMovingList] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [autoClosing, setAutoClosing] = useState(false);
  const [closeBlocked, setCloseBlocked] = useState(false);

  const autoSaveStartedRef = useRef(false);
  const isMountedRef = useRef(true);
  const closeTimerRef = useRef<number | null>(null);
  const closeCheckTimerRef = useRef<number | null>(null);
  const scrapeAbortRef = useRef<AbortController | null>(null);

  const cancelAutoClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (closeCheckTimerRef.current !== null) {
      window.clearTimeout(closeCheckTimerRef.current);
      closeCheckTimerRef.current = null;
    }
    setAutoClosing(false);
  }, []);

  const attemptWindowClose = useCallback(() => {
    cancelAutoClose();
    window.close();
    closeCheckTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current && !window.closed) {
        setCloseBlocked(true);
      }
    }, 250);
  }, [cancelAutoClose]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelAutoClose();
      scrapeAbortRef.current?.abort();
      scrapeAbortRef.current = null;
    };
  }, [cancelAutoClose]);

  const handleUploadFile = async (file: File) => {
    setUploadingImage(true);
    try {
      const res = await uploadImageFile(file);
      if (res.imageUrl) {
        setImageUrl(res.imageUrl);
        setImageCandidates((prev) =>
          prev.includes(res.imageUrl!) ? prev : [res.imageUrl!, ...prev]
        );
        toast("Photo attached!", "success");
      } else {
        toast(res.error || "Could not upload photo", "error");
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const runScrape = useCallback(
    async (rawUrl: string, fallbackTitle: string) => {
      if (!rawUrl.trim()) return;
      scrapeAbortRef.current?.abort();
      const controller = new AbortController();
      scrapeAbortRef.current = controller;
      setScraping(true);
      setScrapeWarning("");
      setImageCandidates([]);
      try {
        const res = await fetch("/api/scrape", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: rawUrl, title: fallbackTitle }),
          signal: controller.signal,
        });
        const data = (await res.json()) as ScrapedMetadata & { error?: string };
        if (controller.signal.aborted || !isMountedRef.current) return;
        if (!res.ok) {
          setScrapeWarning(
            data.error || `Could not preview that link (HTTP ${res.status})`
          );
          return;
        }
        setUrl(data.url);
        if (data.title) setTitle(data.title);
        setImageCandidates(data.imageCandidates);
        if (data.imageUrl || data.imageCandidates.length > 0) {
          setImageUrl(data.imageUrl || data.imageCandidates[0]);
        } else {
          setImageUrl("");
        }
        if (data.priceText) setPriceText(data.priceText);
        if (data.storeName) setStoreName(data.storeName);
        if (data.partial) {
          setScrapeWarning(
            "This store limits automated previews — review the details below, or upload / paste (Ctrl+V) a product image."
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted && isMountedRef.current) {
          setScrapeWarning("Network error while loading link preview.");
        }
      } finally {
        if (scrapeAbortRef.current === controller) {
          scrapeAbortRef.current = null;
          if (isMountedRef.current) {
            setScraping(false);
          }
        }
      }
    },
    []
  );

  // Manual/review flow: scrape metadata when entering directly with URL & no pre-extracted image
  useEffect(() => {
    if (shouldAutoSave) return;
    if (initialUrl && !initialImageUrl) {
      runScrape(initialUrl, initialTitle);
    }
  }, [shouldAutoSave, initialUrl, initialTitle, initialImageUrl, runScrape]);

  // Instant auto-save flow when opening via Bookmarklet or Share Sheet
  useEffect(() => {
    if (!shouldAutoSave || autoSaveStartedRef.current) return;
    autoSaveStartedRef.current = true;

    const runAutoSave = async () => {
      try {
        const res = await fetch("/api/quick-add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: initialUrl || undefined,
            title: initialTitle || undefined,
            imageUrl: initialImageUrl || undefined,
            priceText: initialPrice || undefined,
            storeName: initialStore || undefined,
          }),
        });
        const data = (await res.json()) as {
          item?: WishlistItem;
          list?: { id: string; title: string };
          targetReason?: QuickAddTargetReason;
          partial?: boolean;
          error?: string;
        };

        if (!isMountedRef.current) return;

        if (!res.ok || !data.item || !data.list) {
          setScrapeWarning(
            data.error ||
              "Could not auto-save link. Please review the details and save manually."
          );
          setPhase("form");
          if (initialUrl && !initialImageUrl) {
            runScrape(initialUrl, initialTitle);
          }
          return;
        }

        setSavedItem(data.item);
        setSavedList(data.list);
        setSavedReason(data.targetReason || null);
        setSavedPartial(Boolean(data.partial));
        setTargetListId(data.list.id);
        setUrl(data.item.url);
        setTitle(data.item.title);
        setImageUrl(data.item.imageUrl);
        setImageCandidates(data.item.imageUrl ? [data.item.imageUrl] : []);
        setPriceText(data.item.priceText);
        setStoreName(data.item.storeName);
        setAvailableLists((prev) =>
          prev.some((l) => l.id === data.list!.id)
            ? prev
            : [
                {
                  id: data.list!.id,
                  title: data.list!.title,
                  priorityMode: "tiers",
                },
                ...prev,
              ]
        );
        setPhase("saved");
        toast(`Saved to ${data.list.title}`, "success");

        if (popupMode && !data.partial) {
          setAutoClosing(true);
          closeTimerRef.current = window.setTimeout(() => {
            window.close();
            closeCheckTimerRef.current = window.setTimeout(() => {
              if (isMountedRef.current && !window.closed) {
                setAutoClosing(false);
                setCloseBlocked(true);
              }
            }, 250);
          }, 1800);
        }
      } catch {
        if (!isMountedRef.current) return;
        setScrapeWarning(
          "Network error while auto-saving. Please review and try saving manually."
        );
        setPhase("form");
      }
    };

    runAutoSave();
  }, [
    shouldAutoSave,
    popupMode,
    initialUrl,
    initialTitle,
    initialImageUrl,
    initialPrice,
    initialStore,
    runScrape,
    toast,
  ]);

  const selectedListPriorityMode: PriorityMode =
    availableLists.find((l) => l.id === targetListId)?.priorityMode ?? "tiers";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast("Please enter an item title", "error");
      return;
    }

    setSaving(true);
    try {
      if (editingSavedItemId) {
        const patchBody: Record<string, unknown> = {
          listId: targetListId || undefined,
          title: title.trim(),
          url: url.trim(),
          imageUrl: imageUrl.trim(),
          priceText: priceText.trim(),
          storeName: storeName.trim(),
          notes: notes.trim(),
        };
        if (selectedListPriorityMode === "tiers") {
          patchBody.priority = priority;
        }
        const res = await fetch(`/api/items/${editingSavedItemId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchBody),
        });
        const data = (await res.json()) as {
          item?: WishlistItem;
          error?: string;
        };
        if (!res.ok || !data.item) {
          toast(data.error || "Could not update saved item", "error");
          return;
        }
        const matched = availableLists.find((l) => l.id === data.item!.listId);
        setSavedItem(data.item);
        setSavedList({
          id: data.item.listId,
          title: matched?.title || savedList?.title || "Wishlist",
        });
        setSavedPartial(false);
        setEditingSavedItemId(null);
        setPhase("saved");
        toast("Saved item updated!", "success");
        return;
      }

      if (!targetListId) {
        const quickAddBody: Record<string, unknown> = {
          url: url.trim() || undefined,
          title: title.trim(),
          imageUrl: imageUrl.trim() || undefined,
          priceText: priceText.trim() || undefined,
          storeName: storeName.trim() || undefined,
          notes: notes.trim(),
        };
        if (selectedListPriorityMode === "tiers") {
          quickAddBody.priority = priority;
        }
        const res = await fetch("/api/quick-add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(quickAddBody),
        });
        const data = (await res.json()) as {
          item?: WishlistItem;
          list?: { id: string; title: string };
          targetReason?: QuickAddTargetReason;
          error?: string;
        };
        if (!res.ok || !data.item || !data.list) {
          toast(data.error || "Could not save item", "error");
          return;
        }
        setSavedItem(data.item);
        setSavedList(data.list);
        setSavedReason(data.targetReason || null);
        setSavedPartial(false);
        setTargetListId(data.list.id);
        setAvailableLists([
          { id: data.list.id, title: data.list.title, priorityMode: "tiers" },
        ]);
        setPhase("saved");
        toast(`Added to ${data.list.title}!`, "success");
        return;
      }

      const res = await fetch(`/api/lists/${targetListId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          url: url.trim(),
          imageUrl: imageUrl.trim(),
          priceText: priceText.trim(),
          storeName: storeName.trim(),
          priority: selectedListPriorityMode === "tiers" ? priority : "normal",
          notes: notes.trim(),
        }),
      });

      const data = (await res.json()) as {
        item?: WishlistItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        toast(data.error || "Could not save item", "error");
        return;
      }

      const matched = availableLists.find((l) => l.id === targetListId);
      setSavedItem(data.item);
      setSavedList({
        id: targetListId,
        title: matched?.title || "Wishlist",
      });
      setSavedReason(null);
      setSavedPartial(false);
      setPhase("saved");
      toast(`Added to ${matched?.title || "your wishlist"}!`, "success");
    } catch {
      toast("Network error while saving item", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleMoveList = async (newListId: string) => {
    cancelAutoClose();
    if (!savedItem || !newListId || newListId === savedList?.id) return;
    setMovingList(true);
    try {
      const res = await fetch(`/api/items/${savedItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listId: newListId }),
      });
      const data = (await res.json()) as { item?: WishlistItem; error?: string };
      if (!res.ok || !data.item) {
        toast(data.error || "Could not move item", "error");
        return;
      }
      const target = availableLists.find((l) => l.id === newListId);
      setSavedItem(data.item);
      setSavedList({ id: newListId, title: target?.title || "Wishlist" });
      setTargetListId(newListId);
      setSavedReason(null);
      toast(`Moved to ${target?.title || "wishlist"}`, "success");
    } catch {
      toast("Network error while moving item", "error");
    } finally {
      setMovingList(false);
    }
  };

  const handleUndoSave = async () => {
    cancelAutoClose();
    if (!savedItem) return;
    setUndoing(true);
    try {
      const res = await fetch(`/api/items/${savedItem.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast("Could not remove saved item", "error");
        return;
      }
      toast("Removed from wishlist", "info");
      if (popupMode) {
        attemptWindowClose();
      } else {
        setSavedItem(null);
        setSavedList(null);
        setEditingSavedItemId(null);
        setUrl("");
        setTitle("");
        setImageUrl("");
        setImageCandidates([]);
        setPriceText("");
        setStoreName("");
        setNotes("");
        setPhase("form");
        router.replace("/share");
      }
    } catch {
      toast("Network error while removing saved item", "error");
    } finally {
      setUndoing(false);
    }
  };

  const enterEditSavedItem = () => {
    cancelAutoClose();
    if (!savedItem) return;
    setEditingSavedItemId(savedItem.id);
    setUrl(savedItem.url);
    setTitle(savedItem.title);
    setImageUrl(savedItem.imageUrl);
    setImageCandidates(savedItem.imageUrl ? [savedItem.imageUrl] : []);
    setPriceText(savedItem.priceText);
    setStoreName(savedItem.storeName);
    setPriority(savedItem.priority);
    setNotes(savedItem.notes);
    setTargetListId(savedItem.listId);
    setPhase("form");
  };

  const reasonLabel = getReasonLabel(savedReason);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      {popupMode ? (
        <header className="sticky top-0 z-40 flex h-11 items-center justify-between border-b border-border bg-surface/95 px-3.5 backdrop-blur-md">
          <div className="flex items-center gap-2 text-sm font-bold tracking-tight text-fg">
            <WishdeckLogo className="h-6 w-6 shrink-0" />
            <span>Wishdeck Quick-Add</span>
          </div>
          <button
            type="button"
            onClick={attemptWindowClose}
            aria-label="Close popup"
            className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
      ) : (
        <Navbar user={user} />
      )}

      <main
        className={`mx-auto max-w-xl ${
          popupMode ? "px-3.5 py-3.5" : "px-4 py-8 sm:py-12"
        }`}
      >
        {phase === "auto_saving" && (
          <div className="space-y-3 rounded-2xl border border-border bg-surface p-6 text-center shadow-sm">
            <Loader2 className="mx-auto h-10 w-10 animate-spin text-accent" />
            <h1 className="text-lg font-bold text-fg">
              Saving to{" "}
              {resolvedTarget ? resolvedTarget.title : "your wishlist"}…
            </h1>
            <p className="truncate text-xs text-muted">
              {initialTitle || initialUrl}
            </p>
          </div>
        )}

        {phase === "saved" && savedItem && savedList && (
          <div
            className={`space-y-4 rounded-2xl border border-border bg-surface shadow-sm ${
              popupMode ? "p-4" : "p-6"
            }`}
          >
            <div className="flex items-start gap-3">
              {savedItem.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={savedItem.imageUrl}
                  alt={savedItem.title}
                  className="h-14 w-14 shrink-0 rounded-xl border border-border object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted">
                  <Gift className="h-6 w-6" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-purchased">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved to {savedList.title}
                  </span>
                  {reasonLabel && (
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
                      {reasonLabel}
                    </span>
                  )}
                </div>
                <h1 className="mt-1 line-clamp-2 text-sm font-bold text-fg sm:text-base">
                  {savedItem.title}
                </h1>
                {(savedItem.priceText || savedItem.storeName) && (
                  <p className="mt-0.5 text-xs text-muted">
                    {[savedItem.priceText, savedItem.storeName]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </div>

            {savedPartial && (
              <div className="flex items-start gap-2 rounded-xl border border-reserved/40 bg-reserved-soft px-3 py-2 text-xs text-fg">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-reserved" />
                <span>
                  Added to <strong>{savedList.title}</strong>! This store hid
                  preview photos from automated fetch — tap{" "}
                  <strong>Edit / Add Photo</strong> if you want to paste a
                  screenshot.
                </span>
              </div>
            )}

            {autoClosing && (
              <div className="flex items-center justify-between rounded-xl bg-surface-2/70 px-3 py-2 text-xs text-muted">
                <span>Returning to your page…</span>
                <button
                  type="button"
                  onClick={cancelAutoClose}
                  className="font-semibold text-accent hover:underline"
                >
                  Keep open
                </button>
              </div>
            )}

            {closeBlocked && (
              <p className="rounded-xl bg-surface-2/70 px-3 py-2 text-xs text-muted">
                Saved! You can close this tab or navigate back to return to
                shopping.
              </p>
            )}

            {availableLists.length > 1 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="saved-move-list"
                  className="shrink-0 text-xs font-medium text-muted"
                >
                  Wishlist:
                </label>
                <select
                  id="saved-move-list"
                  value={savedList.id}
                  disabled={movingList}
                  onFocus={cancelAutoClose}
                  onChange={(e) => handleMoveList(e.target.value)}
                  className="flex-1 rounded-xl border border-border bg-bg px-3 py-1.5 text-xs text-fg"
                >
                  {availableLists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
                {movingList && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted" />
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={enterEditSavedItem}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-fg hover:bg-surface-2"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit / Add Photo
              </button>
              <button
                type="button"
                disabled={undoing}
                onClick={handleUndoSave}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-danger hover:bg-danger-soft disabled:opacity-50"
              >
                {undoing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Undo2 className="h-3.5 w-3.5" />
                )}
                Undo
              </button>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Link
                  href={`/lists/${savedList.id}`}
                  target={popupMode ? "_blank" : undefined}
                  onClick={cancelAutoClose}
                  className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-fg hover:bg-surface-2"
                >
                  Open List
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                {popupMode ? (
                  <button
                    type="button"
                    onClick={attemptWindowClose}
                    className="rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
                  >
                    Done
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSavedItem(null);
                      setSavedList(null);
                      setEditingSavedItemId(null);
                      setUrl("");
                      setTitle("");
                      setImageUrl("");
                      setImageCandidates([]);
                      setPriceText("");
                      setStoreName("");
                      setNotes("");
                      setPhase("form");
                      router.replace("/share");
                    }}
                    className="rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
                  >
                    Add Another
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {phase === "form" && (
          <div
            className={`rounded-2xl border border-border bg-surface shadow-sm ${
              popupMode ? "p-4" : "p-5 sm:p-6"
            }`}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h1 className="text-lg font-bold text-fg sm:text-xl">
                  {editingSavedItemId
                    ? "Edit Saved Item"
                    : "Save Shared Link"}
                </h1>
                <p className="mt-0.5 text-xs text-muted">
                  {editingSavedItemId
                    ? "Attach a photo, move lists, or add notes."
                    : "Review details before saving to your wishlist."}
                </p>
              </div>
              {editingSavedItemId && savedItem && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSavedItemId(null);
                    setPhase("saved");
                  }}
                  className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-muted hover:text-fg"
                >
                  Cancel
                </button>
              )}
            </div>

            <form
              onSubmit={handleSave}
              onPaste={(e) => {
                const imgFile = findClipboardImageFile(e.clipboardData);
                if (imgFile) {
                  e.preventDefault();
                  handleUploadFile(imgFile);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="share-url"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  Product Link
                </label>
                <div className="flex gap-2">
                  <input
                    id="share-url"
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
                  />
                  <button
                    type="button"
                    disabled={!url.trim() || scraping}
                    onClick={() => runScrape(url, title)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-semibold text-fg"
                  >
                    {scraping ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4 text-accent" />
                    )}
                    Fetch
                  </button>
                </div>
              </div>

              {scrapeWarning && (
                <div className="flex items-start gap-2 rounded-xl border border-reserved/40 bg-reserved-soft px-3 py-2 text-xs text-fg">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-reserved" />
                  <span>{scrapeWarning}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[120px_1fr]">
                <ImagePreviewPicker
                  imageUrl={imageUrl}
                  imageCandidates={imageCandidates}
                  title={title}
                  scraping={scraping}
                  uploading={uploadingImage}
                  onSelectImage={setImageUrl}
                  onUploadFile={handleUploadFile}
                  sizeClassName="aspect-square w-full max-w-[120px]"
                />

                <div className="flex-1 space-y-2.5">
                  <div>
                    <label
                      htmlFor="share-title"
                      className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                    >
                      Title *
                    </label>
                    <input
                      id="share-title"
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={priceText}
                      onChange={(e) => setPriceText(e.target.value)}
                      placeholder="Price ($29.99)"
                      aria-label="Price"
                      className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-xs text-fg"
                    />
                    <input
                      type="text"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="Store"
                      aria-label="Store name"
                      className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-xs text-fg"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="share-image-url"
                      className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                    >
                      Image URL
                    </label>
                    <input
                      id="share-image-url"
                      type="text"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://... or upload photo"
                      className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-xs text-fg"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="share-list"
                    className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                  >
                    Destination List
                  </label>
                  <select
                    id="share-list"
                    value={targetListId}
                    onChange={(e) => setTargetListId(e.target.value)}
                    className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg"
                  >
                    {availableLists.length === 0 ? (
                      <option value="">My Wishlist (auto-created)</option>
                    ) : (
                      availableLists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.title}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
                    Priority
                  </span>
                  {selectedListPriorityMode === "numerical" ? (
                    <p className="rounded-xl border border-border bg-surface-2/50 px-3 py-2 text-xs text-muted">
                      Ranked #1–#N by drag order on the wishlist.
                    </p>
                  ) : (
                    <select
                      id="share-priority"
                      aria-label="Priority"
                      value={priority}
                      onChange={(e) =>
                        setPriority(e.target.value as ItemPriority)
                      }
                      className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg"
                    >
                      <option value="normal">Normal</option>
                      <option value="must_have">Must Have ★</option>
                      <option value="low">Nice to Have</option>
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="share-notes"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  Notes
                </label>
                <input
                  id="share-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Color, size, or variant..."
                  className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
                />
              </div>

              <button
                type="submit"
                disabled={saving || scraping}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingSavedItemId ? "Save Changes" : "Save to Wishlist"}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
