import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  authenticateBearerToken,
  createApiToken,
  mapUserRow,
  type UserRow,
} from "@/lib/auth";
import {
  createId,
  createShareSlug,
  getDb,
  initSchema,
  SCHEMA_VERSION,
  setDbForTests,
} from "@/lib/db";
import type { User } from "@/lib/types";
import {
  DomainError,
  getEffectiveQuickAddTarget,
  getUserListsOverview,
  resolveQuickAddList,
  touchListActivity,
} from "@/lib/wishlist-service";

function insertTestUser(
  db: Database.Database,
  username: string,
  defaultListId: string | null = null
): User {
  const id = createId();
  const ts = "2026-01-01T00:00:00.000Z";
  db.prepare(
    `INSERT INTO users (id, email, username, display_name, password_hash, role, auth_provider, default_list_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'hash', 'user', 'local', ?, ?, ?)`
  ).run(id, `${username}@example.com`, username, username, defaultListId, ts, ts);

  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow;
  return mapUserRow(row);
}

function insertTestList(
  db: Database.Database,
  ownerId: string,
  title: string,
  ts: string
): string {
  const id = createId();
  db.prepare(
    `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at, last_active_at)
     VALUES (?, ?, ?, '', 'general', 'cobalt', 'unlisted', ?, 1, 1, ?, ?, ?)`
  ).run(id, ownerId, title, createShareSlug(), ts, ts, ts);
  return id;
}

describe("Quick-Add Target Resolution & Schema Migration", () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(":memory:");
    setDbForTests(db);
  });

  afterEach(() => {
    setDbForTests(null);
    db.close();
  });

  it("migrates legacy users and lists tables idempotently", () => {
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
        updated_at TEXT NOT NULL
      );
      INSERT INTO users VALUES ('u1', 'a@b.c', 'alice', 'Alice', 'h', 'user', 'local', NULL, NULL, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
      INSERT INTO lists VALUES ('l1', 'u1', 'Birthday', '', 'birthday', NULL, 'cobalt', 'unlisted', 'slug123', 1, 1, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z');
    `);

    initSchema(legacyDb);
    initSchema(legacyDb);

    const userRow = legacyDb
      .prepare("SELECT * FROM users WHERE id = 'u1'")
      .get() as UserRow;
    expect(mapUserRow(userRow).quickAddAuto).toBe(true);

    const listRow = legacyDb
      .prepare("SELECT last_active_at FROM lists WHERE id = 'l1'")
      .get() as { last_active_at: string | null };
    expect(listRow.last_active_at).toBe("2026-01-02T00:00:00Z");

    legacyDb.close();
  });

  it("returns the only wishlist when user has exactly one list", () => {
    const user = insertTestUser(db, "solo");
    const onlyId = insertTestList(db, user.id, "Solo List", "2026-01-01T10:00:00.000Z");

    const target = getEffectiveQuickAddTarget(user);
    expect(target).toEqual({
      id: onlyId,
      title: "Solo List",
      reason: "only",
    });
  });

  it("tracks last_active_at and selects the most recently active wishlist when multiple exist", () => {
    const user = insertTestUser(db, "multi");
    const firstId = insertTestList(db, user.id, "First", "2026-01-01T10:00:00.000Z");
    const secondId = insertTestList(db, user.id, "Second", "2026-01-01T12:00:00.000Z");

    expect(resolveQuickAddList(user)).toEqual({
      id: secondId,
      title: "Second",
      reason: "recent",
    });

    // Opening or touching First makes it the most recently active list
    touchListActivity(firstId, "2026-01-05T09:00:00.000Z");

    expect(resolveQuickAddList(user)).toEqual({
      id: firstId,
      title: "First",
      reason: "recent",
    });
    expect(getUserListsOverview(user.id).ownedLists.map((l) => l.id)).toEqual([
      firstId,
      secondId,
    ]);
  });

  it("honors pinned defaultListId over recency and explicit listId over default", () => {
    const user = insertTestUser(db, "pinned");
    const pinnedId = insertTestList(db, user.id, "Pinned Holiday", "2026-01-01T08:00:00.000Z");
    const newerId = insertTestList(db, user.id, "Newer List", "2026-01-03T12:00:00.000Z");
    const otherUser = insertTestUser(db, "stranger");
    const strangerListId = insertTestList(db, otherUser.id, "Secret", "2026-01-03T12:00:00.000Z");

    user.defaultListId = pinnedId;

    expect(resolveQuickAddList(user)).toEqual({
      id: pinnedId,
      title: "Pinned Holiday",
      reason: "default",
    });

    expect(resolveQuickAddList(user, newerId)).toEqual({
      id: newerId,
      title: "Newer List",
      reason: "explicit",
    });

    expect(() => resolveQuickAddList(user, strangerListId)).toThrowError(
      DomainError
    );
  });

  it("creates a starter wishlist automatically without pinning default_list_id when user has zero lists", () => {
    const user = insertTestUser(db, "empty");
    expect(getEffectiveQuickAddTarget(user)).toBeNull();

    const created = resolveQuickAddList(user);
    expect(created.title).toBe("My Wishlist");
    expect(created.reason).toBe("created");

    const dbUser = db
      .prepare("SELECT default_list_id FROM users WHERE id = ?")
      .get(user.id) as { default_list_id: string | null };
    expect(dbUser.default_list_id).toBeNull();
  });

  it("migrates an already-cached globalThis.__wishdeckDb when schema version bumps across HMR", () => {
    const hmrDb = new Database(":memory:");
    hmrDb.exec(`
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
        updated_at TEXT NOT NULL
      );
    `);

    const prevOverride = globalThis.__wishdeckDbOverride;
    const prevCached = globalThis.__wishdeckDb;
    const prevVersion = globalThis.__wishdeckDbSchemaVersion;

    try {
      globalThis.__wishdeckDbOverride = undefined;
      globalThis.__wishdeckDb = hmrDb;
      globalThis.__wishdeckDbSchemaVersion = undefined;

      const resolvedDb = getDb();
      expect(resolvedDb).toBe(hmrDb);
      expect(globalThis.__wishdeckDbSchemaVersion).toBe(SCHEMA_VERSION);

      const listCols = resolvedDb
        .prepare("PRAGMA table_info(lists)")
        .all() as Array<{ name: string }>;
      expect(listCols.some((c) => c.name === "last_active_at")).toBe(true);

      const userCols = resolvedDb
        .prepare("PRAGMA table_info(users)")
        .all() as Array<{ name: string }>;
      expect(userCols.some((c) => c.name === "quick_add_auto")).toBe(true);
    } finally {
      globalThis.__wishdeckDbOverride = prevOverride;
      globalThis.__wishdeckDb = prevCached;
      globalThis.__wishdeckDbSchemaVersion = prevVersion;
      hmrDb.close();
    }
  });

  it("accepts Bearer, bare Authorization, and X-Api-Key headers for wd_ tokens", () => {
    const user = insertTestUser(db, "shortcutuser");
    const { rawToken } = createApiToken(user.id, "iOS Shortcut");

    expect(
      authenticateBearerToken(
        new Request("https://wishdeck.example.com/api/quick-add", {
          headers: { Authorization: `Bearer ${rawToken}` },
        })
      )?.id
    ).toBe(user.id);

    expect(
      authenticateBearerToken(
        new Request("https://wishdeck.example.com/api/quick-add", {
          headers: { Authorization: `bearer ${rawToken}` },
        })
      )?.id
    ).toBe(user.id);

    expect(
      authenticateBearerToken(
        new Request("https://wishdeck.example.com/api/quick-add", {
          headers: { Authorization: rawToken },
        })
      )?.id
    ).toBe(user.id);

    expect(
      authenticateBearerToken(
        new Request("https://wishdeck.example.com/api/quick-add", {
          headers: { "X-Api-Key": rawToken },
        })
      )?.id
    ).toBe(user.id);

    for (const headers of [
      {},
      { Authorization: "Bearer not_a_valid_token" },
      { Authorization: "wd_0000deadbeef" },
      { "X-Api-Key": "wd_0000deadbeef" },
    ] as Array<Record<string, string>>) {
      expect(
        authenticateBearerToken(
          new Request("https://wishdeck.example.com/api/quick-add", { headers })
        )
      ).toBeNull();
    }
  });

  it("computes single-currency wishlist totals weighted by quantity in getUserListsOverview", () => {
    const user = insertTestUser(db, "totals");
    const ts = "2026-01-01T10:00:00.000Z";
    const singleCurrencyList = insertTestList(db, user.id, "USD List", "2026-01-03T10:00:00.000Z");
    const mixedCurrencyList = insertTestList(db, user.id, "Mixed List", "2026-01-02T10:00:00.000Z");
    const unpricedList = insertTestList(db, user.id, "Unpriced List", "2026-01-01T10:00:00.000Z");

    const insertItem = db.prepare(
      `INSERT INTO items (id, list_id, title, url, image_url, price_text, price_cents, currency, store_name, notes, quantity, priority, sort_order, created_at, updated_at)
       VALUES (?, ?, 'Item', '', '', '', ?, ?, 'Amazon', '', ?, 'normal', 0, ?, ?)`
    );

    insertItem.run(createId(), singleCurrencyList, 1500, "USD", 2, ts, ts);
    insertItem.run(createId(), singleCurrencyList, 999, "usd", 1, ts, ts);
    insertItem.run(createId(), singleCurrencyList, null, "USD", 1, ts, ts);

    insertItem.run(createId(), mixedCurrencyList, 1000, "USD", 1, ts, ts);
    insertItem.run(createId(), mixedCurrencyList, 1000, "EUR", 1, ts, ts);

    insertItem.run(createId(), unpricedList, null, "USD", 1, ts, ts);

    const overview = getUserListsOverview(user.id).ownedLists;
    const byId = new Map(overview.map((l) => [l.id, l]));

    expect(byId.get(singleCurrencyList)?.itemCount).toBe(3);
    expect(byId.get(singleCurrencyList)?.totalCents).toBe(3999);
    expect(byId.get(singleCurrencyList)?.totalCurrency).toBe("USD");

    expect(byId.get(mixedCurrencyList)?.itemCount).toBe(2);
    expect(byId.get(mixedCurrencyList)?.totalCents).toBeNull();
    expect(byId.get(mixedCurrencyList)?.totalCurrency).toBeNull();

    expect(byId.get(unpricedList)?.itemCount).toBe(1);
    expect(byId.get(unpricedList)?.totalCents).toBeNull();
    expect(byId.get(unpricedList)?.totalCurrency).toBeNull();
  });
});
