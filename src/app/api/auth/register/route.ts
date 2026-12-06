import { NextResponse } from "next/server";
import {
  createSession,
  hashPassword,
  mapUserRow,
  type UserRow,
} from "@/lib/auth";
import { createId, createShareSlug, getDb, nowIso } from "@/lib/db";
import { checkRateLimit, getClientIp, handleRouteError, jsonError } from "@/lib/http";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_-]{3,24}$/;

export async function POST(request: Request) {
  try {
    if (process.env.ALLOW_REGISTRATION === "false") {
      return jsonError("Registration is currently disabled", 403);
    }

    const ip = getClientIp(request);
    if (!checkRateLimit(`reg:${ip}`, 15, 60_000)) {
      return jsonError("Too many registration attempts. Please try again soon.", 429);
    }

    const body = (await request.json()) as {
      email?: string;
      username?: string;
      displayName?: string;
      password?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    const username = (body.username || "").trim();
    const password = body.password || "";
    const displayName = (body.displayName || username).trim().slice(0, 80);

    if (!EMAIL_RE.test(email)) {
      return jsonError("Please enter a valid email address", 400);
    }
    if (!USERNAME_RE.test(username)) {
      return jsonError(
        "Username must be 3-24 characters using letters, numbers, underscores, or hyphens",
        400
      );
    }
    if (password.length < 8 || password.length > 128) {
      return jsonError("Password must be between 8 and 128 characters", 400);
    }
    if (!displayName) {
      return jsonError("Display name is required", 400);
    }

    const db = getDb();
    const existingEmail = db
      .prepare("SELECT 1 FROM users WHERE email = ?")
      .get(email);
    if (existingEmail) {
      return jsonError("An account with that email already exists", 409);
    }

    const existingUsername = db
      .prepare("SELECT 1 FROM users WHERE username = ?")
      .get(username);
    if (existingUsername) {
      return jsonError("That username is already taken", 409);
    }

    const passwordHash = await hashPassword(password);
    const countRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM users")
      .get() as { cnt: number };
    const role = countRow.cnt === 0 ? "admin" : "user";

    const userId = createId();
    const listId = createId();
    const now = nowIso();

    db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, email, username, display_name, password_hash, role, auth_provider, default_list_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'local', NULL, ?, ?)`
      ).run(userId, email, username, displayName, passwordHash, role, now, now);

      db.prepare(
        `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at, last_active_at)
         VALUES (?, ?, 'My Wishlist', 'Things I would love to receive or save for later.', 'general', 'cobalt', 'unlisted', ?, 1, 1, ?, ?, ?)`
      ).run(listId, userId, createShareSlug(), now, now, now);
    })();

    const userRow = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(userId) as UserRow;

    await createSession(userId, request.headers.get("user-agent"));

    return NextResponse.json({ user: mapUserRow(userRow) }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
