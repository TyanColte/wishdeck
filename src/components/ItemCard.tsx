"use client";

import { memo, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ExternalLink,
  GripVertical,
  Pencil,
  RefreshCw,
  ShoppingBag,
  Trash2,
  Undo2,
} from "lucide-react";
import { ClaimStatusBadge } from "@/components/ListViewHelpers";
import {
  PriorityBadge,
  type PriorityBadgeMode,
} from "@/components/PriorityBadge";
import type { SerializedItem } from "@/lib/types";

interface ItemCardProps {
  item: SerializedItem;
  isOwner: boolean;
  claimsHidden: boolean;
  canClaim: boolean;
  priorityBadgeMode?: PriorityBadgeMode;
  priorityRank?: number;
  canDrag?: boolean;
  isDragging?: boolean;
  reorderModeLabel?: string;
  cardRef?: (el: HTMLElement | null) => void;
  handleRef?: (el: HTMLButtonElement | null) => void;
  onDragHandlePointerDown?: (
    e: React.PointerEvent<HTMLButtonElement>,
    itemId: string
  ) => void;
  onKeyboardMove?: (itemId: string, direction: "up" | "down") => void;
  isFirst?: boolean;
  isLast?: boolean;
  isRefreshing?: boolean;
  onRefresh?: (itemId: string) => void;
  onEdit?: (item: SerializedItem) => void;
  onDelete?: (itemId: string) => void;
  onMove?: (itemId: string, direction: "up" | "down") => void;
  onOpenClaim?: (item: SerializedItem) => void;
  onUpgradeClaim?: (itemId: string, claimId: string) => Promise<void>;
  onReleaseClaim?: (itemId: string, claimId: string) => Promise<void>;
}

export const ItemCard = memo(function ItemCard({
  item,
  isOwner,
  claimsHidden,
  canClaim,
  priorityBadgeMode = "tiers",
  priorityRank,
  canDrag = false,
  isDragging = false,
  reorderModeLabel = "Custom Order",
  cardRef,
  handleRef,
  onDragHandlePointerDown,
  onKeyboardMove,
  isFirst,
  isLast,
  isRefreshing = false,
  onRefresh,
  onEdit,
  onDelete,
  onMove,
  onOpenClaim,
  onUpgradeClaim,
  onReleaseClaim,
}: ItemCardProps) {
  const [imgError, setImgError] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);

  useEffect(() => {
    setImgError(false);
  }, [item.imageUrl]);

  const summary = !claimsHidden ? item.claimSummary : null;
  const isFullyClaimed =
    summary !== null &&
    (summary.status === "purchased" || summary.status === "reserved");
  const myClaims = summary?.claims.filter((c) => c.isMine) ?? [];

  const monogram = (item.storeName || item.title || "W")
    .trim()
    .slice(0, 2)
    .toUpperCase();

  return (
    <article
      ref={cardRef}
      className={`@container group flex flex-col overflow-hidden rounded-2xl border bg-surface shadow-sm transition ${
        isDragging
          ? "relative z-20 scale-[1.01] border-accent shadow-lg ring-2 ring-accent/25"
          : "border-border hover:shadow-md"
      } ${isFullyClaimed && !isOwner ? "bg-surface/85" : ""}`}
    >
      {/* Image Area */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-2">
        {item.imageUrl && !imgError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.imageUrl}
            alt={item.title}
            loading="lazy"
            onError={() => setImgError(true)}
            className={`h-full w-full object-contain p-3 transition duration-300 group-hover:scale-[1.02] ${
              isFullyClaimed && !isOwner ? "opacity-55 grayscale-[30%]" : ""
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-muted">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-base font-bold text-accent shadow-sm">
              {monogram}
            </span>
            <span className="text-xs font-medium">
              {item.storeName || "Saved item"}
            </span>
          </div>
        )}

        {/* Top-left priority pill */}
        {priorityBadgeMode !== "hidden" && (
          <div className="absolute top-2 left-2 @[230px]:top-2.5 @[230px]:left-2.5">
            <PriorityBadge
              priority={item.priority}
              mode={priorityBadgeMode}
              rank={priorityRank}
              variant="overlay"
            />
          </div>
        )}

        {/* Top-right price pill */}
        {item.priceText && (
          <span className="absolute top-2 right-2 rounded-full border border-border/80 bg-surface/92 px-2 py-0.5 text-[11px] font-bold text-fg shadow-sm backdrop-blur-sm @[230px]:top-2.5 @[230px]:right-2.5 @[230px]:px-2.5 @[230px]:py-1 @[230px]:text-xs">
            {item.priceText}
          </span>
        )}

        {/* Claimed overlay stamp for non-owners when fully claimed */}
        {!claimsHidden && summary?.status === "purchased" && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center bg-purchased/90 py-1.5 text-xs font-bold tracking-wide text-white uppercase backdrop-blur-xs">
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
            Already Purchased
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col gap-2.5 p-3 @[230px]:gap-3 @[230px]:p-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-xs font-medium text-muted">
              {item.storeName || "Link"}
              {item.quantity > 1 && ` · Qty ${item.quantity}`}
            </span>
            {summary && <ClaimStatusBadge summary={summary} />}
          </div>

          <h3 className="line-clamp-2 text-sm leading-snug font-semibold text-fg @[230px]:text-base">
            {item.title}
          </h3>

          {item.notes && (
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted">
              {item.notes}
            </p>
          )}
        </div>

        {/* Who claimed (ONLY rendered when !claimsHidden and claims exist) */}
        {summary && summary.claims.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-border/80 bg-surface-2/60 p-2.5 text-xs">
            {summary.claims.map((claim) => (
              <div key={claim.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-fg">
                    {claim.status === "purchased" ? "Purchased" : "Reserved"} by{" "}
                    <span className="font-semibold">
                      {claim.isMine ? `${claim.claimerName} (You)` : claim.claimerName}
                    </span>
                    {item.quantity > 1 ? ` ×${claim.quantity}` : ""}
                  </span>
                </div>
                {claim.note && (
                  <p className="whitespace-pre-wrap text-[11px] text-muted">
                    “{claim.note}”
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-auto space-y-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2/70 px-3 py-2 text-xs font-semibold text-fg transition hover:bg-surface-2"
              >
                <span>View at {item.storeName || "Store"}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}

            {canClaim && summary && summary.remaining > 0 && onOpenClaim && (
              <button
                type="button"
                onClick={() => onOpenClaim(item)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                {summary.remaining < item.quantity
                  ? `Claim (${summary.remaining} left)`
                  : "Reserve / Bought"}
              </button>
            )}
          </div>

          {/* Actions for viewer's own claims */}
          {myClaims.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {myClaims.map((claim) => (
                <div key={claim.id} className="flex w-full gap-1.5">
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
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-purchased px-2.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Mark Purchased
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
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-border px-2.5 py-1.5 text-xs font-medium text-muted transition hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      Release
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Owner edit/move/delete controls */}
          {isOwner && (
            <div className="flex flex-wrap items-center justify-between gap-1 border-t border-border/70 pt-2">
              <div className="flex items-center gap-0.5 @[230px]:gap-1">
                {onDragHandlePointerDown && (
                  <button
                    ref={handleRef}
                    type="button"
                    disabled={!canDrag}
                    data-dragging={isDragging ? "true" : "false"}
                    onPointerDown={(e) => {
                      if (canDrag) {
                        onDragHandlePointerDown(e, item.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (!canDrag || !onKeyboardMove) return;
                      if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                        e.preventDefault();
                        onKeyboardMove(item.id, "up");
                      } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                        e.preventDefault();
                        onKeyboardMove(item.id, "down");
                      }
                    }}
                    title={
                      canDrag
                        ? "Drag to reorder (or use arrow keys)"
                        : `Switch sort to ${reorderModeLabel} to drag & reorder`
                    }
                    aria-label={`Reorder ${item.title}. Drag or use arrow keys to move.`}
                    className={`drag-handle rounded-lg p-1.5 transition ${
                      canDrag
                        ? "text-muted hover:bg-surface-2 hover:text-fg"
                        : "cursor-not-allowed text-muted/35"
                    }`}
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </button>
                )}
                {onMove && (
                  <>
                    <button
                      type="button"
                      disabled={isFirst}
                      onClick={() => onMove(item.id, "up")}
                      aria-label="Move item up"
                      title="Move up"
                      className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isLast}
                      onClick={() => onMove(item.id, "down")}
                      aria-label="Move item down"
                      title="Move down"
                      className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-0.5 @[230px]:gap-1">
                {onRefresh && item.url && (
                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => onRefresh(item.id)}
                    title="Fix match — re-fetch title, photo, and price from URL"
                    aria-label={`Fix match for ${item.title}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                    />
                    <span className="hidden @[250px]:inline">Fix Match</span>
                  </button>
                )}
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(item)}
                    aria-label={`Edit ${item.title}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-fg @[250px]:px-2.5"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span className="hidden @[250px]:inline">Edit</span>
                  </button>
                )}
                {onDelete &&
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
                      aria-label="Delete item"
                      className="rounded-lg p-1.5 text-muted transition hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
});
