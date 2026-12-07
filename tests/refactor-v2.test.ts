import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let mockCurrentUser: import("@/lib/types").User | null = null;
let mockHeadersMap: Record<string, string> = {};

vi.mock("next/headers", () => ({
  headers: async () => new Headers(mockHeadersMap),
  cookies: async () => ({
    get: () => undefined,
    set: () => undefined,
    delete: () => undefined,
  }),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    getCurrentUser: async () => mockCurrentUser,
    getGuestTokenHash: async () => null,
  };
});

vi.mock("@/lib/scraper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scraper")>();
  return {
    ...actual,
    scrapeUrl: vi.fn(),
  };
});

vi.mock("@/lib/images", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/images")>();
  return {
    ...actual,
    cacheRemoteImage: vi.fn(),
    cleanupUnusedImages: vi.fn().mockResolvedValue(undefined),
  };
});

import { PATCH as patchItemRoute } from "@/app/api/items/[id]/route";
import { POST as refreshItemRoute } from "@/app/api/items/[id]/refresh/route";
import { POST as createItemRoute } from "@/app/api/lists/[id]/items/route";
import { GET as getListRoute } from "@/app/api/lists/[id]/route";
import { GET as getListsRoute, POST as createListRoute } from "@/app/api/lists/route";
import { GET as getSharedRoute } from "@/app/api/shared/[slug]/route";
import {
  mapUserRow,
  sanitizeNextPath,
  shouldUseSecureCookie,
  type UserRow,
} from "@/lib/auth";
import {
  createId,
  createShareSlug,
  initSchema,
  SCHEMA_VERSION,
  setDbForTests,
} from "@/lib/db";
import {
  MAX_PRICE_CENTS,
  noStoreJson,
  optString,
  parseBoundedCents,
} from "@/lib/http";
import { cacheRemoteImage, cleanupUnusedImages } from "@/lib/images";
import { scrapeUrl } from "@/lib/scraper";
import type { SerializedItem, User } from "@/lib/types";
import {
  createClaimAtomic,
  getOwnedListOptions,
  type ItemRow,
  serializeItemForOwner,
  updateClaimAtomic,
} from "@/lib/wishlist-service";

function insertUser(db: Database.Database, username: string): User {
  const id = createId();
  const ts = "2026-01-01T00:00:00.000Z";
  db.prepare(
    `INSERT INTO users (id, email, username, display_name, password_hash, role, auth_provider, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'hash', 'user', 'local', ?, ?)`
  ).run(id, `${username}@example.com`, username, username, ts, ts);
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow;
  return mapUserRow(row);
}

describe("Refactor v2 hardening, serialization & DB schema invariants", () => {
  let db: Database.Database;
  let owner: User;
  let shopper: User;

  beforeEach(() => {
    db = new Database(":memory:");
    setDbForTests(db);
    owner = insertUser(db, "owner");
    shopper = insertUser(db, "shopper");
    mockCurrentUser = owner;
    mockHeadersMap = {};
    vi.clearAllMocks();
  });

  afterEach(() => {
    mockCurrentUser = null;
    mockHeadersMap = {};
    setDbForTests(null);
    db.close();
  });

  it("provides optString, bounded parseBoundedCents, and private no-store Vary:Cookie JSON responses", async () => {
    expect(optString("hello")).toBe("hello");
    expect(optString("")).toBe("");
    expect(optString(123)).toBeUndefined();
    expect(optString(null)).toBeUndefined();
    expect(optString({ a: 1 })).toBeUndefined();

    expect(parseBoundedCents(0)).toBe(0);
    expect(parseBoundedCents(1999.4)).toBe(1999);
    expect(parseBoundedCents(MAX_PRICE_CENTS)).toBe(MAX_PRICE_CENTS);
    expect(parseBoundedCents(-1)).toBeNull();
    expect(parseBoundedCents(MAX_PRICE_CENTS + 1)).toBeNull();
    expect(parseBoundedCents(Number.NaN)).toBeNull();
    expect(parseBoundedCents(Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseBoundedCents("1999")).toBeNull();

    const res = noStoreJson({ ok: true }, { status: 201 });
    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Vary")).toBe("Cookie");
    expect(await res.json()).toEqual({ ok: true });
  });

  it("rejects control chars/backslashes in sanitizeNextPath and parses multi-hop x-forwarded-proto", async () => {
    expect(sanitizeNextPath("/lists/123?tab=all")).toBe("/lists/123?tab=all");
    expect(sanitizeNextPath("/lists/\x00123")).toBe("/");
    expect(sanitizeNextPath("/lists/\nLocation: https://evil.test")).toBe("/");
    expect(sanitizeNextPath("/lists\\evil")).toBe("/");
    expect(sanitizeNextPath("//evil.test")).toBe("/");

    mockHeadersMap = { "x-forwarded-proto": "https, http", host: "localhost:3040" };
    expect(await shouldUseSecureCookie()).toBe(true);

    mockHeadersMap = { "x-forwarded-proto": "http, https", host: "wish.example.com" };
    expect(await shouldUseSecureCookie()).toBe(false);

    mockHeadersMap = { host: "192.168.1.50:3040" };
    expect(await shouldUseSecureCookie()).toBe(false);
  });

  it("sets user_version and updates indexes cleanly in initSchema", () => {
    const version = db.pragma("user_version", { simple: true }) as number;
    expect(version).toBe(SCHEMA_VERSION);

    const indexes = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
      .all() as Array<{ name: string }>;
    const names = new Set(indexes.map((i) => i.name));

    expect(names.has("idx_items_list")).toBe(false);
    expect(names.has("idx_lists_slug")).toBe(false);
    expect(names.has("idx_items_list_order")).toBe(true);
    expect(names.has("idx_saved_lists_list")).toBe(true);

    // Subsequent call returns early without failing
    initSchema(db);
    expect(db.pragma("user_version", { simple: true })).toBe(SCHEMA_VERSION);
  });

  it("includes priorityMode in getOwnedListOptions and enforces surprise_mode in serializeItemForOwner", () => {
    const listNum = createId();
    const listTiers = createId();
    const slug = createShareSlug();
    const ts = "2026-01-01T00:00:00.000Z";

    db.prepare(
      `INSERT INTO lists (id, owner_id, title, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, priority_mode, created_at, updated_at, last_active_at)
       VALUES (?, ?, 'Ranked', 'general', 'cobalt', 'unlisted', ?, 1, 1, 'numerical', ?, ?, ?)`
    ).run(listNum, owner.id, slug, ts, ts, ts);

    db.prepare(
      `INSERT INTO lists (id, owner_id, title, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, priority_mode, created_at, updated_at, last_active_at)
       VALUES (?, ?, 'Tiered', 'general', 'cobalt', 'unlisted', ?, 0, 1, 'tiers', ?, ?, ?)`
    ).run(listTiers, owner.id, createShareSlug(), ts, ts, "2026-01-02T00:00:00.000Z");

    expect(getOwnedListOptions(owner.id)).toEqual([
      { id: listTiers, title: "Tiered", priorityMode: "tiers" },
      { id: listNum, title: "Ranked", priorityMode: "numerical" },
    ]);

    const item1 = createId();
    const item2 = createId();
    db.prepare(
      `INSERT INTO items (id, list_id, title, sort_order, created_at, updated_at)
       VALUES (?, ?, 'Secret Gift', 0, ?, ?)`
    ).run(item1, listNum, ts, ts);
    db.prepare(
      `INSERT INTO items (id, list_id, title, sort_order, created_at, updated_at)
       VALUES (?, ?, 'Revealed Gift', 0, ?, ?)`
    ).run(item2, listTiers, ts, ts);

    createClaimAtomic({
      itemId: item1,
      viewer: shopper,
      guestTokenHash: null,
      claimerName: "Shopper",
      status: "reserved",
      quantity: 1,
      note: "Wrapped",
    });
    createClaimAtomic({
      itemId: item2,
      viewer: shopper,
      guestTokenHash: null,
      claimerName: "Shopper",
      status: "purchased",
      quantity: 1,
      note: "Delivered",
    });

    const row1 = db.prepare("SELECT * FROM items WHERE id = ?").get(item1) as ItemRow;
    const row2 = db.prepare("SELECT * FROM items WHERE id = ?").get(item2) as ItemRow;

    expect(serializeItemForOwner(row1, owner).claimSummary).toBeNull();
    const revealed = serializeItemForOwner(row2, owner);
    expect(revealed.claimSummary?.status).toBe("purchased");
    expect(revealed.claimSummary?.purchasedCount).toBe(1);
  });

  it("guards non-string inputs in createClaimAtomic/updateClaimAtomic and list/item endpoints", async () => {
    const listId = createId();
    const ts = "2026-01-01T00:00:00.000Z";
    db.prepare(
      `INSERT INTO lists (id, owner_id, title, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at)
       VALUES (?, ?, 'Test List', 'general', 'cobalt', 'unlisted', ?, 0, 1, ?, ?)`
    ).run(listId, owner.id, createShareSlug(), ts, ts);

    const itemId = createId();
    db.prepare(
      `INSERT INTO items (id, list_id, title, price_text, price_cents, sort_order, created_at, updated_at)
       VALUES (?, ?, 'Item A', '$25.00', 2500, 0, ?, ?)`
    ).run(itemId, listId, ts, ts);

    const created = createClaimAtomic({
      itemId,
      viewer: shopper,
      guestTokenHash: null,
      claimerName: 123 as unknown as string,
      status: "reserved",
      quantity: 1,
      note: { bad: true } as unknown as string,
    });
    expect(created.claim.claimerName).toBe("A gift giver");
    expect(created.claim.note).toBe("");

    const updatedClaim = updateClaimAtomic({
      claimId: created.claim.id,
      viewer: shopper,
      guestTokenHash: null,
      note: 999 as unknown as string,
    });
    expect(updatedClaim.claims[0].note).toBe("");

    // Malformed non-string fields on POST /api/lists should return 400 (not 500)
    const badListRes = await createListRoute(
      new Request("http://localhost/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: 123, description: { bad: true } }),
      })
    );
    expect(badListRes.status).toBe(400);

    // Non-string fields on POST /api/lists/[id]/items should return 400 (not 500)
    const badItemRes = await createItemRoute(
      new Request(`http://localhost/api/lists/${listId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: ["not-a-string"] }),
      }),
      { params: Promise.resolve({ id: listId }) }
    );
    expect(badItemRes.status).toBe(400);
  });

  it("clears stale price_cents on non-numeric priceText, sets no-store headers, and keeps local image on refresh fallback", async () => {
    const listId = createId();
    const slug = createShareSlug();
    const ts = "2026-01-01T00:00:00.000Z";
    db.prepare(
      `INSERT INTO lists (id, owner_id, title, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at)
       VALUES (?, ?, 'Revealed List', 'general', 'cobalt', 'unlisted', ?, 0, 1, ?, ?)`
    ).run(listId, owner.id, slug, ts, ts);

    const localImg = `/api/images/${"a".repeat(32)}.png`;
    const itemId = createId();
    db.prepare(
      `INSERT INTO items (id, list_id, title, url, image_url, price_text, price_cents, sort_order, created_at, updated_at)
       VALUES (?, ?, 'Headphones', 'https://example.com/p', ?, '$99.00', 9900, 0, ?, ?)`
    ).run(itemId, listId, localImg, ts, ts);

    createClaimAtomic({
      itemId,
      viewer: shopper,
      guestTokenHash: null,
      claimerName: "Shopper",
      status: "reserved",
      quantity: 1,
      note: "",
    });

    // Check noStoreJson headers on GET endpoints
    for (const res of [
      await getListsRoute(),
      await getListRoute(new Request(`http://localhost/api/lists/${listId}`), {
        params: Promise.resolve({ id: listId }),
      }),
      await getSharedRoute(new Request(`http://localhost/api/shared/${slug}`), {
        params: Promise.resolve({ slug }),
      }),
    ]) {
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(res.headers.get("Vary")).toBe("Cookie");
    }

    // PATCH with non-numeric priceText clears stale price_cents and preserves claimSummary
    const patchRes = await patchItemRoute(
      new Request(`http://localhost/api/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceText: "TBD" }),
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(patchRes.status).toBe(200);
    expect(patchRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(patchRes.headers.get("Vary")).toBe("Cookie");
    const patchJson = (await patchRes.json()) as { item: SerializedItem };
    expect(patchJson.item.priceText).toBe("TBD");
    expect(patchJson.item.priceCents).toBeNull();
    expect(patchJson.item.claimSummary?.status).toBe("reserved");

    // Refresh when remote image cache falls back to remote URL preserves existing local asset
    vi.mocked(scrapeUrl).mockResolvedValueOnce({
      url: "https://example.com/p",
      title: "Headphones Pro",
      imageUrl: "https://cdn.example.com/blocked.jpg",
      imageCandidates: ["https://cdn.example.com/blocked.jpg"],
      priceText: "$109.00",
      priceCents: 10900,
      currency: "USD",
      storeName: "Example",
      partial: false,
    });
    vi.mocked(cacheRemoteImage).mockResolvedValueOnce(
      "https://cdn.example.com/blocked.jpg"
    );

    const refreshRes = await refreshItemRoute(
      new Request(`http://localhost/api/items/${itemId}/refresh`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(refreshRes.headers.get("Vary")).toBe("Cookie");
    const refreshJson = (await refreshRes.json()) as { item: SerializedItem };
    expect(refreshJson.item.imageUrl).toBe(localImg);
    expect(refreshJson.item.claimSummary?.status).toBe("reserved");
    expect(cleanupUnusedImages).not.toHaveBeenCalled();

    // moveDirection PATCH also returns accurate claimSummary + no-store headers
    const moveRes = await patchItemRoute(
      new Request(`http://localhost/api/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moveDirection: "down" }),
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(moveRes.status).toBe(200);
    expect(moveRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(moveRes.headers.get("Vary")).toBe("Cookie");
    const moveJson = (await moveRes.json()) as { item: SerializedItem };
    expect(moveJson.item.claimSummary?.status).toBe("reserved");
  });

  it("rate-limits remote image caching at 60/min on item create/patch without counting local /api/images paths", async () => {
    const listId = createId();
    const ts = "2026-01-01T00:00:00.000Z";
    db.prepare(
      `INSERT INTO lists (id, owner_id, title, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at)
       VALUES (?, ?, 'Rate List', 'general', 'cobalt', 'unlisted', ?, 1, 1, ?, ?)`
    ).run(listId, owner.id, createShareSlug(), ts, ts);

    const localImg = `/api/images/${"b".repeat(32)}.jpg`;
    vi.mocked(cacheRemoteImage).mockResolvedValue(localImg);

    // Local /api/images/ URLs do not trigger cacheRemoteImage or exhaust image-cache bucket
    for (let i = 0; i < 65; i++) {
      const res = await createItemRoute(
        new Request(`http://localhost/api/lists/${listId}/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: `Local ${i}`, imageUrl: localImg }),
        }),
        { params: Promise.resolve({ id: listId }) }
      );
      expect(res.status).toBe(201);
    }
    expect(cacheRemoteImage).not.toHaveBeenCalled();

    // 60 remote image caches succeed, 61st returns 429
    let lastCreatedId = "";
    for (let i = 0; i < 60; i++) {
      const res = await createItemRoute(
        new Request(`http://localhost/api/lists/${listId}/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `Remote ${i}`,
            imageUrl: `https://cdn.example.com/img-${i}.jpg`,
          }),
        }),
        { params: Promise.resolve({ id: listId }) }
      );
      expect(res.status).toBe(201);
      if (i === 0) {
        const json = (await res.json()) as { item: SerializedItem };
        lastCreatedId = json.item.id;
      }
    }

    const throttledCreate = await createItemRoute(
      new Request(`http://localhost/api/lists/${listId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Remote Over Limit",
          imageUrl: "https://cdn.example.com/img-61.jpg",
        }),
      }),
      { params: Promise.resolve({ id: listId }) }
    );
    expect(throttledCreate.status).toBe(429);

    const throttledPatch = await patchItemRoute(
      new Request(`http://localhost/api/items/${lastCreatedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: "https://cdn.example.com/img-patch.jpg",
        }),
      }),
      { params: Promise.resolve({ id: lastCreatedId }) }
    );
    expect(throttledPatch.status).toBe(429);
  });
});
