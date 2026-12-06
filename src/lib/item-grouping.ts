import { inferStoreName } from "@/lib/url-extract";

export interface ShopGroup<T> {
  key: string;
  label: string;
  items: T[];
  totalCents: number | null;
  currency: string | null;
}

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
