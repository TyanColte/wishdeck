"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Calendar,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  Gift,
  LayoutGrid,
  List as ListIcon,
  RefreshCw,
  ShieldCheck,
  Store,
  User as UserIcon,
} from "lucide-react";
import { ClaimModal } from "@/components/ClaimModal";
import { ItemCard } from "@/components/ItemCard";
import { ItemListRow } from "@/components/ItemListRow";
import { Navbar } from "@/components/Navbar";
import { useToast } from "@/components/ToastProvider";
import { getAccentMeta, getOccasionLabel } from "@/components/ui-constants";
import {
  computeItemsTotal,
  formatGroupSubtotal,
  groupItemsByShop,
} from "@/lib/item-grouping";
import type {
  ClaimSummary,
  SerializedItem,
  SerializedListPayload,
  User,
} from "@/lib/types";

interface SharedListClientProps {
  viewer: User | null;
  initialPayload: SerializedListPayload;
}

type FilterTab = "all" | "available" | "claimed" | "mine";
type ViewMode = "grid" | "list";

export function SharedListClient({
  viewer,
  initialPayload,
}: SharedListClientProps) {
  const { toast } = useToast();
  const [payload, setPayload] = useState<SerializedListPayload>(initialPayload);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [groupByShop, setGroupByShop] = useState(false);
  const [collapsedShops, setCollapsedShops] = useState<Set<string>>(
    () => new Set()
  );
  const [claimItem, setClaimItem] = useState<SerializedItem | null>(null);
  const [savingList, setSavingList] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("wishdeck-view-mode");
      if (saved === "list" || saved === "grid") {
        setViewMode(saved);
      }
      if (localStorage.getItem("wishdeck-group-by-shop") === "1") {
        setGroupByShop(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const chooseViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem("wishdeck-view-mode", mode);
    } catch {
      // Ignore storage errors
    }
  };

  const toggleGroupByShop = () => {
    setGroupByShop((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("wishdeck-group-by-shop", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const { list, owner, isOwner, isSaved, claimsHidden, items } = payload;

  const inFlightRef = useRef(false);
  const lastRefreshAtRef = useRef(0);
  const refreshAbortRef = useRef<AbortController | null>(null);

  const refreshLive = useCallback(
    async (force = false) => {
      if (inFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastRefreshAtRef.current < 1500) {
        return;
      }

      inFlightRef.current = true;
      lastRefreshAtRef.current = now;
      refreshAbortRef.current?.abort();
      const controller = new AbortController();
      refreshAbortRef.current = controller;
      setRefreshing(true);
      try {
        const res = await fetch(`/api/shared/${list.shareSlug}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (res.ok) {
          const next = (await res.json()) as SerializedListPayload;
          if (!controller.signal.aborted) {
            setPayload(next);
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      } finally {
        inFlightRef.current = false;
        if (refreshAbortRef.current === controller) {
          refreshAbortRef.current = null;
        }
        if (!controller.signal.aborted) {
          lastRefreshAtRef.current = Date.now();
          setRefreshing(false);
        }
      }
    },
    [list.shareSlug]
  );

  // Refresh live when returning to this tab so shoppers always see fresh claims
  useEffect(() => {
    const onFocus = () => {
      void refreshLive();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        void refreshLive();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
      refreshAbortRef.current?.abort();
      refreshAbortRef.current = null;
    };
  }, [refreshLive]);

  const updateItemSummary = (itemId: string, summary: ClaimSummary) => {
    setPayload((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.id === itemId ? { ...it, claimSummary: summary } : it
      ),
    }));
  };

  const handleToggleSave = async () => {
    if (!viewer) return;
    setSavingList(true);
    try {
      const res = await fetch(`/api/shared/${list.shareSlug}/save`, {
        method: isSaved ? "DELETE" : "POST",
      });
      if (res.ok) {
        const nextSaved = !isSaved;
        setPayload((prev) => ({ ...prev, isSaved: nextSaved }));
        toast(
          nextSaved
            ? "Saved live list to your dashboard!"
            : "Removed from saved lists",
          nextSaved ? "success" : "info"
        );
      } else {
        toast("Could not update saved state", "error");
      }
    } finally {
      setSavingList(false);
    }
  };

  const handleUpgradeClaim = async (itemId: string, claimId: string) => {
    const res = await fetch(`/api/claims/${claimId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "purchased" }),
    });
    const data = (await res.json()) as {
      claimSummary?: ClaimSummary;
      error?: string;
    };
    if (res.ok && data.claimSummary) {
      updateItemSummary(itemId, data.claimSummary);
      toast("Marked as purchased!", "success");
    } else {
      toast(data.error || "Could not update claim", "error");
    }
  };

  const handleReleaseClaim = async (itemId: string, claimId: string) => {
    const res = await fetch(`/api/claims/${claimId}`, { method: "DELETE" });
    const data = (await res.json()) as {
      claimSummary?: ClaimSummary;
      error?: string;
    };
    if (res.ok && data.claimSummary) {
      updateItemSummary(itemId, data.claimSummary);
      toast("Claim released — item is available again", "info");
    } else {
      toast(data.error || "Could not release claim", "error");
    }
  };

  const stats = useMemo(() => {
    if (claimsHidden) return null;
    let available = 0;
    let reserved = 0;
    let purchased = 0;
    for (const item of items) {
      const s = item.claimSummary;
      if (!s) continue;
      if (s.status === "available") available++;
      else if (s.status === "purchased") purchased++;
      else reserved++;
    }
    return { available, reserved, purchased };
  }, [items, claimsHidden]);

  const filteredItems = useMemo(() => {
    if (claimsHidden || filter === "all") return items;
    return items.filter((item) => {
      const s = item.claimSummary;
      if (!s) return true;
      if (filter === "available") return s.remaining > 0;
      if (filter === "claimed") return s.totalClaimed > 0;
      if (filter === "mine") return s.claims.some((c) => c.isMine);
      return true;
    });
  }, [items, claimsHidden, filter]);

  const shopGroups = useMemo(
    () => (groupByShop ? groupItemsByShop(filteredItems) : []),
    [groupByShop, filteredItems]
  );

  const listTotal = useMemo(() => computeItemsTotal(items), [items]);
  const formattedListTotal = formatGroupSubtotal(
    listTotal.totalCents,
    listTotal.currency
  );

  const allShopsCollapsed =
    shopGroups.length > 0 &&
    shopGroups.every((g) => collapsedShops.has(g.key));

  const toggleShopCollapsed = (key: string) => {
    setCollapsedShops((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllShops = () => {
    if (allShopsCollapsed) {
      setCollapsedShops(new Set());
    } else {
      setCollapsedShops(new Set(shopGroups.map((g) => g.key)));
    }
  };

  const accent = getAccentMeta(list.accentColor);
  const canClaim =
    !isOwner && !claimsHidden && (Boolean(viewer) || list.allowGuestClaims);

  const renderItemRow = (item: SerializedItem) => (
    <ItemListRow
      key={item.id}
      item={item}
      isOwner={false}
      claimsHidden={claimsHidden}
      canClaim={canClaim}
      onOpenClaim={(it) => setClaimItem(it)}
      onUpgradeClaim={handleUpgradeClaim}
      onReleaseClaim={handleReleaseClaim}
    />
  );

  const renderItemCard = (item: SerializedItem) => (
    <ItemCard
      key={item.id}
      item={item}
      isOwner={false}
      claimsHidden={claimsHidden}
      canClaim={canClaim}
      onOpenClaim={(it) => setClaimItem(it)}
      onUpgradeClaim={handleUpgradeClaim}
      onReleaseClaim={handleReleaseClaim}
    />
  );

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <Navbar user={viewer} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {/* Owner Surprise Banner */}
        {isOwner && (
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-accent/30 bg-accent-soft/60 p-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5 text-sm">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
              <div>
                <p className="font-semibold text-fg">
                  You&apos;re previewing your own shared wishlist link.
                </p>
                <p className="text-xs text-muted">
                  {claimsHidden
                    ? "Surprise Mode is active — purchase and reservation badges are hidden from you, while your friends and family can see them."
                    : "Surprise Mode is off on this list — claim statuses are visible."}
                </p>
              </div>
            </div>
            <Link
              href={`/lists/${list.id}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg"
            >
              Manage List
            </Link>
          </div>
        )}

        {/* List Header */}
        <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
          <div className={`h-2 w-full bg-gradient-to-r ${accent.barClass}`} />
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${accent.badgeClass}`}
                >
                  {getOccasionLabel(list.occasion)}
                </span>
                {list.eventDate && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-muted">
                    <Calendar className="h-3 w-3" />
                    {list.eventDate}
                  </span>
                )}
                <Link
                  href={`/u/${owner.username}`}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-fg hover:text-accent"
                >
                  <UserIcon className="h-3 w-3" />
                  {owner.displayName}
                </Link>
                {formattedListTotal && (
                  <span className="inline-flex items-center rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-fg">
                    Total {formattedListTotal}
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                {list.title}
              </h1>

              {list.description && (
                <p className="max-w-2xl whitespace-pre-wrap text-sm leading-relaxed text-muted">
                  {list.description}
                </p>
              )}

              {stats && (
                <p className="pt-1 text-xs font-medium text-muted">
                  {items.length} total · {stats.available} available ·{" "}
                  {stats.reserved} reserved · {stats.purchased} purchased
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshLive(true)}
                disabled={refreshing}
                title="Refresh live claim statuses"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-fg transition hover:bg-surface-2"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
                Refresh
              </button>

              {!isOwner &&
                (viewer ? (
                  <button
                    type="button"
                    disabled={savingList}
                    onClick={handleToggleSave}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                      isSaved
                        ? "border border-purchased/40 bg-purchased-soft text-purchased"
                        : "bg-accent text-accent-fg shadow-sm hover:bg-accent-hover"
                    }`}
                  >
                    {isSaved ? (
                      <>
                        <BookmarkCheck className="h-4 w-4" />
                        Saved Live List
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-4 w-4" />
                        Save Live List
                      </>
                    )}
                  </button>
                ) : (
                  <Link
                    href={`/login?next=${encodeURIComponent(`/s/${list.shareSlug}`)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-semibold text-fg hover:bg-border/50"
                  >
                    <Bookmark className="h-3.5 w-3.5 text-accent" />
                    Sign in to Save List
                  </Link>
                ))}
            </div>
          </div>
        </section>

        {/* Sign-in prompt if guest claiming is disabled */}
        {!isOwner && !viewer && !list.allowGuestClaims && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 text-sm">
            <span className="text-muted">
              This list requires signing in before reserving or purchasing items.
            </span>
            <Link
              href={`/login?next=${encodeURIComponent(`/s/${list.shareSlug}`)}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg"
            >
              Sign In to Claim
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {/* Filter & View Bar */}
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!claimsHidden ? (
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: "all", label: `All (${items.length})` },
                    {
                      key: "available",
                      label: `Available (${stats?.available ?? 0})`,
                    },
                    {
                      key: "claimed",
                      label: `Claimed (${(stats?.reserved ?? 0) + (stats?.purchased ?? 0)})`,
                    },
                    { key: "mine", label: "My Claims" },
                  ] as Array<{ key: FilterTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      filter === tab.key
                        ? "bg-fg text-bg"
                        : "border border-border bg-surface text-muted hover:text-fg"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-xs text-muted">
                {items.length} {items.length === 1 ? "item" : "items"}
              </span>
            )}

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleGroupByShop}
                aria-pressed={groupByShop}
                title="Group items by shop"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  groupByShop
                    ? "border-accent/40 bg-accent-soft text-accent"
                    : "border-border bg-surface text-fg hover:bg-surface-2"
                }`}
              >
                <Store className="h-3.5 w-3.5" />
                <span>By Shop</span>
              </button>

              {groupByShop && shopGroups.length > 1 && (
                <button
                  type="button"
                  onClick={toggleAllShops}
                  aria-expanded={!allShopsCollapsed}
                  title={
                    allShopsCollapsed
                      ? "Expand all shops"
                      : "Collapse all shops"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-fg transition hover:bg-surface-2"
                >
                  {allShopsCollapsed ? (
                    <ChevronsUpDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronsDownUp className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {allShopsCollapsed ? "Expand All" : "Collapse All"}
                  </span>
                </button>
              )}

              <div
                role="group"
                aria-label="Layout view"
                className="inline-flex rounded-xl border border-border bg-surface p-0.5"
              >
              <button
                type="button"
                onClick={() => chooseViewMode("grid")}
                aria-pressed={viewMode === "grid"}
                title="Grid view"
                aria-label="Grid view"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "grid"
                    ? "bg-surface-2 text-fg"
                    : "text-muted hover:text-fg"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                type="button"
                onClick={() => chooseViewMode("list")}
                aria-pressed={viewMode === "list"}
                title="List view"
                aria-label="List view"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "list"
                    ? "bg-surface-2 text-fg"
                    : "text-muted hover:text-fg"
                }`}
              >
                <ListIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">List</span>
              </button>
              </div>
            </div>
          </div>
        )}

        {/* Items Grid / List */}
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 py-14 text-center">
            <Gift className="h-10 w-10 text-muted/60" />
            <p className="mt-3 text-sm font-medium text-muted">
              {items.length === 0
                ? "Nothing has been added to this wishlist yet."
                : "No items match that filter."}
            </p>
          </div>
        ) : groupByShop ? (
          <div className="space-y-6">
            {shopGroups.map((group) => {
              const subtotal = formatGroupSubtotal(
                group.totalCents,
                group.currency
              );
              const isCollapsed = collapsedShops.has(group.key);
              return (
                <details
                  key={group.key}
                  open={!isCollapsed}
                  className="space-y-3"
                >
                  <summary
                    onClick={(e) => {
                      e.preventDefault();
                      toggleShopCollapsed(group.key);
                    }}
                    className="flex cursor-pointer list-none flex-wrap items-center gap-2 border-b border-border/80 pb-2 select-none [&::-webkit-details-marker]:hidden"
                  >
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 ${
                        isCollapsed ? "-rotate-90" : "rotate-0"
                      }`}
                    />
                    <Store className="h-4 w-4 shrink-0 text-accent" />
                    <span className="text-base font-bold text-fg">
                      {group.label}
                    </span>
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">
                      {group.items.length}{" "}
                      {group.items.length === 1 ? "item" : "items"}
                    </span>
                    {subtotal && (
                      <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
                        {subtotal}
                      </span>
                    )}
                  </summary>
                  {viewMode === "list" ? (
                    <div className="space-y-2.5 pt-1">
                      {group.items.map((item) => renderItemRow(item))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-5 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                      {group.items.map((item) => renderItemCard(item))}
                    </div>
                  )}
                </details>
              );
            })}
          </div>
        ) : viewMode === "list" ? (
          <div className="space-y-2.5">
            {filteredItems.map((item) => renderItemRow(item))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item) => renderItemCard(item))}
          </div>
        )}
      </main>

      <ClaimModal
        item={claimItem}
        viewer={viewer}
        onClose={() => setClaimItem(null)}
        onClaimed={updateItemSummary}
      />
    </div>
  );
}
