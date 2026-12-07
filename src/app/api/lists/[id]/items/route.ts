import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createId, getDb, nowIso } from "@/lib/db";
import {
  checkRateLimit,
  handleRouteError,
  jsonError,
  optString,
  parseBoundedCents,
  parsePositiveInt,
  sanitizeExternalUrl,
  sanitizeImageUrlInput,
  VALID_PRIORITIES,
} from "@/lib/http";
import { cacheRemoteImage } from "@/lib/images";
import { parsePrice } from "@/lib/scraper";
import type { ItemPriority } from "@/lib/types";
import { inferStoreName } from "@/lib/url-extract";
import { mapItemRow } from "@/lib/wishlist-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const { id: listId } = await context.params;
    const db = getDb();
    const list = db
      .prepare("SELECT id, owner_id FROM lists WHERE id = ?")
      .get(listId) as { id: string; owner_id: string } | undefined;

    if (!list) return jsonError("Wishlist not found", 404);
    if (list.owner_id !== user.id) return jsonError("Forbidden", 403);

    const rawBody: unknown = await request.json();
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return jsonError("Invalid JSON request body", 400);
    }
    const body = rawBody as Record<string, unknown>;

    const title = (optString(body.title) || "").trim().slice(0, 240);
    if (!title) return jsonError("Item title is required", 400);

    const quantity = parsePositiveInt(body.quantity, 1, 99);
    if (quantity === null) {
      return jsonError("Quantity must be a positive integer between 1 and 99", 400);
    }

    const url = sanitizeExternalUrl(optString(body.url));
    const rawImage = sanitizeImageUrlInput(optString(body.imageUrl));
    let cachedImage = rawImage;
    if (rawImage && /^https?:\/\//i.test(rawImage)) {
      if (!checkRateLimit(`image-cache:${user.id}`, 60, 60_000)) {
        return jsonError("Rate limit exceeded. Please wait a moment.", 429);
      }
      cachedImage = await cacheRemoteImage(rawImage);
    }

    let priceText = (optString(body.priceText) || "").trim().slice(0, 40);
    let priceCents = parseBoundedCents(body.priceCents);
    let currency =
      (optString(body.currency) || "USD").trim().toUpperCase().slice(0, 6) ||
      "USD";

    if (priceText && priceCents === null) {
      const parsed = parsePrice(priceText, currency);
      if (parsed.priceCents !== null) {
        priceCents = parsed.priceCents;
        priceText = parsed.priceText;
        currency = parsed.currency;
      }
    }

    let storeName = (optString(body.storeName) || "").trim().slice(0, 80);
    if (!storeName && url) {
      try {
        storeName = inferStoreName(new URL(url));
      } catch {
        storeName = "";
      }
    }

    const notes = (optString(body.notes) || "").trim().slice(0, 1000);
    const priorityInput = optString(body.priority) as ItemPriority | undefined;
    const priority: ItemPriority =
      priorityInput && VALID_PRIORITIES.has(priorityInput)
        ? priorityInput
        : "normal";

    const maxSortRow = db
      .prepare(
        "SELECT COALESCE(MAX(sort_order), -1) AS max_sort FROM items WHERE list_id = ?"
      )
      .get(listId) as { max_sort: number };

    const itemId = createId();
    const now = nowIso();

    db.transaction(() => {
      db.prepare(
        `INSERT INTO items (id, list_id, title, url, image_url, price_text, price_cents, currency, store_name, notes, quantity, priority, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        itemId,
        listId,
        title,
        url,
        cachedImage,
        priceText,
        priceCents,
        currency,
        storeName,
        notes,
        quantity,
        priority,
        maxSortRow.max_sort + 1,
        now,
        now
      );

      db.prepare(
        "UPDATE lists SET updated_at = ?, last_active_at = ? WHERE id = ?"
      ).run(now, now, listId);
    })();

    const created = db
      .prepare("SELECT * FROM items WHERE id = ?")
      .get(itemId) as never;

    return NextResponse.json(
      { item: { ...mapItemRow(created), claimSummary: null } },
      { status: 201 }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
