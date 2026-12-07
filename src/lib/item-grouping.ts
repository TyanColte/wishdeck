import type {
  ItemPriority,
  PriorityMode,
  SharedViewPreference,
} from "@/lib/types";
import { inferStoreName } from "@/lib/url-extract";

export type ItemSortMode = "custom" | "priority" | "price_asc" | "price_desc";
export type ItemGroupMode = "none" | "shop" | "priority";

export interface ShopGroup<T> {
  key: string;
  label: string;
  items: T[];
  totalCents: number | null;
  currency: string | null;
}

export interface PriorityGroup<T> {
  key: ItemPriority;
  label: string;
  items: T[];
  totalCents: number | null;
  currency: string | null;
}

export const PRIORITY_TIER_ORDER: ItemPriority[] = [
  "must_have",
  "normal",
  "low",
];

export const PRIORITY_TIER_RANK: Record<ItemPriority, number> = {
  must_have: 0,
  normal: 1,
  low: 2,
};

export const PRIORITY_TIER_LABELS: Record<ItemPriority, string> = {
  must_have: "Must Have",
  normal: "Normal",
  low: "Nice to Have",
};

export interface ListTotalSummary {
  totalCents: number | null;
  currency: string | null;
  pricedCount: number;
}

export interface GroupableItem {
  storeName: string;
  url: string;
  priceCents: number | null;
  currency: string;
  quantity: number;
}

const SUBTOTAL_SYMBOLS: Record<string, string> = {
  GBP: "£",
  EUR: "€",
  JPY: "¥",
  CAD: "CA$",
  AUD: "A$",
  USD: "$",
};

export function normalizeShopLabel(
  storeName: string | null | undefined,
  url?: string | null
): string {
  const trimmed = (storeName || "").trim();
  if (trimmed) {
    return trimmed;
  }

  const rawUrl = (url || "").trim();
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const inferred = inferStoreName(parsed).trim();
        if (inferred) {
          return inferred;
        }
      }
    } catch {
      // Fall back to Other
    }
  }

  return "Other";
}

export function formatGroupSubtotal(
  totalCents: number | null,
  currency: string | null
): string | null {
  if (totalCents === null || !Number.isFinite(totalCents) || !currency) {
    return null;
  }
  const code = currency.toUpperCase();
  const symbol = SUBTOTAL_SYMBOLS[code] ?? "$";
  if (code === "JPY") {
    return `${symbol}${Math.round(totalCents / 100)}`;
  }
  return `${symbol}${(totalCents / 100).toFixed(2)}`;
}

export function computeItemsTotal<
  T extends Pick<GroupableItem, "priceCents" | "currency" | "quantity">,
>(items: T[]): ListTotalSummary {
  let totalCents = 0;
  let pricedCount = 0;
  const currencies = new Set<string>();

  for (const item of items) {
    if (item.priceCents !== null && Number.isFinite(item.priceCents)) {
      const qty =
        Number.isFinite(item.quantity) && item.quantity > 0
          ? Math.floor(item.quantity)
          : 1;
      pricedCount++;
      totalCents += item.priceCents * qty;
      currencies.add((item.currency || "USD").toUpperCase());
    }
  }

  const currency =
    pricedCount > 0 && currencies.size === 1
      ? Array.from(currencies)[0]
      : null;

  return {
    totalCents: currency ? totalCents : null,
    currency,
    pricedCount,
  };
}

export function groupItemsByShop<T extends GroupableItem>(
  items: T[]
): ShopGroup<T>[] {
  const buckets = new Map<
    string,
    {
      key: string;
      label: string;
      items: T[];
    }
  >();

  for (const item of items) {
    const label = normalizeShopLabel(item.storeName, item.url);
    const key = label.toLowerCase();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        label,
        items: [],
      };
      buckets.set(key, bucket);
    }

    bucket.items.push(item);
  }

  const groups: ShopGroup<T>[] = [];
  for (const bucket of buckets.values()) {
    const summary = computeItemsTotal(bucket.items);
    groups.push({
      key: bucket.key,
      label: bucket.label,
      items: bucket.items,
      totalCents: summary.totalCents,
      currency: summary.currency,
    });
  }

  groups.sort((a, b) => {
    const aIsOther = a.key === "other";
    const bIsOther = b.key === "other";
    if (aIsOther && !bIsOther) return 1;
    if (bIsOther && !aIsOther) return -1;
    return a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
  });

  return groups;
}

/**
 * Maps each item ID to its 1-based canonical rank in the owner's full list order.
 */
export function buildRankMap<T extends { id: string }>(
  items: T[]
): Map<string, number> {
  const rankById = new Map<string, number>();
  for (let i = 0; i < items.length; i++) {
    rankById.set(items[i].id, i + 1);
  }
  return rankById;
}

function compareRank(
  aId: string,
  bId: string,
  rankById: Map<string, number>
): number {
  return (
    (rankById.get(aId) ?? Number.MAX_SAFE_INTEGER) -
    (rankById.get(bId) ?? Number.MAX_SAFE_INTEGER)
  );
}

/**
 * Returns a newly sorted copy of items for display in owner or shared views.
 */
export function sortItemsForDisplay<
  T extends { id: string; priority: ItemPriority; priceCents: number | null },
>(
  items: T[],
  options: {
    sortMode: ItemSortMode;
    priorityMode: PriorityMode;
    rankById: Map<string, number>;
    preferPriorityInShop?: boolean;
  }
): T[] {
  const { sortMode, priorityMode, rankById, preferPriorityInShop } = options;
  const copy = [...items];

  if (
    preferPriorityInShop &&
    sortMode !== "price_asc" &&
    sortMode !== "price_desc"
  ) {
    return copy.sort((a, b) => {
      if (priorityMode === "tiers") {
        const tierDiff =
          PRIORITY_TIER_RANK[a.priority] - PRIORITY_TIER_RANK[b.priority];
        if (tierDiff !== 0) return tierDiff;
      }
      return compareRank(a.id, b.id, rankById);
    });
  }

  return copy.sort((a, b) => {
    if (sortMode === "priority") {
      const tierDiff =
        PRIORITY_TIER_RANK[a.priority] - PRIORITY_TIER_RANK[b.priority];
      if (tierDiff !== 0) return tierDiff;
      return compareRank(a.id, b.id, rankById);
    }

    if (sortMode === "price_asc" || sortMode === "price_desc") {
      const priceDiff =
        sortMode === "price_asc"
          ? (a.priceCents ?? Number.MAX_SAFE_INTEGER) -
            (b.priceCents ?? Number.MAX_SAFE_INTEGER)
          : (b.priceCents ?? -1) - (a.priceCents ?? -1);
      if (priceDiff !== 0) return priceDiff;
      if (priorityMode === "tiers") {
        const tierDiff =
          PRIORITY_TIER_RANK[a.priority] - PRIORITY_TIER_RANK[b.priority];
        if (tierDiff !== 0) return tierDiff;
      }
      return compareRank(a.id, b.id, rankById);
    }

    return compareRank(a.id, b.id, rankById);
  });
}

/**
 * Groups items into fixed Must Have -> Normal -> Nice to Have buckets, omitting empty tiers.
 */
export function groupItemsByPriority<
  T extends GroupableItem & { priority: ItemPriority },
>(items: T[]): PriorityGroup<T>[] {
  const buckets: Record<ItemPriority, T[]> = {
    must_have: [],
    normal: [],
    low: [],
  };

  for (const item of items) {
    const key: ItemPriority =
      item.priority === "must_have" || item.priority === "low"
        ? item.priority
        : "normal";
    buckets[key].push(item);
  }

  const groups: PriorityGroup<T>[] = [];
  for (const key of PRIORITY_TIER_ORDER) {
    const bucketItems = buckets[key];
    if (bucketItems.length === 0) continue;
    const summary = computeItemsTotal(bucketItems);
    groups.push({
      key,
      label: PRIORITY_TIER_LABELS[key],
      items: bucketItems,
      totalCents: summary.totalCents,
      currency: summary.currency,
    });
  }

  return groups;
}

/**
 * Resolves the initial sort/grouping state and human label for an owner's preferred shared view.
 */
export function getPreferredSharedView(
  priorityMode: PriorityMode,
  pref: SharedViewPreference
): { sortMode: ItemSortMode; groupMode: ItemGroupMode; label: string } {
  if (pref === "priority") {
    return priorityMode === "numerical"
      ? {
          sortMode: "custom",
          groupMode: "none",
          label: "By Numerical Priority",
        }
      : {
          sortMode: "priority",
          groupMode: "priority",
          label: "By Priority Category",
        };
  }

  if (pref === "shop") {
    return {
      sortMode: priorityMode === "numerical" ? "custom" : "priority",
      groupMode: "shop",
      label: "By Store",
    };
  }

  return {
    sortMode: "custom",
    groupMode: "none",
    label: "No Preference",
  };
}
