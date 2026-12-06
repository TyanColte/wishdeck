import { NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { createId, getDb, nowIso } from "@/lib/db";
import {
  checkRateLimit,
  parsePositiveInt,
  sanitizeImageUrlInput,
  VALID_PRIORITIES,
} from "@/lib/http";
import { cacheRemoteImage } from "@/lib/images";
import { parsePrice, scrapeUrl } from "@/lib/scraper";
import { SsrfBlockedError } from "@/lib/ssrf";
import type { ItemPriority } from "@/lib/types";
import { extractSharedPayload, inferStoreName } from "@/lib/url-extract";
import {
  DomainError,
  mapItemRow,
  resolveQuickAddList,
} from "@/lib/wishlist-service";

function quickAddError(error: string, status: number): NextResponse {
  return NextResponse.json(
    { ok: false, error, message: `Wishdeck: ${error}` },
    { status }
  );
}

function normalizeSharedField(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    const joined = value
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .join(" ");
    return joined || undefined;
  }
  return undefined;
}

export async function POST(request: Request) {
  try {
    const user = await getRequestUser(request);
    if (!user) return quickAddError("Authentication required", 401);

    if (!checkRateLimit(`quickadd:${user.id}`, 30, 60_000)) {
      return quickAddError("Rate limit exceeded. Please wait a moment.", 429);
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return quickAddError("Invalid JSON request body", 400);
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return quickAddError("Invalid JSON request body", 400);
    }

    const body = rawBody as Record<string, unknown>;
    const rawUrl = normalizeSharedField(body.url);
    const rawText = normalizeSharedField(body.text);
    const rawTitle = normalizeSharedField(body.title);
    const rawImageUrl = normalizeSharedField(body.imageUrl);
    const rawPriceText = normalizeSharedField(body.priceText);
    const rawStoreName = normalizeSharedField(body.storeName);
    const rawListId = normalizeSharedField(body.listId);
    const rawNotes = normalizeSharedField(body.notes);
    const rawPriority = normalizeSharedField(body.priority) as
      | ItemPriority
      | undefined;

    const extracted = extractSharedPayload({
      url: rawUrl,
      text: rawText,
      title: rawTitle,
    });

    if (!extracted.url && !extracted.fallbackTitle) {
      return quickAddError(
        "Provide a product link (url/text) or an item title",
        400
      );
    }

    const quantity = parsePositiveInt(body.quantity, 1, 99);
    if (quantity === null) {
      return quickAddError(
        "Quantity must be a positive integer between 1 and 99",
        400
      );
    }

    const db = getDb();
    const targetList = resolveQuickAddList(user, rawListId);

    const clientImageUrl = sanitizeImageUrlInput(rawImageUrl);
    const clientPriceText = (rawPriceText || "").trim().slice(0, 40);
    const clientStoreName = (rawStoreName || "").trim().slice(0, 80);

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
    const notes = (rawNotes || "").trim().slice(0, 1000);
    const priority: ItemPriority =
      rawPriority && VALID_PRIORITIES.has(rawPriority)
        ? rawPriority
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
    if (err instanceof DomainError) {
      return quickAddError(err.message, err.status);
    }
    if (err instanceof SsrfBlockedError) {
      return quickAddError(err.message, 400);
    }
    console.error("Unhandled quick-add error:", err);
    return quickAddError("Unexpected server error", 500);
  }
}
