import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, nowIso } from "@/lib/db";
import { handleRouteError, jsonError } from "@/lib/http";

export async function POST(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const { slug } = await context.params;
    const db = getDb();
    const list = db
      .prepare("SELECT id, owner_id, visibility FROM lists WHERE share_slug = ?")
      .get(slug) as
      | { id: string; owner_id: string; visibility: string }
      | undefined;

    if (!list || list.visibility === "private") {
      return jsonError("Shared wishlist not found", 404);
    }

    if (list.owner_id === user.id) {
      return jsonError("You already own this wishlist", 400);
    }

    db.prepare(
      `INSERT OR IGNORE INTO saved_lists (user_id, list_id, saved_at)
       VALUES (?, ?, ?)`
    ).run(user.id, list.id, nowIso());

    return NextResponse.json({ ok: true, saved: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const { slug } = await context.params;
    const db = getDb();
    const list = db
      .prepare("SELECT id FROM lists WHERE share_slug = ?")
      .get(slug) as { id: string } | undefined;

    if (!list) {
      return jsonError("Shared wishlist not found", 404);
    }

    db.prepare(
      "DELETE FROM saved_lists WHERE user_id = ? AND list_id = ?"
    ).run(user.id, list.id);

    return NextResponse.json({ ok: true, saved: false });
  } catch (err) {
    return handleRouteError(err);
  }
}
