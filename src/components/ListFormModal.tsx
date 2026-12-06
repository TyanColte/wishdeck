"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { ModalDialog } from "@/components/ModalDialog";
import { useToast } from "@/components/ToastProvider";
import {
  ACCENT_COLORS,
  OCCASIONS,
  VISIBILITIES,
} from "@/components/ui-constants";
import type {
  AccentColor,
  OccasionType,
  Visibility,
  Wishlist,
} from "@/lib/types";

interface ListFormModalProps {
  open: boolean;
  onClose: () => void;
  editList?: Wishlist | null;
  onSaved: (list: Wishlist) => void;
}

export function ListFormModal({
  open,
  onClose,
  editList,
  onSaved,
}: ListFormModalProps) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [occasion, setOccasion] = useState<OccasionType>("general");
  const [eventDate, setEventDate] = useState("");
  const [accentColor, setAccentColor] = useState<AccentColor>("cobalt");
  const [visibility, setVisibility] = useState<Visibility>("unlisted");
  const [surpriseMode, setSurpriseMode] = useState(true);
  const [allowGuestClaims, setAllowGuestClaims] = useState(true);
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmReveal(false);
    if (editList) {
      setTitle(editList.title);
      setDescription(editList.description);
      setOccasion(editList.occasion);
      setEventDate(editList.eventDate || "");
      setAccentColor(editList.accentColor);
      setVisibility(editList.visibility);
      setSurpriseMode(editList.surpriseMode);
      setAllowGuestClaims(editList.allowGuestClaims);
    } else {
      setTitle("");
      setDescription("");
      setOccasion("general");
      setEventDate("");
      setAccentColor("cobalt");
      setVisibility("unlisted");
      setSurpriseMode(true);
      setAllowGuestClaims(true);
    }
  }, [open, editList]);

  const handleToggleSurprise = (checked: boolean) => {
    setSurpriseMode(checked);
    if (editList && editList.surpriseMode && !checked) {
      setConfirmReveal(true);
    } else {
      setConfirmReveal(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast("Please enter a wishlist title", "error");
      return;
    }

    setSaving(true);
    try {
      const endpoint = editList ? `/api/lists/${editList.id}` : "/api/lists";
      const method = editList ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          occasion,
          eventDate: eventDate || null,
          accentColor,
          visibility,
          surpriseMode,
          allowGuestClaims,
        }),
      });
      const data = (await res.json()) as { list?: Wishlist; error?: string };
      if (!res.ok || !data.list) {
        toast(data.error || "Failed to save wishlist", "error");
        return;
      }

      toast(editList ? "Wishlist updated" : "Wishlist created!", "success");
      onSaved(data.list);
      onClose();
    } catch {
      toast("Failed to save wishlist", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="list-form-dialog-title"
      title={editList ? "Wishlist Settings" : "Create New Wishlist"}
      subtitle="Organize items for an event or everyday ideas, with surprise-safe sharing."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="list-title"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
          >
            Wishlist Title *
          </label>
          <input
            id="list-title"
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Birthday Ideas, Kitchen Upgrade, Holiday List"
            className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
          />
        </div>

        <div>
          <label
            htmlFor="list-description"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
          >
            Description / Notes for Gift Givers
          </label>
          <textarea
            id="list-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Sizes, color preferences, shipping instructions..."
            className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="list-occasion"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Occasion
            </label>
            <select
              id="list-occasion"
              value={occasion}
              onChange={(e) => setOccasion(e.target.value as OccasionType)}
              className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg"
            >
              {OCCASIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="list-date"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Event Date (optional)
            </label>
            <input
              id="list-date"
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2 text-sm text-fg"
            />
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
            Theme Color
          </span>
          <div className="flex flex-wrap gap-2">
            {ACCENT_COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                onClick={() => setAccentColor(color.value)}
                aria-label={color.label}
                aria-pressed={accentColor === color.value}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  accentColor === color.value
                    ? "border-fg bg-surface-2 text-fg"
                    : "border-border bg-bg text-muted hover:text-fg"
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full ${color.swatchClass}`}
                />
                {color.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="list-visibility"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted"
          >
            Visibility
          </label>
          <select
            id="list-visibility"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as Visibility)}
            className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-fg"
          >
            {VISIBILITIES.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        {/* Surprise Mode & Guest Claims */}
        <div className="space-y-2.5 rounded-2xl border border-border bg-surface-2/40 p-3.5">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={surpriseMode}
              onChange={(e) => handleToggleSurprise(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded"
            />
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-fg">
                <ShieldCheck className="h-4 w-4 text-accent" />
                Surprise Mode (Recommended)
              </span>
              <p className="text-xs text-muted">
                Hides who reserved or purchased items from you, while everyone
                else sees claimed items so duplicates never happen.
              </p>
            </div>
          </label>

          {confirmReveal && (
            <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger-soft px-3 py-2 text-xs text-fg">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <span>
                <strong>Spoiler alert:</strong> Turning off Surprise Mode will
                reveal which items have already been reserved or purchased when
                you save!
              </span>
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-3 pt-1">
            <input
              type="checkbox"
              checked={allowGuestClaims}
              onChange={(e) => setAllowGuestClaims(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded"
            />
            <div className="space-y-0.5">
              <span className="text-sm font-semibold text-fg">
                Allow guests to claim without signing in
              </span>
              <p className="text-xs text-muted">
                Friends and family can reserve or mark items purchased using
                only the shared link.
              </p>
            </div>
          </label>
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
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editList ? "Save Settings" : "Create Wishlist"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
