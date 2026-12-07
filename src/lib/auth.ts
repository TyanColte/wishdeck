import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { createId, getDb, nowIso } from "@/lib/db";
import { isValidThemeAccent, isValidThemeMode } from "@/lib/theme";
import type { ApiTokenSummary, User } from "@/lib/types";

export const SESSION_COOKIE_NAME = "wishdeck_session";
export const GUEST_COOKIE_NAME = "wishdeck_guest";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const GUEST_TTL_MS = 365 * 24 * 60 * 60 * 1000;

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 };

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_PARAMS.keylen,
      { N: SCRYPT_PARAMS.N, r: SCRYPT_PARAMS.r, p: SCRYPT_PARAMS.p },
      (err, key) => {
        if (err) reject(err);
        else resolve(key);
      }
    );
  });
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4], "hex");
  const expected = Buffer.from(parts[5], "hex");
  if (!N || !r || !p || salt.length === 0 || expected.length === 0) {
    return false;
  }

  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      expected.length,
      { N, r, p },
      (err, key) => {
        if (err) reject(err);
        else resolve(key);
      }
    );
  });

  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function shouldUseSecureCookie(): Promise<boolean> {
  const mode = (process.env.COOKIE_SECURE || "auto").toLowerCase();
  if (mode === "true" || mode === "1") return true;
  if (mode === "false" || mode === "0") return false;
  try {
    const hdrs = await headers();
    const proto = (hdrs.get("x-forwarded-proto") || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    if (proto === "https") return true;
    if (proto === "http") return false;
    const host = (hdrs.get("host") || "").toLowerCase();
    if (
      /^(?:localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(
        host
      )
    ) {
      return false;
    }
  } catch {
    // Fallback if headers() unavailable outside request context
  }
  return Boolean(process.env.APP_URL?.startsWith("https://"));
}

export interface UserRow {
  id: string;
  email: string;
  username: string;
  display_name: string;
  password_hash: string | null;
  role: "admin" | "user";
  auth_provider: "local" | "oidc";
  oidc_sub: string | null;
  default_list_id: string | null;
  quick_add_auto?: number;
  theme_mode?: string;
  theme_accent?: string;
  created_at: string;
  updated_at: string;
}

export function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    authProvider: row.auth_provider,
    oidcSub: row.oidc_sub,
    defaultListId: row.default_list_id,
    quickAddAuto: row.quick_add_auto !== 0,
    themeMode: isValidThemeMode(row.theme_mode) ? row.theme_mode : "system",
    themeAccent: isValidThemeAccent(row.theme_accent)
      ? row.theme_accent
      : "cobalt",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SESSION_PRUNE_INTERVAL_MS = 10 * 60_000;
let lastPruneMs = 0;

function pruneExpiredSessions(db = getDb()): void {
  const nowMs = Date.now();
  if (nowMs - lastPruneMs < SESSION_PRUNE_INTERVAL_MS) {
    return;
  }
  lastPruneMs = nowMs;
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(
    new Date(nowMs).toISOString()
  );
}

export function createSessionRecord(
  userId: string,
  userAgent: string | null = null
): { rawToken: string; expiresAt: string } {
  const db = getDb();
  pruneExpiredSessions(db);
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = sha256Hex(rawToken);
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, user_agent, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(createId(), userId, tokenHash, userAgent, expiresAt, createdAt);

  return { rawToken, expiresAt };
}

export async function createSession(
  userId: string,
  userAgent: string | null = null
): Promise<void> {
  const { rawToken, expiresAt } = createSessionRecord(userId, userAgent);
  const cookieStore = await cookies();
  const secure = await shouldUseSecureCookie();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    const db = getDb();
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(
      sha256Hex(rawToken)
    );
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function revokeOtherSessions(userId: string): Promise<void> {
  const db = getDb();
  let currentTokenHash: string | null = null;
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      currentTokenHash = sha256Hex(rawToken);
    }
  } catch {
    // Outside request context
  }

  if (currentTokenHash) {
    db.prepare(
      "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?"
    ).run(userId, currentTokenHash);
  } else {
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  }
}

export function getUserBySessionToken(rawToken: string | undefined): User | null {
  if (!rawToken) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(sha256Hex(rawToken), nowIso()) as UserRow | undefined;

  return row ? mapUserRow(row) : null;
}

export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getUserBySessionToken(rawToken);
}

export async function getGuestTokenHash(): Promise<string | null> {
  const cookieStore = await cookies();
  const rawGuest = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  return rawGuest ? sha256Hex(rawGuest) : null;
}

export async function getOrCreateGuestTokenHash(): Promise<string> {
  const cookieStore = await cookies();
  const existing = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  if (existing) {
    return sha256Hex(existing);
  }
  const rawGuest = crypto.randomBytes(24).toString("base64url");
  const secure = await shouldUseSecureCookie();
  cookieStore.set(GUEST_COOKIE_NAME, rawGuest, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: new Date(Date.now() + GUEST_TTL_MS),
  });
  return sha256Hex(rawGuest);
}

export function createApiToken(
  userId: string,
  name: string
): { summary: ApiTokenSummary; rawToken: string } {
  const db = getDb();
  const id = createId();
  const rawToken = `wd_${crypto.randomBytes(20).toString("hex")}`;
  const tokenHash = sha256Hex(rawToken);
  const tokenPrefix = rawToken.slice(0, 11);
  const createdAt = nowIso();

  db.prepare(
    `INSERT INTO api_tokens (id, user_id, name, token_hash, token_prefix, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, userId, name.trim().slice(0, 60) || "Personal Token", tokenHash, tokenPrefix, createdAt);

  return {
    rawToken,
    summary: {
      id,
      name: name.trim().slice(0, 60) || "Personal Token",
      tokenPrefix,
      lastUsedAt: null,
      createdAt,
    },
  };
}

export function listApiTokens(userId: string): ApiTokenSummary[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, name, token_prefix, last_used_at, created_at
       FROM api_tokens
       WHERE user_id = ?
       ORDER BY created_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    name: string;
    token_prefix: string;
    last_used_at: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    tokenPrefix: r.token_prefix,
    lastUsedAt: r.last_used_at,
    createdAt: r.created_at,
  }));
}

export function revokeApiToken(userId: string, tokenId: string): boolean {
  const db = getDb();
  const info = db
    .prepare("DELETE FROM api_tokens WHERE id = ? AND user_id = ?")
    .run(tokenId, userId);
  return info.changes > 0;
}

export function authenticateBearerToken(request: Request): User | null {
  const authHeader = (request.headers.get("authorization") || "").trim();
  const apiKeyHeader = (request.headers.get("x-api-key") || "").trim();
  const match =
    authHeader.match(/^(?:Bearer\s+)?(wd_[a-f0-9]+)$/i) ||
    apiKeyHeader.match(/^(wd_[a-f0-9]+)$/i);
  if (!match) return null;

  const tokenHash = sha256Hex(match[1]);
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.*, t.id AS token_id, t.last_used_at
       FROM api_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ?`
    )
    .get(tokenHash) as (UserRow & { token_id: string; last_used_at: string | null }) | undefined;

  if (!row) return null;
  const nowMs = Date.now();
  const lastUsedMs = row.last_used_at ? Date.parse(row.last_used_at) : Number.NaN;
  if (!row.last_used_at || Number.isNaN(lastUsedMs) || nowMs - lastUsedMs > 60_000) {
    db.prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?").run(
      new Date(nowMs).toISOString(),
      row.token_id
    );
  }
  return mapUserRow(row);
}

export async function getRequestUser(request: Request): Promise<User | null> {
  const bearerUser = authenticateBearerToken(request);
  if (bearerUser) return bearerUser;
  return getCurrentUser();
}

export function sanitizeNextPath(next: string | null | undefined): string {
  if (!next) return "/";
  const trimmed = next.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001F\u007F\\]/.test(trimmed)
  ) {
    return "/";
  }
  return trimmed;
}

const SAFE_HOST_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;
const SAFE_IPV6_HOST_RE = /^\[[0-9a-f:]+\](?::\d{1,5})?$/i;

export function sanitizeOriginFromHeaders(
  protoHeader: string | null,
  hostHeader: string | null,
  fallback: string
): string {
  const rawProto = (protoHeader || "").split(",")[0].trim().toLowerCase();
  const proto = rawProto === "https" ? "https" : "http";
  const host = (hostHeader || "").split(",")[0].trim();

  if (
    host &&
    !host.includes("..") &&
    (SAFE_HOST_RE.test(host) || SAFE_IPV6_HOST_RE.test(host))
  ) {
    return `${proto}://${host}`;
  }

  return fallback.replace(/\/+$/, "");
}

export function getRequestOrigin(request: Request): string {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, "");
  }
  let fallback = "http://localhost:3040";
  try {
    fallback = new URL(request.url).origin;
  } catch {
    // Keep fallback origin
  }
  return sanitizeOriginFromHeaders(
    request.headers.get("x-forwarded-proto"),
    request.headers.get("x-forwarded-host") || request.headers.get("host"),
    fallback
  );
}
