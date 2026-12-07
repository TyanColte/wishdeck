"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowLeft,
  Calendar,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  ListOrdered,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  clampGridCardSize,
  GRID_CARD_SIZE_DEFAULT,
  GRID_CARD_SIZE_STORAGE_KEY,
  GridSizeSlider,
} from "@/components/GridSizeSlider";
import { ItemCard } from "@/components/ItemCard";
import { ItemListRow, type QuickPatchPayload } from "@/components/ItemListRow";
import { ListFormModal } from "@/components/ListFormModal";
import {
  CollapsibleGroupSection,
  getCachedMapRef,
  GRID_CONTAINER_CLASS,
  GroupModeSelector,
  LayoutViewToggle,
  type ListViewMode,
} from "@/components/ListViewHelpers";
import { Navbar } from "@/components/Navbar";
import { PasteLinkBar } from "@/components/PasteLinkBar";
import type { PriorityBadgeMode } from "@/components/PriorityBadge";
import { QuickAddModal } from "@/components/QuickAddModal";
import { ShareListModal } from "@/components/ShareListModal";
import { useToast } from "@/components/ToastProvider";
import { getAccentMeta, getOccasionLabel } from "@/components/ui-constants";
import {
  buildRankMap,
  computeItemsTotal,
  formatGroupSubtotal,
  groupItemsByPriority,
  groupItemsByShop,
  sortItemsForDisplay,
  type ItemGroupMode,
  type ItemSortMode,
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

type ViewMode = ListViewMode;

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
  const [sortMode, setSortMode] = useState<ItemSortMode>("custom");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [gridCardSize, setGridCardSize] = useState<number>(
    GRID_CARD_SIZE_DEFAULT
  );
  const [groupMode, setGroupMode] = useState<ItemGroupMode>("none");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set()
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [refreshingIds, setRefreshingIds] = useState<Set<string>>(
    () => new Set()
  );

  const itemsRef = useRef<SerializedItem[]>(items);
  itemsRef.current = items;
  const viewModeRef = useRef<ViewMode>(viewMode);
  viewModeRef.current = viewMode;
  const itemElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const handleElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const itemElRefCallbacksRef = useRef<
    Map<string, (el: HTMLElement | null) => void>
  >(new Map());
  const handleRefCallbacksRef = useRef<
    Map<string, (el: HTMLButtonElement | null) => void>
  >(new Map());
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshingIdsRef = useRef<Set<string>>(new Set());

  const getItemElRef = useCallback(
    (itemId: string) =>
      getCachedMapRef(
        itemElsRef.current,
        itemElRefCallbacksRef.current,
        itemId
      ),
    []
  );

  const getHandleRef = useCallback(
    (itemId: string) =>
      getCachedMapRef(
        handleElsRef.current,
        handleRefCallbacksRef.current,
        itemId
      ),
    []
  );

  useEffect(() => {
    const activeIds = new Set(items.map((i) => i.id));
    for (const id of itemElRefCallbacksRef.current.keys()) {
      if (!activeIds.has(id)) {
        itemElRefCallbacksRef.current.delete(id);
      }
    }
    for (const id of handleRefCallbacksRef.current.keys()) {
      if (!activeIds.has(id)) {
        handleRefCallbacksRef.current.delete(id);
      }
    }
  }, [items]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("wishdeck-view-mode");
      if (saved === "list" || saved === "grid") {
        setViewMode(saved);
      }
      const savedSize = localStorage.getItem(GRID_CARD_SIZE_STORAGE_KEY);
      if (savedSize !== null) {
        setGridCardSize(clampGridCardSize(Number(savedSize)));
      }
      const savedGroup = localStorage.getItem("wishdeck-group-mode");
      if (savedGroup === "shop") {
        setGroupMode("shop");
      } else if (
        savedGroup === "priority" &&
        initialPayload.list.priorityMode === "tiers"
      ) {
        setGroupMode("priority");
      } else if (
        savedGroup === null &&
        localStorage.getItem("wishdeck-group-by-shop") === "1"
      ) {
        setGroupMode("shop");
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
  }, [initialPayload.list.priorityMode]);

  useEffect(() => {
    if (list.priorityMode === "numerical") {
      if (sortMode === "priority") setSortMode("custom");
      if (groupMode === "priority") setGroupMode("none");
    }
  }, [list.priorityMode, sortMode, groupMode]);

  const chooseViewMode = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem("wishdeck-view-mode", mode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleChangeGridSize = useCallback((nextSize: number) => {
    const clamped = clampGridCardSize(nextSize);
    setGridCardSize(clamped);
    try {
      localStorage.setItem(GRID_CARD_SIZE_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const chooseGroupMode = useCallback(
    (mode: ItemGroupMode) => {
      const safeMode: ItemGroupMode =
        list.priorityMode === "numerical" && mode === "priority" ? "none" : mode;
      setGroupMode(safeMode);
      try {
        localStorage.setItem("wishdeck-group-mode", safeMode);
      } catch {
        // Ignore storage errors
      }
    },
    [list.priorityMode]
  );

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

  const refreshListFromServer = useCallback(async () => {
    try {
      const res = await fetch(`/api/lists/${list.id}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as SerializedListPayload;
        setList(data.list);
        setItems(data.items);
        setClaimsHidden(data.claimsHidden);
      }
    } catch {
      // Ignore transient refresh failure
    }
  }, [list.id]);

  const handleItemSaved = useCallback((saved: SerializedItem) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.id === saved.id);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...saved };
        return next;
      }
      return [...prev, saved];
    });
  }, []);

  const handleDeleteItem = useCallback(
    async (itemId: string) => {
      try {
        const res = await fetch(`/api/items/${itemId}`, { method: "DELETE" });
        if (res.ok) {
          setItems((prev) => prev.filter((i) => i.id !== itemId));
          toast("Item removed", "info");
        } else {
          toast("Could not delete item", "error");
        }
      } catch {
        toast("Network error while deleting item", "error");
      }
    },
    [toast]
  );

  const handleMoveItem = useCallback(
    async (
      itemId: string,
      direction: "up" | "down",
      preserveHandleFocus = false
    ) => {
      const current = itemsRef.current;
      const idx = current.findIndex((i) => i.id === itemId);
      if (idx === -1) return;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= current.length) return;

      const reordered = [...current];
      const tmp = reordered[idx];
      reordered[idx] = reordered[targetIdx];
      reordered[targetIdx] = tmp;
      itemsRef.current = reordered;
      setItems(reordered);
      announce(
        `Moved ${tmp.title} to position ${targetIdx + 1} of ${reordered.length}`
      );

      if (preserveHandleFocus) {
        requestAnimationFrame(() => {
          handleElsRef.current.get(itemId)?.focus();
        });
      }

      try {
        const res = await fetch(`/api/items/${itemId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ moveDirection: direction }),
        });
        if (!res.ok) {
          await refreshListFromServer();
          toast("Could not reorder item", "error");
        }
      } catch {
        await refreshListFromServer();
        toast("Could not reorder item", "error");
      }
    },
    [announce, refreshListFromServer, toast]
  );

  const handleItemMoveWithFocus = useCallback(
    (itemId: string, direction: "up" | "down") => {
      void handleMoveItem(itemId, direction, true);
    },
    [handleMoveItem]
  );

  const handleQuickPatch = useCallback(
    async (itemId: string, patch: QuickPatchPayload): Promise<boolean> => {
      try {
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
      } catch {
        toast("Network error while updating item", "error");
        return false;
      }
    },
    [toast]
  );

  const handleRefreshItem = useCallback(
    async (itemId: string) => {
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
    },
    [announce, toast]
  );

  const handleEditItem = useCallback((it: SerializedItem) => {
    setPendingUrl("");
    setEditItem(it);
    setQuickAddOpen(true);
  }, []);

  const canReorder =
    sortMode === "custom" && search === "" && groupMode === "none";
  const canReorderRef = useRef(canReorder);
  canReorderRef.current = canReorder;

  const handleDragHandlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, itemId: string) => {
      if (e.button !== 0 || !canReorderRef.current) return;

      dragCleanupRef.current?.();
      const startX = e.clientX;
      const startY = e.clientY;
      const startOrderIds = itemsRef.current.map((i) => i.id);
      let activated = false;
      let rafId: number | null = null;
      let latestX = startX;
      let latestY = startY;

      const runHitTest = (clientX: number, clientY: number) => {
        if (clientY < 72) {
          window.scrollBy(0, -10);
        } else if (clientY > window.innerHeight - 72) {
          window.scrollBy(0, 10);
        }

        const current = itemsRef.current;
        const currentIndex = current.findIndex((i) => i.id === itemId);
        if (currentIndex === -1) return;

        const siblings = current.filter((i) => i.id !== itemId);
        let targetIndex = 0;
        const isGrid = viewModeRef.current === "grid";

        for (const sib of siblings) {
          const el = itemElsRef.current.get(sib.id);
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (isGrid) {
            if (clientY > rect.bottom) {
              targetIndex++;
            } else if (
              clientY >= rect.top &&
              clientY <= rect.bottom &&
              clientX > rect.left + rect.width / 2
            ) {
              targetIndex++;
            }
          } else {
            const midY = rect.top + rect.height / 2;
            if (clientY > midY) {
              targetIndex++;
            }
          }
        }

        if (targetIndex !== currentIndex) {
          const next = [...siblings];
          next.splice(targetIndex, 0, current[currentIndex]);
          itemsRef.current = next;
          setItems(next);
        }
      };

      const cancelPendingRaf = () => {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      const onPointerMove = (ev: PointerEvent) => {
        latestX = ev.clientX;
        latestY = ev.clientY;
        if (!activated) {
          if (Math.hypot(latestX - startX, latestY - startY) < 4) return;
          activated = true;
          setDraggingId(itemId);
        }

        if (rafId === null) {
          rafId = window.requestAnimationFrame(() => {
            rafId = null;
            runHitTest(latestX, latestY);
          });
        }
      };

      const detachListeners = () => {
        cancelPendingRaf();
        document.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("pointerup", finishDrag);
        document.removeEventListener("pointercancel", finishDrag);
        dragCleanupRef.current = null;
      };

      const finishDrag = async () => {
        detachListeners();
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

        try {
          const res = await fetch(`/api/lists/${list.id}/reorder`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ itemIds: finalIds }),
          });
          if (!res.ok) {
            await refreshListFromServer();
            toast("Could not save new order", "error");
          }
        } catch {
          await refreshListFromServer();
          toast("Could not save new order", "error");
        }
      };

      document.addEventListener("pointermove", onPointerMove);
      document.addEventListener("pointerup", finishDrag);
      document.addEventListener("pointercancel", finishDrag);
      dragCleanupRef.current = detachListeners;
    },
    [announce, list.id, refreshListFromServer, toast]
  );

  const handleDeleteList = async () => {
    try {
      const res = await fetch(`/api/lists/${list.id}`, { method: "DELETE" });
      if (res.ok) {
        toast("Wishlist deleted", "info");
        router.push("/");
        router.refresh();
      } else {
        toast("Failed to delete wishlist", "error");
      }
    } catch {
      toast("Network error while deleting wishlist", "error");
    }
  };

  const rankById = useMemo(() => buildRankMap(items), [items]);

  const badgeMode: PriorityBadgeMode =
    list.priorityMode === "numerical" ? "numerical" : "tiers";

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q
      ? items.filter(
          (i) =>
            i.title.toLowerCase().includes(q) ||
            i.storeName.toLowerCase().includes(q) ||
            i.notes.toLowerCase().includes(q)
        )
      : items;
  }, [items, search]);

  const displayedItems = useMemo(
    () =>
      sortItemsForDisplay(filteredItems, {
        sortMode,
        priorityMode: list.priorityMode,
        rankById,
        preferPriorityInShop: groupMode === "shop",
      }),
    [filteredItems, sortMode, list.priorityMode, rankById, groupMode]
  );

  const activeGroups = useMemo(() => {
    if (groupMode === "shop") {
      return groupItemsByShop(displayedItems);
    }
    if (groupMode === "priority" && list.priorityMode === "tiers") {
      return groupItemsByPriority(displayedItems);
    }
    return [];
  }, [groupMode, displayedItems, list.priorityMode]);

  const listTotal = useMemo(() => computeItemsTotal(items), [items]);
  const formattedListTotal = formatGroupSubtotal(
    listTotal.totalCents,
    listTotal.currency
  );

  const allGroupsCollapsed =
    activeGroups.length > 0 &&
    activeGroups.every((g) => collapsedGroups.has(`${groupMode}:${g.key}`));

  const toggleGroupCollapsed = useCallback(
    (key: string) => {
      const scopedKey = `${groupMode}:${key}`;
      setCollapsedGroups((prev) => {
        const next = new Set(prev);
        if (next.has(scopedKey)) next.delete(scopedKey);
        else next.add(scopedKey);
        return next;
      });
    },
    [groupMode]
  );

  const toggleAllGroups = () => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (allGroupsCollapsed) {
        for (const g of activeGroups) {
          next.delete(`${groupMode}:${g.key}`);
        }
      } else {
        for (const g of activeGroups) {
          next.add(`${groupMode}:${g.key}`);
        }
      }
      return next;
    });
  };

  const reorderModeLabel =
    list.priorityMode === "numerical"
      ? "Priority Order (#1–#N)"
      : "Custom Order";
  const accent = getAccentMeta(list.accentColor);

  const gridStyle = useMemo(
    () =>
      ({
        "--card-min-width": `${gridCardSize}px`,
      }) as CSSProperties,
    [gridCardSize]
  );

  const renderItemRow = (item: SerializedItem) => (
    <ItemListRow
      key={item.id}
      item={item}
      isOwner={true}
      claimsHidden={claimsHidden}
      canClaim={false}
      priorityBadgeMode={badgeMode}
      priorityRank={rankById.get(item.id)}
      hideTierPriorityInput={list.priorityMode === "numerical"}
      reorderModeLabel={reorderModeLabel}
      canDrag={canReorder}
      isDragging={draggingId === item.id}
      rowRef={getItemElRef(item.id)}
      handleRef={getHandleRef(item.id)}
      onDragHandlePointerDown={handleDragHandlePointerDown}
      onKeyboardMove={handleItemMoveWithFocus}
      onQuickPatch={handleQuickPatch}
      isRefreshing={refreshingIds.has(item.id)}
      onRefresh={item.url ? handleRefreshItem : undefined}
      onEdit={handleEditItem}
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
      priorityBadgeMode={badgeMode}
      priorityRank={rankById.get(item.id)}
      canDrag={canReorder}
      isDragging={draggingId === item.id}
      reorderModeLabel={reorderModeLabel}
      cardRef={getItemElRef(item.id)}
      handleRef={getHandleRef(item.id)}
      onDragHandlePointerDown={handleDragHandlePointerDown}
      onKeyboardMove={handleItemMoveWithFocus}
      isFirst={idx === 0 || !canReorder}
      isLast={idx === total - 1 || !canReorder}
      isRefreshing={refreshingIds.has(item.id)}
      onRefresh={item.url ? handleRefreshItem : undefined}
      onEdit={handleEditItem}
      onDelete={handleDeleteItem}
      onMove={handleItemMoveWithFocus}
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
                {list.priorityMode === "numerical" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-fg">
                    <ListOrdered className="h-3.5 w-3.5 text-accent" />
                    Numerical Priority (#1–#N)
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
                {displayedItems.length} of {items.length}{" "}
                {items.length === 1 ? "item" : "items"}
              </span>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as ItemSortMode)}
                aria-label="Sort items"
                className="rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-fg"
              >
                <option value="custom">
                  {list.priorityMode === "numerical"
                    ? "Priority Order (#1–#N)"
                    : "Custom Order"}
                </option>
                {list.priorityMode === "tiers" && (
                  <option value="priority">Must Have First</option>
                )}
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>

              <GroupModeSelector
                value={groupMode}
                onChange={chooseGroupMode}
                showPriorityOption={list.priorityMode === "tiers"}
              />

              {groupMode !== "none" && activeGroups.length > 1 && (
                <button
                  type="button"
                  onClick={toggleAllGroups}
                  aria-expanded={!allGroupsCollapsed}
                  title={
                    allGroupsCollapsed
                      ? "Expand all groups"
                      : "Collapse all groups"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-fg transition hover:bg-surface-2"
                >
                  {allGroupsCollapsed ? (
                    <ChevronsUpDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronsDownUp className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {allGroupsCollapsed ? "Expand All" : "Collapse All"}
                  </span>
                </button>
              )}

              {viewMode === "grid" && (
                <GridSizeSlider
                  value={gridCardSize}
                  onChange={handleChangeGridSize}
                />
              )}

              <LayoutViewToggle
                value={viewMode}
                onChange={chooseViewMode}
                listTitle="List view with drag reorder & quick edit"
              />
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
        ) : displayedItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface px-6 py-10 text-center text-sm text-muted">
            No items match your filter.
          </div>
        ) : groupMode !== "none" ? (
          <div className="space-y-6">
            <p className="text-xs text-muted">
              Drag handles are paused while grouping — switch Group By to{" "}
              <strong>None</strong> in <strong>{reorderModeLabel}</strong> to
              reorder items.
            </p>
            {activeGroups.map((group) => {
              const subtotal = formatGroupSubtotal(
                group.totalCents,
                group.currency
              );
              const isCollapsed = collapsedGroups.has(
                `${groupMode}:${group.key}`
              );
              return (
                <CollapsibleGroupSection
                  key={`${groupMode}:${group.key}`}
                  groupKey={group.key}
                  groupMode={groupMode}
                  label={group.label}
                  itemCount={group.items.length}
                  subtotal={subtotal}
                  isCollapsed={isCollapsed}
                  onToggle={toggleGroupCollapsed}
                >
                  {viewMode === "list" ? (
                    <div className="space-y-2.5 pt-1">
                      {group.items.map((item) => renderItemRow(item))}
                    </div>
                  ) : (
                    <div
                      style={gridStyle}
                      className={`${GRID_CONTAINER_CLASS} pt-1`}
                    >
                      {group.items.map((item, idx) =>
                        renderItemCard(item, idx, group.items.length)
                      )}
                    </div>
                  )}
                </CollapsibleGroupSection>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2.5">
            {!canReorder ? (
              <p className="text-xs text-muted">
                Drag handles are paused while filtering or sorting — switch back
                to <strong>{reorderModeLabel}</strong> to drag and reorder
                items.
              </p>
            ) : (
              <p className="text-xs text-muted">
                Tip: Drag the grip handle on any{" "}
                {viewMode === "grid" ? "card" : "row"} (or focus it and use
                arrow keys) to{" "}
                {list.priorityMode === "numerical"
                  ? "set #1–#N priority ranks"
                  : "reorder"}
                {viewMode === "list"
                  ? ", or adjust details inline"
                  : ""}
                .
              </p>
            )}
            {viewMode === "list" ? (
              <div className="space-y-2.5">
                {displayedItems.map((item) => renderItemRow(item))}
              </div>
            ) : (
              <div style={gridStyle} className={GRID_CONTAINER_CLASS}>
                {displayedItems.map((item, idx) =>
                  renderItemCard(item, idx, displayedItems.length)
                )}
              </div>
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
        priorityMode={list.priorityMode}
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
        onSaved={async (updatedList) => {
          const surpriseChanged = updatedList.surpriseMode !== list.surpriseMode;
          setList(updatedList);
          if (surpriseChanged) {
            await refreshListFromServer();
          }
        }}
      />
    </div>
  );
}
