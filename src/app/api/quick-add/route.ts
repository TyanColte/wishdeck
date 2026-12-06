import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { createId, getDb, nowIso } from "@/lib/db";
import {
  checkRateLimit,
  handleRouteError,
  jsonError,
  parsePositiveInt,
  sanitizeImageUrlInput,
  VALID_PRIORITIES,
} from "@/lib/http";
import { cacheRemoteImage } from "@/lib/images";
import { parsePrice, scrapeUrl } from "@/lib/scraper";
import type { ItemPriority } from "@/lib/types";
import { extractSharedPayload, inferStoreName } from "@/lib/url-extract";
import { mapItemRow, resolveQuickAddList } from "@/lib/wishlist-service";

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    if (!user) return jsonError("Authentication required", 401);

    if (!checkRateLimit(`quickadd:${user.id}`, 30, 60_000)) {
      return jsonError("Rate limit exceeded. Please wait a moment.", 429);
    }

    const body = (await request.json()) as {
      url?: string;
      text?: string;
      title?: string;
      imageUrl?: string;
      priceText?: string;
      storeName?: string;
      listId?: string;
      notes?: string;
      priority?: ItemPriority;
      quantity?: number;
    };

    const extracted = extractSharedPayload({
      url: body.url,
      text: body.text,
      title: body.title,
    });

    if (!extracted.url && !extracted.fallbackTitle) {
      return jsonError(
        "Provide a product link (url/text) or an item title",
        400
      );
    }

    const quantity = parsePositiveInt(body.quantity, 1, 99);
    if (quantity === null) {
      return jsonError("Quantity must be a positive integer between 1 and 99", 400);
    }

    const db = getDb();
    const targetList = resolveQuickAddList(user, body.listId);

    const clientImageUrl = sanitizeImageUrlInput(body.imageUrl);
    const clientPriceText = (body.priceText || "").trim().slice(0, 40);
    const clientStoreName = (body.storeName || "").trim().slice(0, 80);

    let title = extracted.fallbackTitle;
    let url = extracted.url || "";
    let imageUrl = "";
    let priceText = "";
    let priceCents: number | null = null;
    let currency = "USD";
    let storeName = clientStoreName;
    let partial = false;

    const applyClientPrice = (fallbackCurrency = "USD") => {
      if (!clientPriceText) return;
      const parsed = parsePrice(clientPriceText, fallbackCurrency);
      priceText = parsed.priceText || clientPriceText;
      priceCents = parsed.priceCents;
      currency = parsed.currency;
    };

    if (extracted.url && extracted.fallbackTitle && clientImageUrl) {
      // Client (e.g., Desktop Bookmarklet) already extracted DOM metadata; skip redundant server scrape.
      imageUrl = await cacheRemoteImage(clientImageUrl);
      applyClientPrice("USD");
      if (!storeName) {
        try {
          storeName = inferStoreName(new URL(extracted.url));
        } catch {
          storeName = "";
        }
      }
    } else if (extracted.url) {
      const scraped = await scrapeUrl(extracted.url, extracted.fallbackTitle);
      title = scraped.title || title;
      url = scraped.url;
      const candidateImage = scraped.imageUrl || clientImageUrl;
      if (candidateImage) {
        imageUrl = await cacheRemoteImage(candidateImage);
      }
      if (scraped.priceText) {
        priceText = scraped.priceText;
        priceCents = scraped.priceCents;
        currency = scraped.currency;
      } else {
        applyClientPrice(scraped.currency || "USD");
      }
      storeName = scraped.storeName || storeName;
      partial = Boolean(scraped.partial && !imageUrl);
    } else {
      if (clientImageUrl) {
        imageUrl = await cacheRemoteImage(clientImageUrl);
      }
      applyClientPrice("USD");
    }

    const finalTitle = (title || "Saved item").trim().slice(0, 240);
    const notes = (body.notes || "").trim().slice(0, 1000);
    const priority: ItemPriority =
      body.priority && VALID_PRIORITIES.has(body.priority)
        ? body.priority
        : "normal";

    const maxSort = db
      .prepare(
        "SELECT COALESCE(MAX(sort_order), -1) AS max_sort FROM items WHERE list_id = ?"
      )
      .get(targetList.id) as { max_sort: number };

    const itemId = createId();
    const now = nowIso();

    db.transaction(() => {
      db.prepare(
        `INSERT INTO items (id, list_id, title, url, image_url, price_text, price_cents, currency, store_name, notes, quantity, priority, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        itemId,
        targetList.id,
        finalTitle,
        url,
        imageUrl,
        priceText,
        priceCents,
        currency,
        storeName,
        notes,
        quantity,
        priority,
        maxSort.max_sort + 1,
        now,
        now
      );
      db.prepare(
        "UPDATE lists SET updated_at = ?, last_active_at = ? WHERE id = ?"
      ).run(now, now, targetList.id);
    })();

    const created = db
      .prepare("SELECT * FROM items WHERE id = ?")
      .get(itemId) as never;

    return NextResponse.json(
      {
        ok: true,
        item: mapItemRow(created),
        list: { id: targetList.id, title: targetList.title },
        targetReason: targetList.reason,
        partial,
        message: `Saved "${finalTitle}" to ${targetList.title}`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
