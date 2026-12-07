import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

export const SCHEMA_VERSION = 5;

declare global {
  var __wishdeckDb: Database.Database | undefined;
  var __wishdeckDbOverride: Database.Database | null | undefined;
  var __wishdeckDbSchemaVersion: number | undefined;
}

export function getDataDir(): string {
  return path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
}

export function getImagesDir(): string {
  return path.join(getDataDir(), "images");
}

const ensuredDirs = new Set<string>();

export function ensureDataDirs(): void {
  const dataDir = getDataDir();
  const imagesDir = getImagesDir();
  if (!ensuredDirs.has(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
    ensuredDirs.add(dataDir);
  }
  if (!ensuredDirs.has(imagesDir)) {
    fs.mkdirSync(imagesDir, { recursive: true });
    ensuredDirs.add(imagesDir);
  }
}

export function initSchema(db: Database.Database): void {
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  if ((db.pragma("user_version", { simple: true }) as number) === SCHEMA_VERSION) {
    return;
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL COLLATE NOCASE,
      username TEXT UNIQUE NOT NULL COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
      auth_provider TEXT NOT NULL DEFAULT 'local' CHECK (auth_provider IN ('local', 'oidc')),
      oidc_sub TEXT UNIQUE,
      default_list_id TEXT,
      quick_add_auto INTEGER NOT NULL DEFAULT 1,
      theme_mode TEXT NOT NULL DEFAULT 'system' CHECK (theme_mode IN ('system', 'light', 'dark')),
      theme_accent TEXT NOT NULL DEFAULT 'cobalt' CHECK (theme_accent IN ('cobalt', 'teal', 'emerald', 'indigo', 'amber', 'violet', 'graphite')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      token_prefix TEXT NOT NULL,
      last_used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lists (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      occasion TEXT NOT NULL DEFAULT 'general',
      event_date TEXT,
      accent_color TEXT NOT NULL DEFAULT 'cobalt',
      visibility TEXT NOT NULL DEFAULT 'unlisted' CHECK (visibility IN ('unlisted', 'public', 'private')),
      share_slug TEXT UNIQUE NOT NULL,
      surprise_mode INTEGER NOT NULL DEFAULT 1,
      allow_guest_claims INTEGER NOT NULL DEFAULT 1,
      priority_mode TEXT NOT NULL DEFAULT 'tiers' CHECK (priority_mode IN ('tiers', 'numerical')),
      shared_view_preference TEXT NOT NULL DEFAULT 'none' CHECK (shared_view_preference IN ('none', 'priority', 'shop')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_active_at TEXT
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      price_text TEXT NOT NULL DEFAULT '',
      price_cents INTEGER,
      currency TEXT NOT NULL DEFAULT 'USD',
      store_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
      priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'must_have', 'low')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS claims (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      guest_token_hash TEXT,
      claimer_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('reserved', 'purchased')),
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_lists (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
      saved_at TEXT NOT NULL,
      PRIMARY KEY (user_id, list_id)
    );

    CREATE INDEX IF NOT EXISTS idx_lists_owner ON lists(owner_id);
    DROP INDEX IF EXISTS idx_lists_slug;
    DROP INDEX IF EXISTS idx_items_list;
    CREATE INDEX IF NOT EXISTS idx_items_list_order ON items(list_id, sort_order ASC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_items_image_url ON items(image_url);
    CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_saved_lists_user ON saved_lists(user_id);
    CREATE INDEX IF NOT EXISTS idx_saved_lists_list ON saved_lists(list_id);
  `);

  const userCols = db
    .prepare("PRAGMA table_info(users)")
    .all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === "quick_add_auto")) {
    db.exec(
      "ALTER TABLE users ADD COLUMN quick_add_auto INTEGER NOT NULL DEFAULT 1;"
    );
  }
  if (!userCols.some((c) => c.name === "theme_mode")) {
    db.exec(
      "ALTER TABLE users ADD COLUMN theme_mode TEXT NOT NULL DEFAULT 'system';"
    );
  }
  if (!userCols.some((c) => c.name === "theme_accent")) {
    db.exec(
      "ALTER TABLE users ADD COLUMN theme_accent TEXT NOT NULL DEFAULT 'cobalt';"
    );
  }

  const listCols = db
    .prepare("PRAGMA table_info(lists)")
    .all() as Array<{ name: string }>;
  if (!listCols.some((c) => c.name === "last_active_at")) {
    db.exec("ALTER TABLE lists ADD COLUMN last_active_at TEXT;");
    db.exec(
      "UPDATE lists SET last_active_at = updated_at WHERE last_active_at IS NULL;"
    );
  }
  if (!listCols.some((c) => c.name === "priority_mode")) {
    db.exec(
      "ALTER TABLE lists ADD COLUMN priority_mode TEXT NOT NULL DEFAULT 'tiers';"
    );
  }
  if (!listCols.some((c) => c.name === "shared_view_preference")) {
    db.exec(
      "ALTER TABLE lists ADD COLUMN shared_view_preference TEXT NOT NULL DEFAULT 'none';"
    );
  }

  db.pragma(`user_version = ${SCHEMA_VERSION}`);
}

export function setDbForTests(db: Database.Database | null): void {
  globalThis.__wishdeckDbOverride = db ?? undefined;
  if (db) {
    initSchema(db);
  }
}

export function getDb(): Database.Database {
  if (globalThis.__wishdeckDbOverride) {
    return globalThis.__wishdeckDbOverride;
  }
  if (!globalThis.__wishdeckDb) {
    ensureDataDirs();
    const dbPath = path.join(getDataDir(), "wishdeck.db");
    const db = new Database(dbPath);
    initSchema(db);
    globalThis.__wishdeckDb = db;
    globalThis.__wishdeckDbSchemaVersion = SCHEMA_VERSION;
  } else if (globalThis.__wishdeckDbSchemaVersion !== SCHEMA_VERSION) {
    initSchema(globalThis.__wishdeckDb);
    globalThis.__wishdeckDbSchemaVersion = SCHEMA_VERSION;
  }
  return globalThis.__wishdeckDb;
}

export function createId(): string {
  return crypto.randomUUID();
}

export function createShareSlug(): string {
  return crypto.randomBytes(8).toString("base64url").slice(0, 10);
}

export function nowIso(): string {
  return new Date().toISOString();
}
