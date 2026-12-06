import { describe, expect, it } from "vitest";
import {
  computeItemsTotal,
  formatGroupSubtotal,
  groupItemsByShop,
  normalizeShopLabel,
  type GroupableItem,
} from "@/lib/item-grouping";

interface TestItem extends GroupableItem {
  id: string;
}

describe("Item grouping by shop", () => {
  it("normalizes store labels with URL fallback and Other default", () => {
    expect(normalizeShopLabel("  Target  ", "https://www.amazon.com/dp/1")).toBe(
      "Target"
    );
    expect(normalizeShopLabel("", "https://www.etsy.com/listing/123")).toBe(
      "Etsy"
    );
    expect(normalizeShopLabel("   ", "https://shop.lego.com/product")).toBe(
      "Lego"
    );
    expect(normalizeShopLabel("", "")).toBe("Other");
    expect(normalizeShopLabel("", "javascript:alert(1)")).toBe("Other");
  });

  it("merges stores case-insensitively, sorts alphabetically with Other last, and preserves within-shop order", () => {
    const items: TestItem[] = [
      { id: "1", storeName: "", url: "", priceCents: 1000, currency: "USD", quantity: 1 },
      { id: "2", storeName: "Target", url: "", priceCents: 2500, currency: "USD", quantity: 1 },
      { id: "3", storeName: "amazon", url: "", priceCents: 1500, currency: "USD", quantity: 2 },
      { id: "4", storeName: "", url: "https://www.etsy.com/listing/99", priceCents: null, currency: "USD", quantity: 1 },
      { id: "5", storeName: "Amazon", url: "", priceCents: 500, currency: "USD", quantity: 1 },
    ];

    const groups = groupItemsByShop(items);
    expect(groups.map((g) => g.label)).toEqual([
      "amazon",
      "Etsy",
      "Target",
      "Other",
    ]);
    expect(groups[0].items.map((i) => i.id)).toEqual(["3", "5"]);
    expect(groups[0].totalCents).toBe(3500);
    expect(groups[0].currency).toBe("USD");
    expect(groups[1].totalCents).toBeNull();
    expect(groups[1].currency).toBeNull();
    expect(groups[3].totalCents).toBe(1000);
  });

  it("drops subtotal when a single store mixes currencies and formats single-currency totals", () => {
    const mixed: TestItem[] = [
      { id: "a", storeName: "Store", url: "", priceCents: 1000, currency: "USD", quantity: 1 },
      { id: "b", storeName: "Store", url: "", priceCents: 2000, currency: "EUR", quantity: 1 },
    ];

    const [group] = groupItemsByShop(mixed);
    expect(group.totalCents).toBeNull();
    expect(group.currency).toBeNull();

    expect(formatGroupSubtotal(3500, "USD")).toBe("$35.00");
    expect(formatGroupSubtotal(4299, "GBP")).toBe("£42.99");
    expect(formatGroupSubtotal(1999, "EUR")).toBe("€19.99");
    expect(formatGroupSubtotal(250000, "JPY")).toBe("¥2500");
    expect(formatGroupSubtotal(1250, "CAD")).toBe("CA$12.50");
    expect(formatGroupSubtotal(1250, "AUD")).toBe("A$12.50");
    expect(formatGroupSubtotal(null, "USD")).toBeNull();
  });

  it("computes list-wide totals across quantities while rejecting mixed currencies", () => {
    expect(computeItemsTotal([])).toEqual({
      totalCents: null,
      currency: null,
      pricedCount: 0,
    });

    expect(
      computeItemsTotal([
        { priceCents: null, currency: "USD", quantity: 1 },
        { priceCents: 1250, currency: "cad", quantity: 3 },
        { priceCents: 500, currency: "CAD", quantity: 1 },
      ])
    ).toEqual({
      totalCents: 4250,
      currency: "CAD",
      pricedCount: 2,
    });

    expect(
      computeItemsTotal([
        { priceCents: 1000, currency: "USD", quantity: 1 },
        { priceCents: 1000, currency: "EUR", quantity: 1 },
      ])
    ).toEqual({
      totalCents: null,
      currency: null,
      pricedCount: 2,
    });
  });
});
