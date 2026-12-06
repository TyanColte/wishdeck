import { NextResponse } from "next/server";
import {
  createSession,
  mapUserRow,
  verifyPassword,
  type UserRow,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { checkRateLimit, getClientIp, handleRouteError, jsonError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    if (!checkRateLimit(`login:${ip}`, 25, 60_000)) {
      return jsonError("Too many sign-in attempts. Please wait a minute.", 429);
    }

    const body = (await request.json()) as {
      identifier?: string;
      email?: string;
      password?: string;
    };

    const identifier = (body.identifier || body.email || "").trim();
    const password = body.password || "";

    if (!identifier || !password) {
      return jsonError("Username/email and password are required", 400);
    }

    const db = getDb();
    const row = db
      .prepare("SELECT * FROM users WHERE email = ? OR username = ?")
      .get(identifier, identifier) as UserRow | undefined;

    if (!row || !row.password_hash) {
      return jsonError("Invalid credentials", 401);
    }

    const valid = await verifyPassword(password, row.password_hash);
    if (!valid) {
      return jsonError("Invalid credentials", 401);
    }

    await createSession(row.id, request.headers.get("user-agent"));
    return NextResponse.json({ user: mapUserRow(row) });
  } catch (err) {
    return handleRouteError(err);
  }
}
