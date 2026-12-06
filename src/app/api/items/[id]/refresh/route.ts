import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, nowIso } from "@/lib/db";
import { checkRateLimit, handleRouteError, jsonError } from "@/lib/http";
import { cacheRemoteImage, cleanupUnusedImages } from "@/lib/images";
import { scrapeUrl } from "@/lib/scraper";
import type { ItemPriority } from "@/lib/types";
import { mapItemRow } from "@/lib/wishlist-service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    if (!checkRateLimit(`refresh:${user.id}`, 20, 60_000)) {
      return jsonError("Rate limit exceeded. Please wait a moment.", 429);
    }

    const { id } = await context.params;
    const db = getDb();
    const existing = db
      .prepare(
        `SELECT i.*, l.owner_id
         FROM items i
         JOIN lists l ON l.id = i.list_id
         WHERE i.id = ?`
      )
      .get(id) as
      | {
          id: string;
          list_id: string;
          owner_id: string;
          title: string;
          url: string;
          image_url: string;
          price_text: string;
          price_cents: number | null;
          currency: string;
          store_name: string;
          notes: string;
          quantity: number;
          priority: ItemPriority;
          sort_order: number;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!existing) return jsonError("Item not found", 404);
    if (existing.owner_id !== user.id) return jsonError("Forbidden", 403);
    if (!existing.url) {
      return jsonError("This item has no store URL to refresh", 400);
    }

    const scraped = await scrapeUrl(existing.url);
    if (scraped.partial && !scraped.imageUrl && scraped.priceCents === null) {
      return NextResponse.json({
        item: mapItemRow(existing),
        refreshed: false,
        partial: true,
        message:
          "Store blocked automatic lookup — use Edit to update details manually.",
      });
    }

    const nextTitle = (scraped.title || existing.title).trim().slice(0, 240);
    const nextUrl = scraped.url || existing.url;
    const nextStoreName = (scraped.storeName || existing.store_name)
      .trim()
      .slice(0, 80);

    let nextImage = existing.image_url;
    let oldImageToCleanup = "";
    if (scraped.imageUrl) {
      const cached = await cacheRemoteImage(scraped.imageUrl);
      if (cached && cached !== existing.image_url) {
        oldImageToCleanup = existing.image_url;
        nextImage = cached;
      }
    }

    let nextPriceText = existing.price_text;
    let nextPriceCents = existing.price_cents;
    let nextCurrency = existing.currency;
    if (scraped.priceText) {
      nextPriceText = scraped.priceText;
      nextPriceCents = scraped.priceCents;
      nextCurrency = scraped.currency;
    }

    const now = nowIso();
    db.transaction(() => {
      db.prepare(
        `UPDATE items
         SET title = ?, url = ?, image_url = ?, price_text = ?, price_cents = ?, currency = ?, store_name = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextTitle,
        nextUrl,
        nextImage,
        nextPriceText,
        nextPriceCents,
        nextCurrency,
        nextStoreName,
        now,
        id
      );

      db.prepare(
        "UPDATE lists SET updated_at = ?, last_active_at = ? WHERE id = ?"
      ).run(now, now, existing.list_id);
    })();

    if (oldImageToCleanup) {
      await cleanupUnusedImages([oldImageToCleanup]);
    }

    const updated = db
      .prepare("SELECT * FROM items WHERE id = ?")
      .get(id) as never;
    return NextResponse.json({
      item: mapItemRow(updated),
      refreshed: true,
      partial: scraped.partial,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
