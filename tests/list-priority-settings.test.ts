import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let mockCurrentUser: import("@/lib/types").User | null = null;

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    getCurrentUser: async () => mockCurrentUser,
  };
});

import { POST as createListRoute } from "@/app/api/lists/route";
import { PATCH as patchListRoute } from "@/app/api/lists/[id]/route";
import { mapUserRow, type UserRow } from "@/lib/auth";
import {
  createId,
  createShareSlug,
  initSchema,
  SCHEMA_VERSION,
  setDbForTests,
} from "@/lib/db";
import type { User, Wishlist } from "@/lib/types";
import { getListForViewer, mapListRow } from "@/lib/wishlist-service";

function insertTestUser(db: Database.Database, username: string): User {
  const id = createId();
  const ts = "2026-01-01T00:00:00.000Z";
  db.prepare(
    `INSERT INTO users (id, email, username, display_name, password_hash, role, auth_provider, default_list_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'hash', 'user', 'local', NULL, ?, ?)`
  ).run(id, `${username}@example.com`, username, username, ts, ts);

  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow;
  return mapUserRow(row);
}

describe("List Priority Mode & Preferred Shared View Settings", () => {
  let db: Database.Database;
  let owner: User;

  beforeEach(() => {
    db = new Database(":memory:");
    setDbForTests(db);
    owner = insertTestUser(db, "owner");
    mockCurrentUser = owner;
  });

  afterEach(() => {
    mockCurrentUser = null;
    setDbForTests(null);
    db.close();
  });

  it("migrates legacy v4 lists table to v5 defaults idempotently", () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(5);

    const legacyDb = new Database(":memory:");
    legacyDb.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL COLLATE NOCASE,
        username TEXT UNIQUE NOT NULL COLLATE NOCASE,
        display_name TEXT NOT NULL,
        password_hash TEXT,
        role TEXT NOT NULL DEFAULT 'user',
        auth_provider TEXT NOT NULL DEFAULT 'local',
        oidc_sub TEXT UNIQUE,
        default_list_id TEXT,
        quick_add_auto INTEGER NOT NULL DEFAULT 1,
        theme_mode TEXT NOT NULL DEFAULT 'system',
        theme_accent TEXT NOT NULL DEFAULT 'cobalt',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE lists (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        occasion TEXT NOT NULL DEFAULT 'general',
        event_date TEXT,
        accent_color TEXT NOT NULL DEFAULT 'cobalt',
        visibility TEXT NOT NULL DEFAULT 'unlisted',
        share_slug TEXT UNIQUE NOT NULL,
        surprise_mode INTEGER NOT NULL DEFAULT 1,
        allow_guest_claims INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_active_at TEXT
      );
      INSERT INTO users VALUES ('u1', 'u1@example.com', 'u1', 'User One', 'h', 'user', 'local', NULL, NULL, 1, 'system', 'cobalt', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
      INSERT INTO lists VALUES ('l1', 'u1', 'Holiday', '', 'holiday', NULL, 'cobalt', 'unlisted', 'slug-v4', 1, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    `);

    initSchema(legacyDb);
    initSchema(legacyDb);

    const row = legacyDb
      .prepare("SELECT * FROM lists WHERE id = 'l1'")
      .get() as never;
    const mapped = mapListRow(row);
    expect(mapped.priorityMode).toBe("tiers");
    expect(mapped.sharedViewPreference).toBe("none");

    legacyDb.close();
  });

  it("persists priorityMode & sharedViewPreference via POST and PATCH while ignoring invalid values", async () => {
    const createReq = new Request("https://wishdeck.example.com/api/lists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Top Ranked List",
        priorityMode: "numerical",
        sharedViewPreference: "priority",
      }),
    });

    const createRes = await createListRoute(createReq);
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as { list: Wishlist };
    expect(createdJson.list.priorityMode).toBe("numerical");
    expect(createdJson.list.sharedViewPreference).toBe("priority");

    // Invalid enum values safely fall back to existing values on PATCH
    const badPatchRes = await patchListRoute(
      new Request(`https://wishdeck.example.com/api/lists/${createdJson.list.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priorityMode: "bogus",
          sharedViewPreference: "invalid_mode",
        }),
      }),
      { params: Promise.resolve({ id: createdJson.list.id }) }
    );
    expect(badPatchRes.status).toBe(200);
    const badPatchJson = (await badPatchRes.json()) as { list: Wishlist };
    expect(badPatchJson.list.priorityMode).toBe("numerical");
    expect(badPatchJson.list.sharedViewPreference).toBe("priority");

    // Invalid enum values on POST safely default to tiers / none
    const badCreateRes = await createListRoute(
      new Request("https://wishdeck.example.com/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Fallback Defaults",
          priorityMode: "unknown",
          sharedViewPreference: "unknown",
        }),
      })
    );
    expect(badCreateRes.status).toBe(201);
    const badCreateJson = (await badCreateRes.json()) as { list: Wishlist };
    expect(badCreateJson.list.priorityMode).toBe("tiers");
    expect(badCreateJson.list.sharedViewPreference).toBe("none");
  });

  it("preserves existing item priority tiers and sort orders when toggling priorityMode", async () => {
    const listId = createId();
    const ts = "2026-01-01T00:00:00.000Z";
    db.prepare(
      `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, priority_mode, shared_view_preference, created_at, updated_at, last_active_at)
       VALUES (?, ?, 'Mode Toggle List', '', 'general', 'cobalt', 'unlisted', ?, 1, 1, 'tiers', 'none', ?, ?, ?)`
    ).run(listId, owner.id, createShareSlug(), ts, ts, ts);

    const item1 = createId();
    const item2 = createId();
    const item3 = createId();
    const insertItem = db.prepare(
      `INSERT INTO items (id, list_id, title, url, price_text, price_cents, currency, store_name, notes, quantity, priority, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, '', '', NULL, 'USD', 'Store', '', 1, ?, ?, ?, ?)`
    );
    insertItem.run(item1, listId, "First", "low", 0, ts, ts);
    insertItem.run(item2, listId, "Second", "must_have", 1, ts, ts);
    insertItem.run(item3, listId, "Third", "normal", 2, ts, ts);

    // Switch to numerical + shop preference
    const toNumerical = await patchListRoute(
      new Request(`https://wishdeck.example.com/api/lists/${listId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priorityMode: "numerical",
          sharedViewPreference: "shop",
        }),
      }),
      { params: Promise.resolve({ id: listId }) }
    );
    expect(toNumerical.status).toBe(200);

    // Switch back to tiers + priority preference
    const backToTiers = await patchListRoute(
      new Request(`https://wishdeck.example.com/api/lists/${listId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priorityMode: "tiers",
          sharedViewPreference: "priority",
        }),
      }),
      { params: Promise.resolve({ id: listId }) }
    );
    expect(backToTiers.status).toBe(200);

    const payload = getListForViewer({
      listId,
      viewer: owner,
      guestTokenHash: null,
    });
    expect(payload?.list.priorityMode).toBe("tiers");
    expect(payload?.list.sharedViewPreference).toBe("priority");
    expect(payload?.items.map((i) => ({ id: i.id, priority: i.priority, sortOrder: i.sortOrder }))).toEqual([
      { id: item1, priority: "low", sortOrder: 0 },
      { id: item2, priority: "must_have", sortOrder: 1 },
      { id: item3, priority: "normal", sortOrder: 2 },
    ]);
  });
});
