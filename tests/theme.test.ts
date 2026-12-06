import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { mapUserRow, type UserRow } from "@/lib/auth";
import { initSchema } from "@/lib/db";
import {
  buildFaviconDataUri,
  buildFaviconSvg,
  THEME_ACCENTS,
} from "@/lib/theme";

describe("Theme palette, dynamic SVG favicon & per-account schema migration", () => {
  it("builds valid theme-colored SVG favicons for every supported accent", () => {
    for (const palette of THEME_ACCENTS) {
      const svg = buildFaviconSvg(palette.id);
      expect(svg).toContain("<svg");
      expect(svg).toContain(palette.gradStart);
      expect(svg).toContain(palette.gradEnd);
      expect(svg).toContain(palette.accentHex);

      const uri = buildFaviconDataUri(palette.id);
      expect(uri.startsWith("data:image/svg+xml,")).toBe(true);
      const decoded = decodeURIComponent(uri.slice("data:image/svg+xml,".length));
      expect(decoded).toBe(svg);
    }
  });

  it("migrates legacy users table to include theme_mode and theme_accent defaults", () => {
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
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO users VALUES ('u1', 'a@b.c', 'alice', 'Alice', 'h', 'user', 'local', NULL, NULL, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    `);

    initSchema(legacyDb);
    initSchema(legacyDb);

    const row = legacyDb
      .prepare("SELECT * FROM users WHERE id = 'u1'")
      .get() as UserRow;
    const user = mapUserRow(row);
    expect(user.themeMode).toBe("system");
    expect(user.themeAccent).toBe("cobalt");

    // Invalid DB values fall back cleanly
    const fallbackUser = mapUserRow({
      ...row,
      theme_mode: "sepia",
      theme_accent: "neon",
    });
    expect(fallbackUser.themeMode).toBe("system");
    expect(fallbackUser.themeAccent).toBe("cobalt");

    legacyDb.close();
  });
});
