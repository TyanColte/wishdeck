import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createShareSlug, getDb, nowIso } from "@/lib/db";
import {
  handleRouteError,
  jsonError,
  VALID_ACCENTS,
  VALID_OCCASIONS,
  VALID_VISIBILITIES,
} from "@/lib/http";
import { cleanupUnusedImages } from "@/lib/images";
import type { AccentColor, OccasionType, Visibility } from "@/lib/types";
import {
  getListForViewer,
  mapListRow,
  touchListActivity,
} from "@/lib/wishlist-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const { id } = await context.params;
    const payload = getListForViewer({
      listId: id,
      viewer: user,
      guestTokenHash: null,
    });

    if (!payload) return jsonError("Wishlist not found", 404);
    if (!payload.isOwner) return jsonError("Forbidden", 403);

    touchListActivity(id);

    return NextResponse.json(payload);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const { id } = await context.params;
    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM lists WHERE id = ?")
      .get(id) as
      | {
          id: string;
          owner_id: string;
          title: string;
          description: string;
          occasion: OccasionType;
          event_date: string | null;
          accent_color: AccentColor;
          visibility: Visibility;
          share_slug: string;
          surprise_mode: number;
          allow_guest_claims: number;
        }
      | undefined;

    if (!existing) return jsonError("Wishlist not found", 404);
    if (existing.owner_id !== user.id) return jsonError("Forbidden", 403);

    const body = (await request.json()) as {
      title?: string;
      description?: string;
      occasion?: OccasionType;
      eventDate?: string | null;
      accentColor?: AccentColor;
      visibility?: Visibility;
      surpriseMode?: boolean;
      allowGuestClaims?: boolean;
      regenerateSlug?: boolean;
    };

    const nextTitle =
      body.title !== undefined
        ? body.title.trim().slice(0, 120)
        : existing.title;
    if (!nextTitle) return jsonError("List title cannot be empty", 400);

    const nextDescription =
      body.description !== undefined
        ? body.description.trim().slice(0, 600)
        : existing.description;
    const nextOccasion =
      body.occasion && VALID_OCCASIONS.has(body.occasion)
        ? body.occasion
        : existing.occasion;
    const nextAccent =
      body.accentColor && VALID_ACCENTS.has(body.accentColor)
        ? body.accentColor
        : existing.accent_color;
    const nextVisibility =
      body.visibility && VALID_VISIBILITIES.has(body.visibility)
        ? body.visibility
        : existing.visibility;
    const nextEventDate =
      body.eventDate === null || body.eventDate === ""
        ? null
        : body.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(body.eventDate)
          ? body.eventDate
          : existing.event_date;
    const nextSurprise =
      body.surpriseMode !== undefined
        ? body.surpriseMode
          ? 1
          : 0
        : existing.surprise_mode;
    const nextAllowGuest =
      body.allowGuestClaims !== undefined
        ? body.allowGuestClaims
          ? 1
          : 0
        : existing.allow_guest_claims;
    const nextSlug = body.regenerateSlug
      ? createShareSlug()
      : existing.share_slug;

    const now = nowIso();
    db.prepare(
      `UPDATE lists
       SET title = ?, description = ?, occasion = ?, event_date = ?, accent_color = ?, visibility = ?, share_slug = ?, surprise_mode = ?, allow_guest_claims = ?, updated_at = ?, last_active_at = ?
       WHERE id = ?`
    ).run(
      nextTitle,
      nextDescription,
      nextOccasion,
      nextEventDate,
      nextAccent,
      nextVisibility,
      nextSlug,
      nextSurprise,
      nextAllowGuest,
      now,
      now,
      id
    );

    const updated = db.prepare("SELECT * FROM lists WHERE id = ?").get(id) as never;
    return NextResponse.json({ list: mapListRow(updated) });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const { id } = await context.params;
    const db = getDb();
    const existing = db
      .prepare("SELECT owner_id FROM lists WHERE id = ?")
      .get(id) as { owner_id: string } | undefined;

    if (!existing) return jsonError("Wishlist not found", 404);
    if (existing.owner_id !== user.id) return jsonError("Forbidden", 403);

    const images = db
      .prepare("SELECT image_url FROM items WHERE list_id = ? AND image_url != ''")
      .all(id) as Array<{ image_url: string }>;

    db.transaction(() => {
      db.prepare(
        "UPDATE users SET default_list_id = NULL WHERE id = ? AND default_list_id = ?"
      ).run(user.id, id);
      db.prepare("DELETE FROM lists WHERE id = ?").run(id);
    })();

    await cleanupUnusedImages(images.map((img) => img.image_url));

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
