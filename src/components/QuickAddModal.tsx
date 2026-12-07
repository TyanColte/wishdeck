"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  findClipboardImageFile,
  ImagePreviewPicker,
  uploadImageFile,
} from "@/components/ImagePreviewPicker";
import { ModalDialog } from "@/components/ModalDialog";
import { useToast } from "@/components/ToastProvider";
import type {
  ItemPriority,
  PriorityMode,
  ScrapedMetadata,
  SerializedItem,
  WishlistSummary,
} from "@/lib/types";

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
  lists?: WishlistSummary[];
  defaultListId?: string;
  priorityMode?: PriorityMode;
  editItem?: SerializedItem | null;
  initialUrl?: string;
  initialTitle?: string;
  onSaved: (item: SerializedItem, listId: string) => void;
}

export function QuickAddModal({
  open,
  onClose,
  lists,
  defaultListId,
  priorityMode,
  editItem,
  initialUrl,
  initialTitle,
  onSaved,
}: QuickAddModalProps) {
  const { toast } = useToast();
  const [targetListId, setTargetListId] = useState(
    defaultListId || lists?.[0]?.id || ""
  );
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageCandidates, setImageCandidates] = useState<string[]>([]);
  const [priceText, setPriceText] = useState("");
  const [storeName, setStoreName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [priority, setPriority] = useState<ItemPriority>("normal");
  const [notes, setNotes] = useState("");
  const [scraping, setScraping] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [scrapeWarning, setScrapeWarning] = useState("");
  const [saving, setSaving] = useState(false);

  const listsRef = useRef(lists);
  listsRef.current = lists;
  const scrapeAbortRef = useRef<AbortController | null>(null);
  const prevOpenRef = useRef(false);
  const prevEditItemIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      scrapeAbortRef.current?.abort();
      scrapeAbortRef.current = null;
    };
  }, []);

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
    async (rawInput: string, fallbackTitle?: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;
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
          body: JSON.stringify({ url: trimmed, title: fallbackTitle || "" }),
          signal: controller.signal,
        });
        const data = (await res.json()) as ScrapedMetadata & { error?: string };
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setScrapeWarning(
            data.error || `Could not inspect that link (HTTP ${res.status})`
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
        if (!controller.signal.aborted) {
          setScrapeWarning("Network error while fetching preview.");
        }
      } finally {
        if (scrapeAbortRef.current === controller) {
          scrapeAbortRef.current = null;
          setScraping(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    const prevEditId = prevEditItemIdRef.current;
    const nextEditId = editItem?.id ?? null;

    if (!open) {
      prevOpenRef.current = false;
      prevEditItemIdRef.current = null;
      scrapeAbortRef.current?.abort();
      scrapeAbortRef.current = null;
      setScraping(false);
      return;
    }

    const justOpened = !wasOpen;
    const editItemChangedWhileOpen = wasOpen && nextEditId !== prevEditId;
    prevOpenRef.current = true;
    prevEditItemIdRef.current = nextEditId;

    if (!justOpened && !editItemChangedWhileOpen) {
      return;
    }

    setScrapeWarning("");

    if (editItem) {
      setTargetListId(editItem.listId);
      setUrl(editItem.url);
      setTitle(editItem.title);
      setImageUrl(editItem.imageUrl);
      setImageCandidates(editItem.imageUrl ? [editItem.imageUrl] : []);
      setPriceText(editItem.priceText);
      setStoreName(editItem.storeName);
      setQuantity(editItem.quantity);
      setPriority(editItem.priority);
      setNotes(editItem.notes);
      return;
    }

    setTargetListId(defaultListId || listsRef.current?.[0]?.id || "");
    setUrl(initialUrl || "");
    setTitle(initialTitle || "");
    setImageUrl("");
    setImageCandidates([]);
    setPriceText("");
    setStoreName("");
    setQuantity(1);
    setPriority("normal");
    setNotes("");

    if (initialUrl) {
      runScrape(initialUrl, initialTitle);
    }
  }, [open, editItem, defaultListId, initialUrl, initialTitle, runScrape]);

  const activePriorityMode: PriorityMode =
    priorityMode ??
    lists?.find((l) => l.id === (editItem ? editItem.listId : targetListId))
      ?.priorityMode ??
    "tiers";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast("Please enter an item title", "error");
      return;
    }
    const listId = editItem ? editItem.listId : targetListId;
    if (editItem && !listId) {
      toast("Please choose a destination wishlist", "error");
      return;
    }

    setSaving(true);
    try {
      if (!editItem && !targetListId) {
        const quickAddPayload: Record<string, unknown> = {
          title: title.trim(),
          url: url.trim() || undefined,
          imageUrl: imageUrl.trim() || undefined,
          priceText: priceText.trim() || undefined,
          storeName: storeName.trim() || undefined,
          quantity,
          notes: notes.trim(),
        };
        if (activePriorityMode === "tiers") {
          quickAddPayload.priority = priority;
        }
        const res = await fetch("/api/quick-add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(quickAddPayload),
        });
        const data = (await res.json()) as {
          item?: SerializedItem;
          list?: { id: string; title: string };
          error?: string;
        };
        if (!res.ok || !data.item || !data.list) {
          toast(data.error || "Could not save item", "error");
          return;
        }
        toast(`Added to ${data.list.title}!`, "success");
        onSaved(
          { ...data.item, claimSummary: data.item.claimSummary ?? null },
          data.list.id
        );
        onClose();
        return;
      }

      const endpoint = editItem
        ? `/api/items/${editItem.id}`
        : `/api/lists/${listId}/items`;
      const method = editItem ? "PATCH" : "POST";

      const payload: Record<string, unknown> = {
        title: title.trim(),
        url: url.trim(),
        imageUrl: imageUrl.trim(),
        priceText: priceText.trim(),
        storeName: storeName.trim(),
        quantity,
        notes: notes.trim(),
      };
      if (activePriorityMode === "tiers") {
        payload.priority = priority;
      } else if (!editItem) {
        payload.priority = "normal";
      }

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        item?: SerializedItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        toast(data.error || "Could not save item", "error");
        return;
      }

      toast(editItem ? "Item updated" : "Added to wishlist!", "success");
      onSaved(data.item, listId);
      onClose();
    } catch {
      toast("Failed to save item", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="quick-add-dialog-title"
      title={editItem ? "Edit Wishlist Item" : "Add Wishlist Item"}
      subtitle="Paste a product link to auto-fill title, price, and image — or type details manually."
      maxWidthClass="w-full max-w-2xl"
    >
      <form
        onSubmit={handleSubmit}
        onPaste={(e) => {
          const imgFile = findClipboardImageFile(e.clipboardData);
          if (imgFile) {
            e.preventDefault();
            handleUploadFile(imgFile);
          }
        }}
        className="space-y-4"
      >
        {/* Link Scraper Row */}
        <div>
          <label
            htmlFor="item-url-input"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted"
          >
            Product Link
          </label>
          <div className="flex gap-2">
            <input
              id="item-url-input"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.amazon.com/..."
              autoFocus={!editItem}
              className="flex-1 rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg placeholder:text-muted"
            />
            <button
              type="button"
              disabled={!url.trim() || scraping}
              onClick={() => runScrape(url, title)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-sm font-medium text-fg transition hover:bg-surface-2/80 disabled:opacity-50"
            >
              {scraping ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 text-accent" />
              )}
              {scraping ? "Fetching..." : "Fetch"}
            </button>
          </div>
        </div>

        {scrapeWarning && (
          <div className="flex items-start gap-2 rounded-xl border border-reserved/40 bg-reserved-soft px-3.5 py-2.5 text-xs text-fg">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-reserved" />
            <span>{scrapeWarning}</span>
          </div>
        )}

        {/* Image Preview & Candidate Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[140px_1fr]">
          <ImagePreviewPicker
            imageUrl={imageUrl}
            imageCandidates={imageCandidates}
            title={title}
            scraping={scraping}
            uploading={uploadingImage}
            onSelectImage={setImageUrl}
            onUploadFile={handleUploadFile}
          />

          <div className="space-y-3">
            <div>
              <label
                htmlFor="item-title-input"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
              >
                Item Title *
              </label>
              <input
                id="item-title-input"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Sony WH-1000XM5 Wireless Headphones"
                className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="item-price-input"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  Price
                </label>
                <input
                  id="item-price-input"
                  type="text"
                  value={priceText}
                  onChange={(e) => setPriceText(e.target.value)}
                  placeholder="$49.99"
                  className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
                />
              </div>
              <div>
                <label
                  htmlFor="item-store-input"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  Store / Source
                </label>
                <input
                  id="item-store-input"
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="Amazon, Etsy..."
                  className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="item-image-input"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
              >
                Image URL
              </label>
              <input
                id="item-image-input"
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... (cached locally on save)"
                className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-xs text-fg"
              />
            </div>
          </div>
        </div>

        {/* List, Quantity & Priority */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {!editItem && lists && lists.length > 0 && (
            <div>
              <label
                htmlFor="item-list-select"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
              >
                Save to List
              </label>
              <select
                id="item-list-select"
                value={targetListId}
                onChange={(e) => setTargetListId(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg"
              >
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="item-qty-input"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Quantity Desired
            </label>
            <input
              id="item-qty-input"
              type="number"
              min={1}
              max={99}
              value={quantity}
              onChange={(e) =>
                setQuantity(Math.max(1, Number(e.target.value) || 1))
              }
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
              Priority
            </span>
            {activePriorityMode === "numerical" ? (
              <p className="rounded-xl border border-border bg-surface-2/50 px-3 py-2 text-xs text-muted">
                Ranked #1–#N by drag order on the wishlist.
              </p>
            ) : (
              <select
                id="item-priority-select"
                aria-label="Priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as ItemPriority)}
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
            htmlFor="item-notes-input"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
          >
            Notes (Size, Color, Variant)
          </label>
          <textarea
            id="item-notes-input"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Size Medium, Midnight Blue, or anything helpful for gift givers"
            className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {/^https?:\/\//i.test(url.trim()) && (
              <a
                href={url.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-accent"
              >
                Test link <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-fg transition hover:bg-surface-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || scraping}
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editItem ? "Save Changes" : "Add to List"}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
