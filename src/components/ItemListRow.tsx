"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  GripVertical,
  Loader2,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { ItemPriority, SerializedItem } from "@/lib/types";

export interface QuickPatchPayload {
  title?: string;
  priceText?: string;
  storeName?: string;
  notes?: string;
  quantity?: number;
  priority?: ItemPriority;
}

interface ItemListRowProps {
  item: SerializedItem;
  isOwner: boolean;
  claimsHidden: boolean;
  canClaim: boolean;
  canDrag?: boolean;
  isDragging?: boolean;
  rowRef?: (el: HTMLDivElement | null) => void;
  handleRef?: (el: HTMLButtonElement | null) => void;
  onDragHandlePointerDown?: (
    e: React.PointerEvent<HTMLButtonElement>,
    itemId: string
  ) => void;
  onKeyboardMove?: (itemId: string, direction: "up" | "down") => void;
  onQuickPatch?: (
    itemId: string,
    patch: QuickPatchPayload
  ) => Promise<boolean>;
  isRefreshing?: boolean;
  onRefresh?: (itemId: string) => void;
  onEdit?: (item: SerializedItem) => void;
  onDelete?: (itemId: string) => void;
  onOpenClaim?: (item: SerializedItem) => void;
  onUpgradeClaim?: (itemId: string, claimId: string) => Promise<void>;
  onReleaseClaim?: (itemId: string, claimId: string) => Promise<void>;
}

export function ItemListRow({
  item,
  isOwner,
  claimsHidden,
  canClaim,
  canDrag = false,
  isDragging = false,
  rowRef,
  handleRef,
  onDragHandlePointerDown,
  onKeyboardMove,
  onQuickPatch,
  isRefreshing = false,
  onRefresh,
  onEdit,
  onDelete,
  onOpenClaim,
  onUpgradeClaim,
  onReleaseClaim,
}: ItemListRowProps) {
  const [imgError, setImgError] = useState(false);
  const [inlineEditing, setInlineEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.title);
  const [draftPrice, setDraftPrice] = useState(item.priceText);
  const [draftStore, setDraftStore] = useState(item.storeName);
  const [draftQty, setDraftQty] = useState(item.quantity);
  const [draftPriority, setDraftPriority] = useState<ItemPriority>(
    item.priority
  );
  const [draftNotes, setDraftNotes] = useState(item.notes);
  const [savingInline, setSavingInline] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);

  useEffect(() => {
    setImgError(false);
  }, [item.imageUrl]);

  useEffect(() => {
    if (!inlineEditing) {
      setDraftTitle(item.title);
      setDraftPrice(item.priceText);
      setDraftStore(item.storeName);
      setDraftQty(item.quantity);
      setDraftPriority(item.priority);
      setDraftNotes(item.notes);
    }
  }, [item, inlineEditing]);

  const summary = !claimsHidden ? item.claimSummary : null;
  const isFullyClaimed =
    summary !== null &&
    (summary.status === "purchased" || summary.status === "reserved");
  const myClaims = summary?.claims.filter((c) => c.isMine) ?? [];

  const monogram = (item.storeName || item.title || "W")
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const handleSaveInline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onQuickPatch || !draftTitle.trim()) return;
    setSavingInline(true);
    try {
      const ok = await onQuickPatch(item.id, {
        title: draftTitle.trim(),
        priceText: draftPrice.trim(),
        storeName: draftStore.trim(),
        quantity: draftQty,
        priority: draftPriority,
        notes: draftNotes.trim(),
      });
      if (ok) {
        setInlineEditing(false);
      }
    } finally {
      setSavingInline(false);
    }
  };

  if (inlineEditing && isOwner) {
    return (
      <div
        ref={rowRef}
        className="rounded-2xl border border-accent bg-surface p-4 shadow-sm"
      >
        <form
          onSubmit={handleSaveInline}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setInlineEditing(false);
            }
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Title
              </label>
              <input
                type="text"
                required
                autoFocus
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-sm text-fg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Price
              </label>
              <input
                type="text"
                value={draftPrice}
                onChange={(e) => setDraftPrice(e.target.value)}
                placeholder="$49.99"
                className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-sm text-fg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Store
              </label>
              <input
                type="text"
                value={draftStore}
                onChange={(e) => setDraftStore(e.target.value)}
                placeholder="Amazon"
                className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-sm text-fg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Qty
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={draftQty}
                onChange={(e) =>
                  setDraftQty(
                    Math.max(1, Math.min(99, Number(e.target.value) || 1))
                  )
                }
                className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-sm text-fg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Priority
              </label>
              <select
                value={draftPriority}
                onChange={(e) =>
                  setDraftPriority(e.target.value as ItemPriority)
                }
                className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-xs font-medium text-fg"
              >
                <option value="normal">Normal</option>
                <option value="must_have">Must Have ★</option>
                <option value="low">Nice to Have</option>
              </select>
            </div>
            <div className="sm:col-span-9">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Notes
              </label>
              <input
                type="text"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                placeholder="Size, color, variant..."
                className="w-full rounded-xl border border-border bg-bg px-3 py-1.5 text-sm text-fg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {onEdit ? (
              <button
                type="button"
                onClick={() => {
                  setInlineEditing(false);
                  onEdit(item);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-accent"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Edit URL or Image
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInlineEditing(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-2"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingInline}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-50"
              >
                {savingInline ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div
      ref={rowRef}
      className={`group flex flex-col gap-3 rounded-2xl border bg-surface p-3 shadow-xs transition sm:flex-row sm:items-center sm:gap-3.5 ${
        isDragging
          ? "relative z-20 scale-[1.01] border-accent shadow-lg ring-2 ring-accent/25"
          : "border-border hover:shadow-sm"
      } ${isFullyClaimed && !isOwner ? "bg-surface/85" : ""}`}
    >
      {/* Left group: Drag Handle + Thumbnail + Main Info */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {isOwner && (
          <button
            ref={handleRef}
            type="button"
            disabled={!canDrag}
            data-dragging={isDragging ? "true" : "false"}
            onPointerDown={(e) => {
              if (canDrag && onDragHandlePointerDown) {
                onDragHandlePointerDown(e, item.id);
              }
            }}
            onKeyDown={(e) => {
              if (!canDrag || !onKeyboardMove) return;
              if (e.key === "ArrowUp") {
                e.preventDefault();
                onKeyboardMove(item.id, "up");
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                onKeyboardMove(item.id, "down");
              }
            }}
            title={
              canDrag
                ? "Drag to reorder (or use Arrow Up / Down keys)"
                : "Switch sort to Custom Order to drag & reorder"
            }
            aria-label={`Reorder ${item.title}. Drag or use Up and Down arrow keys to move.`}
            className={`drag-handle flex h-10 w-8 shrink-0 items-center justify-center rounded-xl transition ${
              canDrag
                ? "text-muted hover:bg-surface-2 hover:text-fg"
                : "cursor-not-allowed text-muted/35"
            }`}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}

        {/* Compact Thumbnail */}
        <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-surface-2">
          {item.imageUrl && !imgError ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.imageUrl}
              alt={item.title}
              loading="lazy"
              onError={() => setImgError(true)}
              className={`h-full w-full object-contain p-1 ${
                isFullyClaimed && !isOwner ? "opacity-55 grayscale-[30%]" : ""
              }`}
            />
          ) : (
            <span className="text-xs font-bold text-accent">{monogram}</span>
          )}
        </div>

        {/* Title, Meta, Notes */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {item.priority === "must_have" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-fg">
                <Star className="h-2.5 w-2.5 fill-current" />
                Must Have
              </span>
            )}
            <h3 className="truncate text-sm font-semibold text-fg">
              {item.title}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {item.priceText && (
              <span className="font-bold text-fg">{item.priceText}</span>
            )}
            <span>{item.storeName || "Link"}</span>
            {item.quantity > 1 && <span>· Qty {item.quantity}</span>}

            {summary && (
              <>
                {summary.status === "purchased" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-purchased-soft px-2 py-0.5 text-[11px] font-semibold text-purchased">
                    <CheckCircle2 className="h-3 w-3" />
                    Purchased
                  </span>
                ) : summary.status === "reserved" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-reserved-soft px-2 py-0.5 text-[11px] font-semibold text-reserved">
                    <Clock className="h-3 w-3" />
                    Reserved
                  </span>
                ) : summary.status === "partial" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-reserved-soft px-2 py-0.5 text-[11px] font-semibold text-reserved">
                    <Gift className="h-3 w-3" />
                    {summary.remaining} left
                  </span>
                ) : (
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
                    Available
                  </span>
                )}
              </>
            )}
          </div>

          {item.notes && (
            <p className="line-clamp-2 whitespace-pre-wrap text-xs text-muted">
              {item.notes}
            </p>
          )}

          {summary && summary.claims.length > 0 && (
            <p className="text-[11px] text-muted">
              {summary.claims
                .map(
                  (c) =>
                    `${c.status === "purchased" ? "Purchased" : "Reserved"} by ${
                      c.isMine ? `${c.claimerName} (You)` : c.claimerName
                    }${c.note ? ` (“${c.note}”)` : ""}`
                )
                .join(" · ")}
            </p>
          )}
        </div>
      </div>

      {/* Right group: Actions & Quick-Edit Tools */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 sm:shrink-0">
        {item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface-2/60 px-2.5 py-1.5 text-xs font-semibold text-fg transition hover:bg-surface-2"
          >
            <span className="hidden md:inline">Store</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}

        {/* Owner Quick-Edit Tools */}
        {isOwner && onQuickPatch && (
          <>
            <button
              type="button"
              onClick={() =>
                onQuickPatch(item.id, {
                  priority:
                    item.priority === "must_have" ? "normal" : "must_have",
                })
              }
              title={
                item.priority === "must_have"
                  ? "Remove Must Have star"
                  : "Mark as Must Have"
              }
              aria-label="Toggle Must Have priority"
              aria-pressed={item.priority === "must_have"}
              className={`rounded-xl border px-2 py-1.5 transition ${
                item.priority === "must_have"
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-border text-muted hover:bg-surface-2 hover:text-fg"
              }`}
            >
              <Star
                className={`h-3.5 w-3.5 ${
                  item.priority === "must_have" ? "fill-current" : ""
                }`}
              />
            </button>

            <div
              className="inline-flex items-center rounded-xl border border-border bg-bg"
              aria-label="Quantity"
            >
              <button
                type="button"
                disabled={item.quantity <= 1}
                onClick={() =>
                  onQuickPatch(item.id, {
                    quantity: Math.max(1, item.quantity - 1),
                  })
                }
                aria-label="Decrease quantity"
                className="px-1.5 py-1.5 text-muted transition hover:text-fg disabled:opacity-30"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[1.5rem] text-center text-xs font-semibold text-fg">
                {item.quantity}
              </span>
              <button
                type="button"
                disabled={item.quantity >= 99}
                onClick={() =>
                  onQuickPatch(item.id, {
                    quantity: Math.min(99, item.quantity + 1),
                  })
                }
                aria-label="Increase quantity"
                className="px-1.5 py-1.5 text-muted transition hover:text-fg disabled:opacity-30"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            {isOwner && item.url && onRefresh && (
              <button
                type="button"
                disabled={isRefreshing}
                onClick={() => onRefresh(item.id)}
                title="Fix match — re-fetch title, photo, and price from URL"
                aria-label={`Fix match for ${item.title}`}
                className="inline-flex items-center gap-1 rounded-xl border border-border px-2.5 py-1.5 text-xs font-medium text-fg transition hover:bg-surface-2 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                />
                <span className="hidden lg:inline">Fix Match</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setInlineEditing(true)}
              title="Quick edit inline"
              className="inline-flex items-center gap-1 rounded-xl border border-border px-2.5 py-1.5 text-xs font-medium text-fg transition hover:bg-surface-2"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quick Edit</span>
            </button>
          </>
        )}

        {isOwner && onEdit && (
          <button
            type="button"
            onClick={() => onEdit(item)}
            title="Full edit (URL, image, details)"
            aria-label={`Full edit ${item.title}`}
            className="rounded-xl border border-border p-1.5 text-muted transition hover:bg-surface-2 hover:text-fg"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        )}

        {isOwner &&
          onDelete &&
          (confirmDelete ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete(item.id);
                }}
                className="rounded-lg bg-danger px-2.5 py-1 text-xs font-semibold text-white"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-surface-2"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${item.title}`}
              className="rounded-xl border border-border p-1.5 text-muted transition hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ))}

        {/* Shopper Claim Actions */}
        {canClaim && summary && summary.remaining > 0 && onOpenClaim && (
          <button
            type="button"
            onClick={() => onOpenClaim(item)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg shadow-xs transition hover:bg-accent-hover"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {summary.remaining < item.quantity
              ? `Claim (${summary.remaining} left)`
              : "Reserve / Bought"}
          </button>
        )}

        {myClaims.map((claim) => (
          <div key={claim.id} className="flex items-center gap-1.5">
            {claim.status === "reserved" && onUpgradeClaim && (
              <button
                type="button"
                disabled={busyClaimId === claim.id}
                onClick={async () => {
                  setBusyClaimId(claim.id);
                  try {
                    await onUpgradeClaim(item.id, claim.id);
                  } finally {
                    setBusyClaimId(null);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-purchased px-2.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                Purchased
              </button>
            )}
            {onReleaseClaim && (
              <button
                type="button"
                disabled={busyClaimId === claim.id}
                onClick={async () => {
                  setBusyClaimId(claim.id);
                  try {
                    await onReleaseClaim(item.id, claim.id);
                  } finally {
                    setBusyClaimId(null);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-border px-2.5 py-1.5 text-xs font-medium text-muted transition hover:bg-danger-soft hover:text-danger disabled:opacity-50"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Release
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
