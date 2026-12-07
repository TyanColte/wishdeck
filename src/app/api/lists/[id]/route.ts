import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createShareSlug, getDb, nowIso } from "@/lib/db";
import {
  handleRouteError,
  jsonError,
  noStoreJson,
  optString,
  VALID_ACCENTS,
  VALID_OCCASIONS,
  VALID_PRIORITY_MODES,
  VALID_SHARED_VIEW_PREFERENCES,
  VALID_VISIBILITIES,
} from "@/lib/http";
import { cleanupUnusedImages } from "@/lib/images";
import type {
  AccentColor,
  OccasionType,
  PriorityMode,
  SharedViewPreference,
  Visibility,
} from "@/lib/types";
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

    return noStoreJson(payload);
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
          priority_mode: PriorityMode;
          shared_view_preference: SharedViewPreference;
        }
      | undefined;

    if (!existing) return jsonError("Wishlist not found", 404);
    if (existing.owner_id !== user.id) return jsonError("Forbidden", 403);

    const rawBody: unknown = await request.json();
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return jsonError("Invalid JSON request body", 400);
    }
    const body = rawBody as Record<string, unknown>;

    const titleInput = optString(body.title);
    const nextTitle =
      titleInput !== undefined
        ? titleInput.trim().slice(0, 120)
        : existing.title;
    if (!nextTitle) return jsonError("List title cannot be empty", 400);

    const descriptionInput = optString(body.description);
    const nextDescription =
      descriptionInput !== undefined
        ? descriptionInput.trim().slice(0, 600)
        : existing.description;
    const occasionInput = optString(body.occasion) as OccasionType | undefined;
    const nextOccasion =
      occasionInput && VALID_OCCASIONS.has(occasionInput)
        ? occasionInput
        : existing.occasion;
    const accentInput = optString(body.accentColor) as AccentColor | undefined;
    const nextAccent =
      accentInput && VALID_ACCENTS.has(accentInput)
        ? accentInput
        : existing.accent_color;
    const visibilityInput = optString(body.visibility) as Visibility | undefined;
    const nextVisibility =
      visibilityInput && VALID_VISIBILITIES.has(visibilityInput)
        ? visibilityInput
        : existing.visibility;
    const eventDateInput = optString(body.eventDate);
    const nextEventDate =
      body.eventDate === null || eventDateInput === ""
        ? null
        : eventDateInput && /^\d{4}-\d{2}-\d{2}$/.test(eventDateInput)
          ? eventDateInput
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
    const priorityModeInput = optString(body.priorityMode) as
      | PriorityMode
      | undefined;
    const nextPriorityMode =
      priorityModeInput && VALID_PRIORITY_MODES.has(priorityModeInput)
        ? priorityModeInput
        : existing.priority_mode;
    const sharedViewPrefInput = optString(body.sharedViewPreference) as
      | SharedViewPreference
      | undefined;
    const nextSharedViewPreference =
      sharedViewPrefInput &&
      VALID_SHARED_VIEW_PREFERENCES.has(sharedViewPrefInput)
        ? sharedViewPrefInput
        : existing.shared_view_preference;
    const nextSlug = body.regenerateSlug
      ? createShareSlug()
      : existing.share_slug;

    const now = nowIso();
    db.prepare(
      `UPDATE lists
       SET title = ?, description = ?, occasion = ?, event_date = ?, accent_color = ?, visibility = ?, share_slug = ?, surprise_mode = ?, allow_guest_claims = ?, priority_mode = ?, shared_view_preference = ?, updated_at = ?, last_active_at = ?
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
      nextPriorityMode,
      nextSharedViewPreference,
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
