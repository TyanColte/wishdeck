import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createId, createShareSlug, getDb, nowIso } from "@/lib/db";
import {
  handleRouteError,
  jsonError,
  VALID_ACCENTS,
  VALID_OCCASIONS,
  VALID_VISIBILITIES,
} from "@/lib/http";
import type { AccentColor, OccasionType, Visibility } from "@/lib/types";
import { getUserListsOverview, mapListRow } from "@/lib/wishlist-service";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required", 401);
  return NextResponse.json(getUserListsOverview(user.id));
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const body = (await request.json()) as {
      title?: string;
      description?: string;
      occasion?: OccasionType;
      eventDate?: string | null;
      accentColor?: AccentColor;
      visibility?: Visibility;
      surpriseMode?: boolean;
      allowGuestClaims?: boolean;
    };

    const title = (body.title || "").trim().slice(0, 120);
    if (!title) {
      return jsonError("List title is required", 400);
    }

    const description = (body.description || "").trim().slice(0, 600);
    const occasion: OccasionType =
      body.occasion && VALID_OCCASIONS.has(body.occasion)
        ? body.occasion
        : "general";
    const accentColor: AccentColor =
      body.accentColor && VALID_ACCENTS.has(body.accentColor)
        ? body.accentColor
        : "cobalt";
    const visibility: Visibility =
      body.visibility && VALID_VISIBILITIES.has(body.visibility)
        ? body.visibility
        : "unlisted";
    const eventDate =
      body.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(body.eventDate)
        ? body.eventDate
        : null;
    const surpriseMode = body.surpriseMode === undefined ? true : Boolean(body.surpriseMode);
    const allowGuestClaims =
      body.allowGuestClaims === undefined ? true : Boolean(body.allowGuestClaims);

    const id = createId();
    const shareSlug = createShareSlug();
    const now = nowIso();
    const db = getDb();

    db.prepare(
      `INSERT INTO lists (id, owner_id, title, description, occasion, event_date, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at, last_active_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
