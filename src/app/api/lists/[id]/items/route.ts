import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createId, getDb, nowIso } from "@/lib/db";
import {
  handleRouteError,
  jsonError,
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

    const body = (await request.json()) as {
      title?: string;
      url?: string;
      imageUrl?: string;
      priceText?: string;
      priceCents?: number | null;
      currency?: string;
      storeName?: string;
      notes?: string;
      quantity?: number;
      priority?: ItemPriority;
    };

    const title = (body.title || "").trim().slice(0, 240);
    if (!title) return jsonError("Item title is required", 400);

    const quantity = parsePositiveInt(body.quantity, 1, 99);
    if (quantity === null) {
      return jsonError("Quantity must be a positive integer between 1 and 99", 400);
    }

    const url = sanitizeExternalUrl(body.url);
    const rawImage = sanitizeImageUrlInput(body.imageUrl);
    const cachedImage = rawImage ? await cacheRemoteImage(rawImage) : "";

    let priceText = (body.priceText || "").trim().slice(0, 40);
    let priceCents =
      typeof body.priceCents === "number" && Number.isFinite(body.priceCents)
        ? Math.max(0, Math.round(body.priceCents))
        : null;
    let currency = (body.currency || "USD").trim().toUpperCase().slice(0, 6) || "USD";

    if (priceText && priceCents === null) {
      const parsed = parsePrice(priceText, currency);
      if (parsed.priceCents !== null) {
        priceCents = parsed.priceCents;
        priceText = parsed.priceText;
        currency = parsed.currency;
      }
    }

    let storeName = (body.storeName || "").trim().slice(0, 80);
    if (!storeName && url) {
      try {
        storeName = inferStoreName(new URL(url));
      } catch {
        storeName = "";
      }
    }

    const notes = (body.notes || "").trim().slice(0, 1000);
    const priority: ItemPriority =
      body.priority && VALID_PRIORITIES.has(body.priority)
        ? body.priority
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
