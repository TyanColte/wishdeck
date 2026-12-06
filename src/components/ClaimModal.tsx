"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2 } from "lucide-react";
import { ModalDialog } from "@/components/ModalDialog";
import { useToast } from "@/components/ToastProvider";
import type {
  ClaimStatus,
  ClaimSummary,
  SerializedItem,
  User,
} from "@/lib/types";

interface ClaimModalProps {
  item: SerializedItem | null;
  viewer: User | null;
  onClose: () => void;
  onClaimed: (itemId: string, summary: ClaimSummary) => void;
}

export function ClaimModal({
  item,
  viewer,
  onClose,
  onClaimed,
}: ClaimModalProps) {
  const { toast } = useToast();
  const [status, setStatus] = useState<ClaimStatus>("reserved");
  const [quantity, setQuantity] = useState(1);
  const [claimerName, setClaimerName] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const remaining = item?.claimSummary?.remaining ?? item?.quantity ?? 1;

  useEffect(() => {
    if (!item) return;
    setStatus("reserved");
    setQuantity(1);
    setNote("");
    if (viewer) {
      setClaimerName(viewer.displayName);
    } else {
      try {
        setClaimerName(localStorage.getItem("wishdeck_guest_name") || "");
      } catch {
        setClaimerName("");
      }
    }
  }, [item, viewer]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    const finalName = claimerName.trim() || "A gift giver";
    if (!viewer) {
      try {
        localStorage.setItem("wishdeck_guest_name", finalName);
      } catch {
        // Ignore storage restrictions
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/items/${item.id}/claims`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          quantity,
          claimerName: finalName,
          note: note.trim(),
        }),
      });
      const data = (await res.json()) as {
        claimSummary?: ClaimSummary;
        error?: string;
      };
      if (!res.ok || !data.claimSummary) {
        toast(data.error || "Could not claim item", "error");
        return;
      }

      toast(
        status === "purchased"
          ? "Marked as purchased — thanks for keeping duplicates away!"
          : "Reserved! Others will see it's spoken for.",
        "success"
      );
      onClaimed(item.id, data.claimSummary);
      onClose();
    } catch {
      toast("Network error while updating claim", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={Boolean(item)}
      onClose={onClose}
      titleId="claim-dialog-title"
      title="Claim Gift"
      subtitle={item?.title}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setStatus("reserved")}
            aria-pressed={status === "reserved"}
            className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition ${
              status === "reserved"
                ? "border-reserved bg-reserved-soft text-fg ring-1 ring-reserved"
                : "border-border bg-bg hover:bg-surface-2/60"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <Clock className="h-4 w-4 text-reserved" />
              Intend to Buy
            </span>
            <span className="text-xs text-muted">
              Reserve now so nobody else picks it up.
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatus("purchased")}
            aria-pressed={status === "purchased"}
            className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition ${
              status === "purchased"
                ? "border-purchased bg-purchased-soft text-fg ring-1 ring-purchased"
                : "border-border bg-bg hover:bg-surface-2/60"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <CheckCircle2 className="h-4 w-4 text-purchased" />
              Already Purchased
            </span>
            <span className="text-xs text-muted">
              Mark bought so everyone sees it&apos;s taken.
            </span>
          </button>
        </div>

        {remaining > 1 && (
          <div>
            <label
              htmlFor="claim-qty"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Quantity ({remaining} available)
            </label>
            <input
              id="claim-qty"
              type="number"
              min={1}
              max={remaining}
              value={quantity}
              onChange={(e) =>
                setQuantity(
                  Math.max(1, Math.min(remaining, Number(e.target.value) || 1))
                )
              }
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="claimer-name"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
          >
            Your Name (visible to other gift givers, hidden from creator)
          </label>
          <input
            id="claimer-name"
            type="text"
            value={claimerName}
            onChange={(e) => setClaimerName(e.target.value)}
            placeholder="e.g., Alex or Aunt Sarah"
            autoFocus
            className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
          />
        </div>

        <div>
          <label
            htmlFor="claim-note"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
          >
            Shopper Note (optional, hidden from creator)
          </label>
          <input
            id="claim-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g., Going halves with Sam, or got the blue version"
            className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-fg hover:bg-surface-2"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {status === "purchased" ? "Confirm Purchase" : "Reserve Gift"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
