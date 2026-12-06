"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  LayoutGrid,
  List as ListIcon,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Store,
  Trash2,
} from "lucide-react";
import { ItemCard } from "@/components/ItemCard";
import { ItemListRow, type QuickPatchPayload } from "@/components/ItemListRow";
import { ListFormModal } from "@/components/ListFormModal";
import { Navbar } from "@/components/Navbar";
import { PasteLinkBar } from "@/components/PasteLinkBar";
import { QuickAddModal } from "@/components/QuickAddModal";
import { ShareListModal } from "@/components/ShareListModal";
import { useToast } from "@/components/ToastProvider";
import { getAccentMeta, getOccasionLabel } from "@/components/ui-constants";
import {
  computeItemsTotal,
  formatGroupSubtotal,
  groupItemsByShop,
} from "@/lib/item-grouping";
import type {
  SerializedItem,
  SerializedListPayload,
  User,
  Wishlist,
} from "@/lib/types";

interface OwnerListClientProps {
  user: User;
  initialPayload: SerializedListPayload;
}

type SortMode = "custom" | "priority" | "price_asc" | "price_desc";
type ViewMode = "grid" | "list";

export function OwnerListClient({
  user,
  initialPayload,
}: OwnerListClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [list, setList] = useState<Wishlist>(initialPayload.list);
  const [items, setItems] = useState<SerializedItem[]>(initialPayload.items);
  const [claimsHidden, setClaimsHidden] = useState(initialPayload.claimsHidden);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<SerializedItem | null>(null);
  const [pendingUrl, setPendingUrl] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmDeleteList, setConfirmDeleteList] = useState(false);
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("custom");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [groupByShop, setGroupByShop] = useState(false);
  const [collapsedShops, setCollapsedShops] = useState<Set<string>>(
    () => new Set()
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [refreshingIds, setRefreshingIds] = useState<Set<string>>(
    () => new Set()
  );

  const itemsRef = useRef<SerializedItem[]>(items);
  itemsRef.current = items;
  const rowElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const handleElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshingIdsRef = useRef<Set<string>>(new Set());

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
    return () => {
      dragCleanupRef.current?.();
      if (announceTimerRef.current !== null) {
        clearTimeout(announceTimerRef.current);
      }
    };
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

  const announce = useCallback((msg: string) => {
    setLiveAnnouncement(msg);
    if (announceTimerRef.current !== null) {
      clearTimeout(announceTimerRef.current);
    }
    announceTimerRef.current = setTimeout(() => {
      announceTimerRef.current = null;
      setLiveAnnouncement((prev) => (prev === msg ? "" : prev));
    }, 1500);
  }, []);

  // Global Ctrl/Cmd+V URL paste convenience on the list page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (quickAddOpen || shareOpen || settingsOpen) return;
      const pasted = e.clipboardData?.getData("text/plain")?.trim() || "";
      if (/^https?:\/\/\S+$/i.test(pasted)) {
        e.preventDefault();
        setEditItem(null);
        setPendingUrl(pasted);
        setQuickAddOpen(true);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [quickAddOpen, shareOpen, settingsOpen]);

  const refreshListFromServer = async () => {
    const res = await fetch(`/api/lists/${list.id}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as SerializedListPayload;
      setList(data.list);
      setItems(data.items);
      setClaimsHidden(data.claimsHidden);
    }
  };

  const handleItemSaved = (saved: SerializedItem) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.id === saved.id);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...saved };
        return next;
      }
      return [...prev, saved];
    });
  };

  const handleDeleteItem = async (itemId: string) => {
    const res = await fetch(`/api/items/${itemId}`, { method: "DELETE" });
    if (res.ok) {
      setItems((prev) => prev.filter((i) => i.id !== itemId));
      toast("Item removed", "info");
    } else {
      toast("Could not delete item", "error");
    }
  };

  const handleMoveItem = async (
    itemId: string,
    direction: "up" | "down",
    preserveHandleFocus = false
  ) => {
    const idx = items.findIndex((i) => i.id === itemId);
    if (idx === -1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= items.length) return;

    const reordered = [...items];
    const tmp = reordered[idx];
    reordered[idx] = reordered[targetIdx];
    reordered[targetIdx] = tmp;
    setItems(reordered);
    announce(
      `Moved ${tmp.title} to position ${targetIdx + 1} of ${reordered.length}`
    );

    if (preserveHandleFocus) {
      requestAnimationFrame(() => {
        handleElsRef.current.get(itemId)?.focus();
      });
    }

    const res = await fetch(`/api/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moveDirection: direction }),
    });
    if (!res.ok) {
      await refreshListFromServer();
      toast("Could not reorder item", "error");
    }
  };

  const handleQuickPatch = async (
    itemId: string,
    patch: QuickPatchPayload
  ): Promise<boolean> => {
    const res = await fetch(`/api/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as {
      item?: SerializedItem;
      error?: string;
    };
    if (!res.ok || !data.item) {
      toast(data.error || "Could not update item", "error");
      return false;
    }
    setItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, ...data.item } : it))
    );
    toast("Updated", "success");
    return true;
  };

  const handleRefreshItem = async (itemId: string) => {
    if (refreshingIdsRef.current.has(itemId)) return;
    refreshingIdsRef.current.add(itemId);
    setRefreshingIds(new Set(refreshingIdsRef.current));
    try {
      const res = await fetch(`/api/items/${itemId}/refresh`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        item?: SerializedItem;
        refreshed?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.item) {
        toast(data.error || "Could not refresh item", "error");
        return;
      }
      if (data.refreshed) {
        setItems((prev) =>
          prev.map((it) => (it.id === itemId ? { ...it, ...data.item } : it))
        );
        toast("Refreshed item details!", "success");
        announce(`Refreshed ${data.item.title}`);
      } else {
        toast(
          data.message || "Could not refresh from store — try Edit",
          "info"
        );
      }
    } catch {
      toast("Network error while refreshing item", "error");
    } finally {
      refreshingIdsRef.current.delete(itemId);
      setRefreshingIds(new Set(refreshingIdsRef.current));
    }
  };

  const handleDragHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    itemId: string
  ) => {
    if (e.button !== 0) return;
    if (sortMode !== "custom" || search !== "" || groupByShop) return;

    dragCleanupRef.current?.();
    const startY = e.clientY;
    const startOrderIds = itemsRef.current.map((i) => i.id);
    let activated = false;

    const onPointerMove = (ev: PointerEvent) => {
      if (!activated) {
        if (Math.abs(ev.clientY - startY) < 4) return;
        activated = true;
        setDraggingId(itemId);
      }

      if (ev.clientY < 72) {
        window.scrollBy(0, -10);
      } else if (ev.clientY > window.innerHeight - 72) {
        window.scrollBy(0, 10);
      }

      const current = itemsRef.current;
      const currentIndex = current.findIndex((i) => i.id === itemId);
      if (currentIndex === -1) return;

      const siblings = current.filter((i) => i.id !== itemId);
      let targetIndex = 0;
      for (const sib of siblings) {
        const el = rowElsRef.current.get(sib.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (ev.clientY > midY) {
          targetIndex++;
        }
      }

      if (targetIndex !== currentIndex) {
        const next = [...siblings];
        next.splice(targetIndex, 0, current[currentIndex]);
        itemsRef.current = next;
        setItems(next);
      }
    };

    const finishDrag = async () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", finishDrag);
      document.removeEventListener("pointercancel", finishDrag);
      dragCleanupRef.current = null;
      setDraggingId(null);

      if (!activated) return;

      const finalIds = itemsRef.current.map((i) => i.id);
      const changed = finalIds.some((id, idx) => id !== startOrderIds[idx]);
      if (!changed) return;

      const movedItem = itemsRef.current.find((i) => i.id === itemId);
      const newPos = finalIds.indexOf(itemId) + 1;
      if (movedItem) {
        announce(
          `Moved ${movedItem.title} to position ${newPos} of ${finalIds.length}`
        );
      }

      const res = await fetch(`/api/lists/${list.id}/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds: finalIds }),
      });
      if (!res.ok) {
        await refreshListFromServer();
        toast("Could not save new order", "error");
      }
    };

    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", finishDrag);
    document.addEventListener("pointercancel", finishDrag);
    dragCleanupRef.current = () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", finishDrag);
      document.removeEventListener("pointercancel", finishDrag);
    };
  };

  const handleDeleteList = async () => {
    const res = await fetch(`/api/lists/${list.id}`, { method: "DELETE" });
    if (res.ok) {
      toast("Wishlist deleted", "info");
      router.push("/");
      router.refresh();
    } else {
      toast("Failed to delete wishlist", "error");
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    let listCopy = q
      ? items.filter(
          (i) =>
            i.title.toLowerCase().includes(q) ||
            i.storeName.toLowerCase().includes(q) ||
            i.notes.toLowerCase().includes(q)
        )
      : [...items];

    if (sortMode === "priority") {
      const rank = { must_have: 0, normal: 1, low: 2 };
      listCopy = listCopy.sort((a, b) => rank[a.priority] - rank[b.priority]);
    } else if (sortMode === "price_asc") {
      listCopy = listCopy.sort(
        (a, b) =>
          (a.priceCents ?? Number.MAX_SAFE_INTEGER) -
          (b.priceCents ?? Number.MAX_SAFE_INTEGER)
      );
    } else if (sortMode === "price_desc") {
      listCopy = listCopy.sort((a, b) => (b.priceCents ?? -1) - (a.priceCents ?? -1));
    }

    return listCopy;
  }, [items, search, sortMode]);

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

  const canReorder = sortMode === "custom" && search === "" && !groupByShop;
  const accent = getAccentMeta(list.accentColor);

  const renderItemRow = (item: SerializedItem) => (
    <ItemListRow
      key={item.id}
      item={item}
      isOwner={true}
      claimsHidden={claimsHidden}
      canClaim={false}
      canDrag={canReorder}
      isDragging={draggingId === item.id}
      rowRef={(el) => {
        if (el) rowElsRef.current.set(item.id, el);
        else rowElsRef.current.delete(item.id);
      }}
      handleRef={(el) => {
        if (el) handleElsRef.current.set(item.id, el);
        else handleElsRef.current.delete(item.id);
      }}
      onDragHandlePointerDown={handleDragHandlePointerDown}
      onKeyboardMove={(id, dir) => handleMoveItem(id, dir, true)}
      onQuickPatch={handleQuickPatch}
      isRefreshing={refreshingIds.has(item.id)}
      onRefresh={item.url ? handleRefreshItem : undefined}
      onEdit={(it) => {
        setPendingUrl("");
        setEditItem(it);
        setQuickAddOpen(true);
      }}
      onDelete={handleDeleteItem}
    />
  );

  const renderItemCard = (item: SerializedItem, idx: number, total: number) => (
    <ItemCard
      key={item.id}
      item={item}
      isOwner={true}
      claimsHidden={claimsHidden}
      canClaim={false}
      isFirst={idx === 0 || !canReorder}
      isLast={idx === total - 1 || !canReorder}
      isRefreshing={refreshingIds.has(item.id)}
      onRefresh={item.url ? handleRefreshItem : undefined}
      onEdit={(it) => {
        setPendingUrl("");
        setEditItem(it);
        setQuickAddOpen(true);
      }}
      onDelete={handleDeleteItem}
      onMove={handleMoveItem}
    />
  );

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <Navbar
        user={user}
        onQuickAdd={() => {
          setEditItem(null);
          setPendingUrl("");
          setQuickAddOpen(true);
        }}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg"
          >
            <ArrowLeft className="h-4 w-4" />
            All Wishlists
          </Link>

          <Link
            href={`/s/${list.shareSlug}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-accent"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview Shared View
          </Link>
        </div>

        {/* List Header Card */}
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
                {claimsHidden ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Surprise Mode On (Claims Hidden)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-muted">
                    <Eye className="h-3.5 w-3.5" />
                    Claims Revealed
                  </span>
                )}
                {items.length > 0 && (
                  <span className="inline-flex items-center rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-fg">
                    {items.length} {items.length === 1 ? "item" : "items"}
                    {formattedListTotal ? ` · Total ${formattedListTotal}` : ""}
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
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
              >
                <Share2 className="h-4 w-4" />
                Share List
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-medium text-fg transition hover:bg-surface-2"
              >
                <Settings className="h-4 w-4" />
                Settings
              </button>
              {confirmDeleteList ? (
                <div className="flex items-center gap-1.5 rounded-xl border border-danger/40 bg-danger-soft px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={handleDeleteList}
                    className="rounded-lg bg-danger px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteList(false)}
                    className="px-2 py-1 text-xs text-fg"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteList(true)}
                  aria-label="Delete wishlist"
                  title="Delete wishlist"
                  className="rounded-xl border border-border p-2 text-muted transition hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Paste Link Bar */}
        <PasteLinkBar
          onSubmitUrl={(raw) => {
            setEditItem(null);
            setPendingUrl(raw);
            setQuickAddOpen(true);
          }}
          onAddManual={() => {
            setEditItem(null);
            setPendingUrl("");
            setQuickAddOpen(true);
          }}
        />

        {/* Filter & Sort Controls */}
        {items.length > 0 && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative max-w-xs flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter items..."
                aria-label="Filter items"
                className="w-full rounded-xl border border-border bg-surface py-2 pr-3 pl-9 text-sm text-fg placeholder:text-muted"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">
                {filteredItems.length} of {items.length}{" "}
                {items.length === 1 ? "item" : "items"}
              </span>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Sort items"
                className="rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-fg"
              >
                <option value="custom">Custom Order</option>
                <option value="priority">Must Have First</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>

              <button
                type="button"
                onClick={toggleGroupByShop}
                aria-pressed={groupByShop}
                title="Group items by shop"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-fg transition hover:bg-surface-2"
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
                  title="List view with drag reorder & quick edit"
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

        <div className="sr-only" aria-live="polite">
          {liveAnnouncement}
        </div>

        {/* Item Grid / List */}
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 py-14 text-center">
            <Plus className="h-10 w-10 text-accent" />
            <h2 className="mt-3 text-base font-semibold text-fg">
              This wishlist is empty
            </h2>
            <p className="mt-1 max-w-md text-sm text-muted">
              Paste any store link above (or press Ctrl/Cmd+V anywhere on this
              page) to pull in its photo, title, and price automatically.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditItem(null);
                setPendingUrl("");
                setQuickAddOpen(true);
              }}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg"
            >
              <Plus className="h-4 w-4" />
              Add First Item
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface px-6 py-10 text-center text-sm text-muted">
            No items match your filter.
          </div>
        ) : groupByShop ? (
          <div className="space-y-6">
            {viewMode === "list" && (
              <p className="text-xs text-muted">
                Drag handles are paused while grouping by shop — toggle{" "}
                <strong>By Shop</strong> off in <strong>Custom Order</strong> to
                reorder items.
              </p>
            )}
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
                      {group.items.map((item, idx) =>
                        renderItemCard(item, idx, group.items.length)
                      )}
                    </div>
                  )}
                </details>
              );
            })}
          </div>
        ) : viewMode === "list" ? (
          <div className="space-y-2.5">
            {!canReorder ? (
              <p className="text-xs text-muted">
                Drag handles are paused while filtering or sorting — switch back
                to <strong>Custom Order</strong> to drag and reorder items.
              </p>
            ) : (
              <p className="text-xs text-muted">
                Tip: Drag the grip handle on any row (or focus it and use Arrow
                Up / Down) to reorder, or adjust priority, quantity, and details
                inline.
              </p>
            )}
            {filteredItems.map((item) => renderItemRow(item))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item, idx) =>
              renderItemCard(item, idx, filteredItems.length)
            )}
          </div>
        )}
      </main>

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setEditItem(null);
          setPendingUrl("");
        }}
        defaultListId={list.id}
        editItem={editItem}
        initialUrl={pendingUrl}
        onSaved={(saved) => handleItemSaved(saved)}
      />

      <ShareListModal
        open={shareOpen}
        list={list}
        onClose={() => setShareOpen(false)}
        onUpdated={(updated) => setList(updated)}
      />

      <ListFormModal
        open={settingsOpen}
        editList={list}
        onClose={() => setSettingsOpen(false)}
        onSaved={async () => {
          await refreshListFromServer();
        }}
      />
    </div>
  );
}
