import { NextResponse } from "next/server";
import {
  getCurrentUser,
  hashPassword,
  mapUserRow,
  revokeOtherSessions,
  verifyPassword,
  type UserRow,
} from "@/lib/auth";
import { getDb, nowIso } from "@/lib/db";
import { checkRateLimit, handleRouteError, jsonError } from "@/lib/http";
import { isValidThemeAccent, isValidThemeMode } from "@/lib/theme";
import type { ThemeAccent, ThemeMode } from "@/lib/types";

export async function PATCH(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const body = (await request.json()) as {
      displayName?: string;
      defaultListId?: string | null;
      quickAddAuto?: boolean;
      themeMode?: ThemeMode;
      themeAccent?: ThemeAccent;
      currentPassword?: string;
      newPassword?: string;
    };

    const db = getDb();
    const row = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(user.id) as UserRow | undefined;
    if (!row) return jsonError("User not found", 404);

    let nextDisplayName = row.display_name;
    if (body.displayName !== undefined) {
      const cleaned = body.displayName.trim().slice(0, 80);
      if (!cleaned) return jsonError("Display name cannot be empty", 400);
      nextDisplayName = cleaned;
    }

    let nextDefaultListId = row.default_list_id;
    if (body.defaultListId !== undefined) {
      if (body.defaultListId === null || body.defaultListId === "") {
        nextDefaultListId = null;
      } else {
        const owned = db
          .prepare("SELECT id FROM lists WHERE id = ? AND owner_id = ?")
          .get(body.defaultListId, user.id) as { id: string } | undefined;
        if (!owned) {
          return jsonError("Selected default list does not belong to you", 400);
        }
        nextDefaultListId = owned.id;
      }
    }

    const nextQuickAddAuto =
      body.quickAddAuto !== undefined
        ? body.quickAddAuto
          ? 1
          : 0
        : (row.quick_add_auto ?? 1);

    let nextThemeMode: ThemeMode = isValidThemeMode(row.theme_mode)
      ? row.theme_mode
      : "system";
    if (body.themeMode !== undefined) {
      if (!isValidThemeMode(body.themeMode)) {
        return jsonError("Invalid theme mode", 400);
      }
      nextThemeMode = body.themeMode;
    }

    let nextThemeAccent: ThemeAccent = isValidThemeAccent(row.theme_accent)
      ? row.theme_accent
      : "cobalt";
    if (body.themeAccent !== undefined) {
      if (!isValidThemeAccent(body.themeAccent)) {
        return jsonError("Invalid theme accent color", 400);
      }
      nextThemeAccent = body.themeAccent;
    }

    let nextPasswordHash = row.password_hash;
    let passwordUpdated = false;
    if (body.newPassword !== undefined && body.newPassword !== "") {
      if (!checkRateLimit(`pwchange:${user.id}`, 10, 15 * 60_000)) {
        return jsonError(
          "Too many password change attempts. Please wait a bit.",
          429
        );
      }
      if (body.newPassword.length < 8 || body.newPassword.length > 128) {
        return jsonError("New password must be between 8 and 128 characters", 400);
      }
      if (row.password_hash) {
        if (!body.currentPassword) {
          return jsonError("Current password is required", 400);
        }
        const ok = await verifyPassword(body.currentPassword, row.password_hash);
        if (!ok) {
          return jsonError("Current password is incorrect", 401);
        }
      }
      nextPasswordHash = await hashPassword(body.newPassword);
      passwordUpdated = true;
    }

    const updatedAt = nowIso();
    db.prepare(
      `UPDATE users
       SET display_name = ?, default_list_id = ?, quick_add_auto = ?, theme_mode = ?, theme_accent = ?, password_hash = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextDisplayName,
      nextDefaultListId,
      nextQuickAddAuto,
      nextThemeMode,
      nextThemeAccent,
      nextPasswordHash,
      updatedAt,
      user.id
    );

    if (passwordUpdated) {
      await revokeOtherSessions(user.id);
    }

    const updated = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(user.id) as UserRow;

    return NextResponse.json({ user: mapUserRow(updated) });
  } catch (err) {
    return handleRouteError(err);
  }
}
