import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createId, createShareSlug, getDb, nowIso } from "@/lib/db";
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
import type {
  AccentColor,
  OccasionType,
  PriorityMode,
  SharedViewPreference,
  Visibility,
} from "@/lib/types";
import { getUserListsOverview, mapListRow } from "@/lib/wishlist-service";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required", 401);
  return noStoreJson(getUserListsOverview(user.id));
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const rawBody: unknown = await request.json();
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return jsonError("Invalid JSON request body", 400);
    }
    const body = rawBody as Record<string, unknown>;

    const title = (optString(body.title) || "").trim().slice(0, 120);
    if (!title) {
      return jsonError("List title is required", 400);
    }

    const description = (optString(body.description) || "").trim().slice(0, 600);
    const occasionInput = optString(body.occasion) as OccasionType | undefined;
    const occasion: OccasionType =
      occasionInput && VALID_OCCASIONS.has(occasionInput)
        ? occasionInput
        : "general";
    const accentInput = optString(body.accentColor) as AccentColor | undefined;
    const accentColor: AccentColor =
      accentInput && VALID_ACCENTS.has(accentInput)
        ? accentInput
        : "cobalt";
    const visibilityInput = optString(body.visibility) as Visibility | undefined;
    const visibility: Visibility =
      visibilityInput && VALID_VISIBILITIES.has(visibilityInput)
        ? visibilityInput
        : "unlisted";
    const eventDateInput = optString(body.eventDate);
    const eventDate =
      eventDateInput && /^\d{4}-\d{2}-\d{2}$/.test(eventDateInput)
        ? eventDateInput
        : null;
    const surpriseMode = body.surpriseMode === undefined ? true : Boolean(body.surpriseMode);
    const allowGuestClaims =
      body.allowGuestClaims === undefined ? true : Boolean(body.allowGuestClaims);
    const priorityModeInput = optString(body.priorityMode) as
      | PriorityMode
      | undefined;
    const priorityMode: PriorityMode =
      priorityModeInput && VALID_PRIORITY_MODES.has(priorityModeInput)
        ? priorityModeInput
        : "tiers";
    const sharedViewPrefInput = optString(body.sharedViewPreference) as
      | SharedViewPreference
      | undefined;
    const sharedViewPreference: SharedViewPreference =
      sharedViewPrefInput &&
      VALID_SHARED_VIEW_PREFERENCES.has(sharedViewPrefInput)
        ? sharedViewPrefInput
        : "none";

    const id = createId();
    const shareSlug = createShareSlug();
    const now = nowIso();
    const db = getDb();

    db.prepare(
      `INSERT INTO lists (id, owner_id, title, description, occasion, event_date, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, priority_mode, shared_view_preference, created_at, updated_at, last_active_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      user.id,
      title,
      description,
      occasion,
      eventDate,
      accentColor,
      visibility,
      shareSlug,
      surpriseMode ? 1 : 0,
      allowGuestClaims ? 1 : 0,
      priorityMode,
      sharedViewPreference,
      now,
      now,
      now
    );

    const row = db.prepare("SELECT * FROM lists WHERE id = ?").get(id) as never;
    return NextResponse.json({ list: mapListRow(row) }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
