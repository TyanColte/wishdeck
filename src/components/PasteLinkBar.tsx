"use client";

import { useState } from "react";
import { ClipboardPaste, Link2, Plus, Sparkles } from "lucide-react";

interface PasteLinkBarProps {
  onSubmitUrl: (rawTextOrUrl: string) => void;
  onAddManual?: () => void;
  placeholder?: string;
}

export function PasteLinkBar({
  onSubmitUrl,
  onAddManual,
  placeholder = "Paste any product link (Amazon, Target, Etsy, Steam, LEGO...)",
}: PasteLinkBarProps) {
  const [value, setValue] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    onSubmitUrl(trimmed);
    setValue("");
  };

  const handleClipboardPaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip.trim()) {
        setValue(clip.trim());
        onSubmitUrl(clip.trim());
        setValue("");
      }
    } catch {
      // Clipboard API requires permission or focus; user can still Ctrl+V into input
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-2.5 shadow-sm sm:flex-row sm:items-center"
    >
      <div className="flex flex-1 items-center gap-2.5 px-2">
        <Link2 className="h-5 w-5 shrink-0 text-accent" />
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          aria-label="Paste product link"
          className="w-full bg-transparent py-1.5 text-sm text-fg placeholder:text-muted focus:outline-none"
        />
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleClipboardPaste}
          title="Paste from clipboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs font-medium text-fg transition hover:bg-surface-2"
        >
          <ClipboardPaste className="h-3.5 w-3.5" />
          Paste
        </button>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
        >
          <Sparkles className="h-4 w-4" />
          Fetch &amp; Add
        </button>
        {onAddManual && (
          <button
            type="button"
            onClick={onAddManual}
            title="Add item manually without a link"
            className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-fg"
          >
            <Plus className="h-3.5 w-3.5" />
            Manual
          </button>
        )}
      </div>
    </form>
  );
}
