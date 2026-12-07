"use client";

import type { ReactNode } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Gift,
  LayoutGrid,
  List as ListIcon,
  Star,
  Store,
} from "lucide-react";
import type { ItemGroupMode } from "@/lib/item-grouping";
import type { ClaimSummary } from "@/lib/types";

export type ListViewMode = "grid" | "list";

export const GRID_CONTAINER_CLASS =
  "grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--card-min-width,280px)),1fr))]";

export function getCachedMapRef<T>(
  elMap: Map<string, T>,
  cbMap: Map<string, (el: T | null) => void>,
  itemId: string
): (el: T | null) => void {
  let cb = cbMap.get(itemId);
  if (!cb) {
    cb = (el: T | null) => {
      if (el) elMap.set(itemId, el);
      else elMap.delete(itemId);
    };
    cbMap.set(itemId, cb);
  }
  return cb;
}

export function ClaimStatusBadge({
  summary,
  size = "md",
}: {
  summary: ClaimSummary;
  size?: "sm" | "md";
}) {
  const pillCls =
    size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs";
  const iconCls = size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5";

  if (summary.status === "purchased") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-purchased-soft font-semibold text-purchased ${pillCls}`}
      >
        <CheckCircle2 className={iconCls} />
        Purchased
      </span>
    );
  }
  if (summary.status === "reserved") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-reserved-soft font-semibold text-reserved ${pillCls}`}
      >
        <Clock className={iconCls} />
        Reserved
      </span>
    );
  }
  if (summary.status === "partial") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-reserved-soft font-semibold text-reserved ${pillCls}`}
      >
        <Gift className={iconCls} />
        {summary.remaining} left
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-surface-2 font-medium text-muted ${pillCls}`}
    >
      Available
    </span>
  );
}

export function CollapsibleGroupSection({
  groupKey,
  groupMode,
  label,
  itemCount,
  subtotal,
  isCollapsed,
  onToggle,
  children,
}: {
  groupKey: string;
  groupMode: Exclude<ItemGroupMode, "none">;
  label: string;
  itemCount: number;
  subtotal: string | null;
  isCollapsed: boolean;
  onToggle: (key: string) => void;
  children: ReactNode;
}) {
  return (
    <details open={!isCollapsed} className="space-y-3">
      <summary
        onClick={(e) => {
          e.preventDefault();
          onToggle(groupKey);
        }}
        className="flex cursor-pointer list-none flex-wrap items-center gap-2 border-b border-border/80 pb-2 select-none [&::-webkit-details-marker]:hidden"
      >
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 ${
            isCollapsed ? "-rotate-90" : "rotate-0"
          }`}
        />
        {groupMode === "shop" ? (
          <Store className="h-4 w-4 shrink-0 text-accent" />
        ) : (
          <Star
            className={`h-4 w-4 shrink-0 ${
              groupKey === "must_have"
                ? "fill-current text-accent"
                : groupKey === "normal"
                  ? "text-fg"
                  : "text-muted"
            }`}
          />
        )}
        <span className="text-base font-bold text-fg">{label}</span>
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">
          {itemCount} {itemCount === 1 ? "item" : "items"}
        </span>
        {subtotal && (
          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
            {subtotal}
          </span>
        )}
      </summary>
      {children}
    </details>
  );
}

export function GroupModeSelector({
  value,
  onChange,
  showPriorityOption,
  compact = false,
}: {
  value: ItemGroupMode;
  onChange: (mode: ItemGroupMode) => void;
  showPriorityOption: boolean;
  compact?: boolean;
}) {
  const padCls = compact ? "px-2.5 py-1" : "px-2.5 py-1.5";
  return (
    <div
      role="group"
      aria-label="Group items"
      className="inline-flex rounded-xl border border-border bg-surface p-0.5"
    >
      <button
        type="button"
        onClick={() => onChange("none")}
        aria-pressed={value === "none"}
        className={`rounded-lg ${padCls} text-xs font-semibold transition ${
          value === "none"
            ? "bg-surface-2 text-fg"
            : "text-muted hover:text-fg"
        }`}
      >
        None
      </button>
      <button
        type="button"
        onClick={() => onChange("shop")}
        aria-pressed={value === "shop"}
        title="Group items by store"
        className={`inline-flex items-center gap-1 rounded-lg ${padCls} text-xs font-semibold transition ${
          value === "shop"
            ? "bg-accent-soft text-accent"
            : "text-muted hover:text-fg"
        }`}
      >
        <Store className="h-3.5 w-3.5" />
        <span>By Shop</span>
      </button>
      {showPriorityOption && (
        <button
          type="button"
          onClick={() => onChange("priority")}
          aria-pressed={value === "priority"}
          title="Group items by priority tier"
          className={`inline-flex items-center gap-1 rounded-lg ${padCls} text-xs font-semibold transition ${
            value === "priority"
              ? "bg-accent-soft text-accent"
              : "text-muted hover:text-fg"
          }`}
        >
          <Star className="h-3.5 w-3.5" />
          <span>By Priority</span>
        </button>
      )}
    </div>
  );
}

export function LayoutViewToggle({
  value,
  onChange,
  listTitle = "List view",
}: {
  value: ListViewMode;
  onChange: (mode: ListViewMode) => void;
  listTitle?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Layout view"
      className="inline-flex rounded-xl border border-border bg-surface p-0.5"
    >
      <button
        type="button"
        onClick={() => onChange("grid")}
        aria-pressed={value === "grid"}
        title="Grid view"
        aria-label="Grid view"
        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
          value === "grid"
            ? "bg-surface-2 text-fg"
            : "text-muted hover:text-fg"
        }`}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Grid</span>
      </button>
      <button
        type="button"
        onClick={() => onChange("list")}
        aria-pressed={value === "list"}
        title={listTitle}
        aria-label="List view"
        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
          value === "list"
            ? "bg-surface-2 text-fg"
            : "text-muted hover:text-fg"
        }`}
      >
        <ListIcon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">List</span>
      </button>
    </div>
  );
}
