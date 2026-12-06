import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  authenticateBearerToken,
  createApiToken,
  mapUserRow,
  sha256Hex,
  type UserRow,
} from "@/lib/auth";
import { createId, createShareSlug, nowIso, setDbForTests } from "@/lib/db";
import type { User } from "@/lib/types";
import {
  createClaimAtomic,
  deleteClaimAtomic,
  DomainError,
  getListForViewer,
  getSharedListMeta,
  getUserListsOverview,
  reorderListItemsAtomic,
  updateClaimAtomic,
} from "@/lib/wishlist-service";

function createTestUser(
  db: Database.Database,
  username: string,
  displayName: string
): User {
  const id = createId();
  const now = nowIso();
  db.prepare(
    `INSERT INTO users (id, email, username, display_name, password_hash, role, auth_provider, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'hash', 'user', 'local', ?, ?)`
  ).run(id, `${username}@example.com`, username, displayName, now, now);

  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow;
  return mapUserRow(row);
}

describe("Surprise Mode, Gift Claims & API Token integration", () => {
  let db: Database.Database;
  let alice: User;
  let bob: User;
  let listId: string;
  let slug: string;
  let singleItemId: string;
  let multiItemId: string;

  beforeEach(() => {
    db = new Database(":memory:");
    setDbForTests(db);

    alice = createTestUser(db, "alice", "Alice");
    bob = createTestUser(db, "bob", "Bob");

    listId = createId();
    slug = createShareSlug();
    const now = nowIso();

    db.prepare(
      `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at)
       VALUES (?, ?, 'Alice Birthday', 'Surprise ideas', 'birthday', 'cobalt', 'unlisted', ?, 1, 1, ?, ?)`
    ).run(listId, alice.id, slug, now, now);

    singleItemId = createId();
    multiItemId = createId();

    db.prepare(
      `INSERT INTO items (id, list_id, title, url, price_text, price_cents, store_name, quantity, priority, sort_order, created_at, updated_at)
       VALUES (?, ?, 'Espresso Grinder', 'https://example.com/grinder', '$150.00', 15000, 'Example', 1, 'must_have', 0, ?, ?)`
    ).run(singleItemId, listId, now, now);

    db.prepare(
      `INSERT INTO items (id, list_id, title, url, price_text, price_cents, store_name, quantity, priority, sort_order, created_at, updated_at)
       VALUES (?, ?, 'Coffee Mug', 'https://example.com/mug', '$20.00', 2000, 'Example', 3, 'normal', 1, ?, ?)`
    ).run(multiItemId, listId, now, now);
  });

  afterEach(() => {
    setDbForTests(null);
    db.close();
  });

  it("hides claims completely from list creator in Surprise Mode while showing them to shoppers", () => {
    // Bob reserves the single item
    createClaimAtomic({
      itemId: singleItemId,
      viewer: bob,
      guestTokenHash: null,
      claimerName: "Bob",
      status: "reserved",
      quantity: 1,
      note: "Picking up Friday",
    });

    // Creator (Alice) views via owner ID AND via shared slug -> ZERO claim info exposed
    const aliceOwnerView = getListForViewer({
      listId,
      viewer: alice,
      guestTokenHash: null,
    });
    expect(aliceOwnerView?.claimsHidden).toBe(true);
    expect(aliceOwnerView?.items[0].claimSummary).toBeNull();

    const aliceSlugView = getListForViewer({
      slug,
      viewer: alice,
      guestTokenHash: null,
    });
    expect(aliceSlugView?.claimsHidden).toBe(true);
    expect(aliceSlugView?.items[0].claimSummary).toBeNull();

    // Another signed-in shopper (Bob) sees his claim
    const bobView = getListForViewer({
      slug,
      viewer: bob,
      guestTokenHash: null,
    });
    expect(bobView?.claimsHidden).toBe(false);
    expect(bobView?.items[0].claimSummary?.status).toBe("reserved");
    expect(bobView?.items[0].claimSummary?.remaining).toBe(0);
    expect(bobView?.items[0].claimSummary?.claims[0].isMine).toBe(true);

    // An anonymous guest shopper sees item is reserved so they don't buy a duplicate
    const guestView = getListForViewer({
      slug,
      viewer: null,
      guestTokenHash: sha256Hex("guest-secret-1"),
    });
    expect(guestView?.claimsHidden).toBe(false);
    expect(guestView?.items[0].claimSummary?.status).toBe("reserved");
    expect(guestView?.items[0].claimSummary?.claims[0].isMine).toBe(false);
  });

  it("prevents creators from claiming their own items and prevents over-claiming", () => {
    expect(() =>
      createClaimAtomic({
        itemId: singleItemId,
        viewer: alice,
        guestTokenHash: null,
        claimerName: "Alice",
        status: "purchased",
        quantity: 1,
        note: "",
      })
    ).toThrowError(DomainError);

    // Bob claims 2 of 3 mugs
    const first = createClaimAtomic({
      itemId: multiItemId,
      viewer: bob,
      guestTokenHash: null,
      claimerName: "Bob",
      status: "purchased",
      quantity: 2,
      note: "",
    });
    expect(first.claimSummary.status).toBe("partial");
    expect(first.claimSummary.remaining).toBe(1);

    // Guest tries to claim 2 -> rejected with 409 conflict
    const guestHash = sha256Hex("guest-secret-2");
    try {
      createClaimAtomic({
        itemId: multiItemId,
        viewer: null,
        guestTokenHash: guestHash,
        claimerName: "Aunt Carol",
        status: "reserved",
        quantity: 2,
        note: "",
      });
      expect.unreachable("Expected over-claim to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(409);
    }

    // Guest claims remaining 1 -> succeeds and exhausts item
    const second = createClaimAtomic({
      itemId: multiItemId,
      viewer: null,
      guestTokenHash: guestHash,
      claimerName: "Aunt Carol",
      status: "reserved",
      quantity: 1,
      note: "",
    });
    expect(second.claimSummary.remaining).toBe(0);
    expect(second.claimSummary.status).toBe("reserved");
  });

  it("allows claimers to upgrade reserved -> purchased or release their claim, and enforces claim ownership", () => {
    const guestHash = sha256Hex("guest-browser-cookie");
    const { claim } = createClaimAtomic({
      itemId: singleItemId,
      viewer: null,
      guestTokenHash: guestHash,
      claimerName: "Guest",
      status: "reserved",
      quantity: 1,
      note: "",
    });

    // Bob cannot modify guest's claim
    expect(() =>
      updateClaimAtomic({
        claimId: claim.id,
        viewer: bob,
        guestTokenHash: null,
        status: "purchased",
      })
    ).toThrowError(DomainError);

    // Guest upgrades to purchased
    const upgraded = updateClaimAtomic({
      claimId: claim.id,
      viewer: null,
      guestTokenHash: guestHash,
      status: "purchased",
      note: "Ordered!",
    });
    expect(upgraded.status).toBe("purchased");
    expect(upgraded.purchasedCount).toBe(1);

    // Guest releases claim
    const released = deleteClaimAtomic({
      claimId: claim.id,
      viewer: null,
      guestTokenHash: guestHash,
    });
    expect(released.status).toBe("available");
    expect(released.remaining).toBe(1);
  });

  it("reveals claims to owner only when surprise_mode is explicitly turned off", () => {
    createClaimAtomic({
      itemId: singleItemId,
      viewer: bob,
      guestTokenHash: null,
      claimerName: "Bob",
      status: "purchased",
      quantity: 1,
      note: "",
    });

    db.prepare("UPDATE lists SET surprise_mode = 0 WHERE id = ?").run(listId);

    const revealed = getListForViewer({
      listId,
      viewer: alice,
      guestTokenHash: null,
    });
    expect(revealed?.claimsHidden).toBe(false);
    expect(revealed?.items[0].claimSummary?.status).toBe("purchased");
  });

  it("authenticates personal Bearer API tokens for quick-add", () => {
    const { rawToken } = createApiToken(alice.id, "iPhone Shortcut");
    expect(rawToken.startsWith("wd_")).toBe(true);
    const req = new Request("http://localhost/api/quick-add", {
      headers: { Authorization: `Bearer ${rawToken}` },
    });
    const resolved = authenticateBearerToken(req);
    expect(resolved?.id).toBe(alice.id);

    const badReq = new Request("http://localhost/api/quick-add", {
      headers: { Authorization: "Bearer wd_invalidtoken123456" },
    });
    expect(authenticateBearerToken(badReq)).toBeNull();
  });

  it("reorders list items atomically, ignores foreign IDs, preserves omitted items, and blocks non-owners", () => {
    const now = nowIso();
    const thirdItemId = createId();
    db.prepare(
      `INSERT INTO items (id, list_id, title, url, price_text, price_cents, store_name, quantity, priority, sort_order, created_at, updated_at)
       VALUES (?, ?, 'Kettle', 'https://example.com/kettle', '$45.00', 4500, 'Example', 1, 'normal', 2, ?, ?)`
    ).run(thirdItemId, listId, now, now);

    // Non-owner blocked with 403
    try {
      reorderListItemsAtomic(listId, bob.id, [thirdItemId, multiItemId, singleItemId]);
      expect.unreachable("Expected 403 for non-owner reorder");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(403);
    }

    // Reorder with partial list + foreign ID + duplicate ID
    const ordered = reorderListItemsAtomic(listId, alice.id, [
      "foreign-id",
      thirdItemId,
      singleItemId,
      thirdItemId,
    ]);
    expect(ordered).toEqual([thirdItemId, singleItemId, multiItemId]);

    const view = getListForViewer({ listId, viewer: alice, guestTokenHash: null });
    expect(view?.items.map((i) => i.id)).toEqual([
      thirdItemId,
      singleItemId,
      multiItemId,
    ]);
  });

  it("rejects NaN, zero, and negative claim quantities with DomainError(400)", () => {
    for (const badQty of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) {
      try {
        createClaimAtomic({
          itemId: multiItemId,
          viewer: bob,
          guestTokenHash: null,
          claimerName: "Bob",
          status: "reserved",
          quantity: badQty,
          note: "",
        });
        expect.unreachable("Expected DomainError(400)");
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).status).toBe(400);
      }
    }

    const { claim } = createClaimAtomic({
      itemId: multiItemId,
      viewer: bob,
      guestTokenHash: null,
      claimerName: "Bob",
      status: "reserved",
      quantity: 1,
      note: "",
    });

    for (const badQty of [Number.NaN, 0, -3]) {
      try {
        updateClaimAtomic({
          claimId: claim.id,
          viewer: bob,
          guestTokenHash: null,
          quantity: badQty,
        });
        expect.unreachable("Expected DomainError(400)");
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).status).toBe(400);
      }
    }
  });

  it("batches item counts and top-4 preview images across multiple lists in getUserListsOverview", () => {
    const now = nowIso();
    const list2Id = createId();
    const list3Id = createId();
    db.prepare(
      `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at, last_active_at)
       VALUES (?, ?, 'List Two', '', 'general', 'teal', 'public', ?, 1, 1, ?, ?, ?)`
    ).run(list2Id, alice.id, createShareSlug(), now, now, "2026-01-01T00:00:00.000Z");
    db.prepare(
      `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at, last_active_at)
       VALUES (?, ?, 'List Three', '', 'general', 'amber', 'private', ?, 1, 1, ?, ?, ?)`
    ).run(list3Id, alice.id, createShareSlug(), now, now, "2026-01-02T00:00:00.000Z");

    for (let i = 0; i < 5; i++) {
      db.prepare(
        `INSERT INTO items (id, list_id, title, image_url, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        createId(),
        list2Id,
        `Photo Item ${i}`,
        `/api/images/${String(i).repeat(32)}.jpg`,
        i,
        now,
        now
      );
    }
    db.prepare(
      `INSERT INTO items (id, list_id, title, image_url, sort_order, created_at, updated_at)
       VALUES (?, ?, 'No Photo', '', 5, ?, ?)`
    ).run(createId(), list2Id, now, now);

    const overview = getUserListsOverview(alice.id);
    const byId = new Map(overview.ownedLists.map((l) => [l.id, l]));

    expect(byId.get(listId)?.itemCount).toBe(2);
    expect(byId.get(listId)?.previewImages).toEqual([]);

    expect(byId.get(list2Id)?.itemCount).toBe(6);
    expect(byId.get(list2Id)?.previewImages).toEqual([
      `/api/images/${"0".repeat(32)}.jpg`,
      `/api/images/${"1".repeat(32)}.jpg`,
      `/api/images/${"2".repeat(32)}.jpg`,
      `/api/images/${"3".repeat(32)}.jpg`,
    ]);

    expect(byId.get(list3Id)?.itemCount).toBe(0);
    expect(byId.get(list3Id)?.previewImages).toEqual([]);
  });

  it("returns lightweight shared metadata and hides private lists in getSharedListMeta", () => {
    const meta = getSharedListMeta(slug);
    expect(meta).toEqual({
      title: "Alice Birthday",
      description: "Surprise ideas",
      ownerDisplayName: "Alice",
      itemCount: 2,
    });

    const privateSlug = createShareSlug();
    const now = nowIso();
    db.prepare(
      `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at)
       VALUES (?, ?, 'Secret List', '', 'general', 'slate', 'private', ?, 1, 1, ?, ?)`
    ).run(createId(), alice.id, privateSlug, now, now);

    expect(getSharedListMeta(privateSlug)).toBeNull();
    expect(getSharedListMeta("does-not-exist")).toBeNull();
  });
});
