"use client";

import { Star } from "lucide-react";
import type { ItemPriority } from "@/lib/types";

export type PriorityBadgeMode = "tiers" | "numerical" | "hidden";

interface PriorityBadgeProps {
  priority: ItemPriority;
  mode: PriorityBadgeMode;
  rank?: number;
  variant: "overlay" | "inline";
}

export function PriorityBadge({
  priority,
  mode,
  rank,
  variant,
}: PriorityBadgeProps) {
  if (mode === "hidden") {
    return null;
  }

  if (mode === "numerical") {
    if (rank === undefined || !Number.isFinite(rank) || rank < 1) {
      return null;
    }
    const wholeRank = Math.floor(rank);
    return (
      <span
        aria-label={`Priority rank ${wholeRank}`}
        className={
          variant === "overlay"
            ? "inline-flex items-center rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-accent-fg shadow-sm"
            : "inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold tabular-nums text-accent-fg"
        }
      >
        #{wholeRank}
      </span>
    );
  }

  if (priority === "must_have") {
    return (
      <span
        className={
          variant === "overlay"
            ? "inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-fg shadow-sm"
            : "inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-fg"
        }
      >
        <Star
          className={
            variant === "overlay"
              ? "h-3 w-3 fill-current"
              : "h-2.5 w-2.5 fill-current"
          }
        />
        Must Have
      </span>
    );
  }

  if (priority === "low") {
    return (
      <span
        className={
          variant === "overlay"
            ? "inline-flex items-center rounded-full border border-border/80 bg-surface/90 px-2.5 py-0.5 text-[11px] font-medium text-muted shadow-sm backdrop-blur-sm"
            : "inline-flex items-center rounded-full border border-border/80 bg-bg px-2 py-0.5 text-[10px] font-medium text-muted"
        }
      >
        Nice to Have
      </span>
    );
  }

  return (
    <span
      className={
        variant === "overlay"
          ? "inline-flex items-center rounded-full border border-border/80 bg-surface/92 px-2.5 py-0.5 text-[11px] font-semibold text-fg shadow-sm backdrop-blur-sm"
          : "inline-flex items-center rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-fg"
      }
    >
      Normal
    </span>
  );
}
