import { getCurrentUser } from "@/lib/auth";
import { getDb, nowIso } from "@/lib/db";
import {
  checkRateLimit,
  handleRouteError,
  jsonError,
  noStoreJson,
  optString,
  parseBoundedCents,
  parsePositiveInt,
  sanitizeExternalUrl,
  sanitizeImageUrlInput,
  VALID_PRIORITIES,
} from "@/lib/http";
import { cacheRemoteImage, cleanupUnusedImages } from "@/lib/images";
import { parsePrice } from "@/lib/scraper";
import type { ItemPriority } from "@/lib/types";
import { type ItemRow, serializeItemForOwner } from "@/lib/wishlist-service";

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
      .prepare(
        `SELECT i.*, l.owner_id
         FROM items i
         JOIN lists l ON l.id = i.list_id
         WHERE i.id = ?`
      )
      .get(id) as (ItemRow & { owner_id: string }) | undefined;

    if (!existing) return jsonError("Item not found", 404);
    if (existing.owner_id !== user.id) return jsonError("Forbidden", 403);

    const rawBody: unknown = await request.json();
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return jsonError("Invalid JSON request body", 400);
    }
    const body = rawBody as Record<string, unknown>;

    const moveDirection = optString(body.moveDirection);
    if (moveDirection === "up" || moveDirection === "down") {
      db.transaction(() => {
        const siblings = db
          .prepare(
            `SELECT id FROM items
             WHERE list_id = ?
             ORDER BY sort_order ASC, created_at DESC`
          )
          .all(existing.list_id) as Array<{ id: string }>;

        const idx = siblings.findIndex((s) => s.id === id);
        if (idx !== -1) {
          const targetIdx = moveDirection === "up" ? idx - 1 : idx + 1;
          if (targetIdx >= 0 && targetIdx < siblings.length) {
            const temp = siblings[idx];
            siblings[idx] = siblings[targetIdx];
            siblings[targetIdx] = temp;
          }
        }

        const updateSort = db.prepare(
          "UPDATE items SET sort_order = ? WHERE id = ?"
        );
        siblings.forEach((sib, order) => {
          updateSort.run(order, sib.id);
        });
        const now = nowIso();
        db.prepare(
          "UPDATE lists SET updated_at = ?, last_active_at = ? WHERE id = ?"
        ).run(now, now, existing.list_id);
      })();

      const updated = db
        .prepare("SELECT * FROM items WHERE id = ?")
        .get(id) as ItemRow;
      return noStoreJson({ item: serializeItemForOwner(updated, user) });
    }

    const titleInput = optString(body.title);
    const nextTitle =
      titleInput !== undefined ? titleInput.trim().slice(0, 240) : existing.title;
    if (!nextTitle) return jsonError("Item title cannot be empty", 400);

    const nextQuantity =
      body.quantity !== undefined
        ? parsePositiveInt(body.quantity, existing.quantity, 99)
        : existing.quantity;
    if (nextQuantity === null) {
      return jsonError("Quantity must be a positive integer between 1 and 99", 400);
    }

    const urlInput = optString(body.url);
    const nextUrl =
      urlInput !== undefined ? sanitizeExternalUrl(urlInput) : existing.url;

    let nextImage = existing.image_url;
    let oldImageToCleanup = "";
    const imageUrlInput = optString(body.imageUrl);
    if (imageUrlInput !== undefined) {
      const cleaned = sanitizeImageUrlInput(imageUrlInput);
      if (cleaned !== existing.image_url) {
        if (cleaned && /^https?:\/\//i.test(cleaned)) {
          if (!checkRateLimit(`image-cache:${user.id}`, 60, 60_000)) {
            return jsonError("Rate limit exceeded. Please wait a moment.", 429);
          }
          nextImage = await cacheRemoteImage(cleaned);
        } else {
          nextImage = cleaned;
        }
        oldImageToCleanup = existing.image_url;
      }
    }

    const priceTextInput = optString(body.priceText);
    const currencyInput = optString(body.currency);
    let nextPriceText =
      priceTextInput !== undefined
        ? priceTextInput.trim().slice(0, 40)
        : existing.price_text;
    let nextCurrency =
      currencyInput !== undefined
        ? currencyInput.trim().toUpperCase().slice(0, 6) || "USD"
        : existing.currency;
    let nextPriceCents =
      body.priceCents !== undefined
        ? parseBoundedCents(body.priceCents)
        : existing.price_cents;

    if (priceTextInput !== undefined && body.priceCents === undefined) {
      if (nextPriceText === "") {
        nextPriceCents = null;
      } else {
        const parsed = parsePrice(nextPriceText, nextCurrency);
        if (parsed.priceCents !== null) {
          nextPriceCents = parsed.priceCents;
          nextPriceText = parsed.priceText;
          nextCurrency = parsed.currency;
        } else {
          nextPriceCents = null;
        }
      }
    }

    const storeNameInput = optString(body.storeName);
    const nextStoreName =
      storeNameInput !== undefined
        ? storeNameInput.trim().slice(0, 80)
        : existing.store_name;
    const notesInput = optString(body.notes);
    const nextNotes =
      notesInput !== undefined ? notesInput.trim().slice(0, 1000) : existing.notes;
    let nextListId = existing.list_id;
    let movedToNewList = false;
    const listIdInput = optString(body.listId);
    if (listIdInput !== undefined && listIdInput !== existing.list_id) {
      const targetList = db
        .prepare("SELECT id, owner_id FROM lists WHERE id = ?")
        .get(listIdInput) as { id: string; owner_id: string } | undefined;
      if (!targetList) {
        return jsonError("Target wishlist not found", 404);
      }
      if (targetList.owner_id !== user.id) {
        return jsonError("Forbidden", 403);
      }
      nextListId = targetList.id;
      movedToNewList = true;
    }

    const priorityInput = optString(body.priority) as ItemPriority | undefined;
    const nextPriority =
      priorityInput && VALID_PRIORITIES.has(priorityInput)
        ? priorityInput
        : existing.priority;
    let nextSortOrder =
      typeof body.sortOrder === "number" && Number.isFinite(body.sortOrder)
        ? Math.floor(body.sortOrder)
        : existing.sort_order;
    if (movedToNewList && body.sortOrder === undefined) {
      const maxRow = db
        .prepare(
          "SELECT COALESCE(MAX(sort_order), -1) AS max_sort FROM items WHERE list_id = ?"
        )
        .get(nextListId) as { max_sort: number };
      nextSortOrder = maxRow.max_sort + 1;
    }

    const now = nowIso();
    db.transaction(() => {
      db.prepare(
        `UPDATE items
         SET list_id = ?, title = ?, url = ?, image_url = ?, price_text = ?, price_cents = ?, currency = ?, store_name = ?, notes = ?, quantity = ?, priority = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextListId,
        nextTitle,
        nextUrl,
        nextImage,
        nextPriceText,
        nextPriceCents,
        nextCurrency,
        nextStoreName,
        nextNotes,
        nextQuantity,
        nextPriority,
        nextSortOrder,
        now,
        id
      );

      if (movedToNewList) {
        db.prepare("UPDATE lists SET updated_at = ? WHERE id = ?").run(
          now,
          existing.list_id
        );
      }
      db.prepare(
        "UPDATE lists SET updated_at = ?, last_active_at = ? WHERE id = ?"
      ).run(now, now, nextListId);
    })();

    if (oldImageToCleanup) {
      await cleanupUnusedImages([oldImageToCleanup]);
    }

    const updated = db
      .prepare("SELECT * FROM items WHERE id = ?")
      .get(id) as ItemRow;
    return noStoreJson({ item: serializeItemForOwner(updated, user) });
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
      .prepare(
        `SELECT i.id, i.list_id, i.image_url, l.owner_id
         FROM items i
         JOIN lists l ON l.id = i.list_id
         WHERE i.id = ?`
      )
      .get(id) as
      | { id: string; list_id: string; image_url: string; owner_id: string }
      | undefined;

    if (!existing) return jsonError("Item not found", 404);
    if (existing.owner_id !== user.id) return jsonError("Forbidden", 403);

    const now = nowIso();
    db.transaction(() => {
      db.prepare("DELETE FROM items WHERE id = ?").run(id);
      db.prepare(
        "UPDATE lists SET updated_at = ?, last_active_at = ? WHERE id = ?"
      ).run(now, now, existing.list_id);
    })();

    if (existing.image_url) {
      await cleanupUnusedImages([existing.image_url]);
    }

    return noStoreJson({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
