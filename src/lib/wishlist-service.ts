import { createId, createShareSlug, getDb, nowIso } from "@/lib/db";
import { optString } from "@/lib/http";
import type {
  AccentColor,
  ClaimStatus,
  ClaimSummary,
  ItemClaimStatus,
  ItemClaimView,
  ItemPriority,
  ListOption,
  OccasionType,
  PriorityMode,
  PublicUser,
  QuickAddTarget,
  SerializedItem,
  SerializedListPayload,
  SharedViewPreference,
  User,
  Visibility,
  Wishlist,
  WishlistItem,
  WishlistSummary,
} from "@/lib/types";

export class DomainError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

interface ListRow {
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
  priority_mode?: PriorityMode;
  shared_view_preference?: SharedViewPreference;
  created_at: string;
  updated_at: string;
}

export interface ItemRow {
  id: string;
  list_id: string;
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

interface ClaimRow {
  id: string;
  item_id: string;
  user_id: string | null;
  guest_token_hash: string | null;
  claimer_name: string;
  status: ClaimStatus;
  quantity: number;
  note: string;
  created_at: string;
  updated_at: string;
}

export function mapListRow(row: ListRow): Wishlist {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description,
    occasion: row.occasion,
    eventDate: row.event_date,
    accentColor: row.accent_color,
    visibility: row.visibility,
    shareSlug: row.share_slug,
    surpriseMode: Boolean(row.surprise_mode),
    allowGuestClaims: Boolean(row.allow_guest_claims),
    priorityMode: row.priority_mode === "numerical" ? "numerical" : "tiers",
    sharedViewPreference:
      row.shared_view_preference === "priority" ||
      row.shared_view_preference === "shop"
        ? row.shared_view_preference
        : "none",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapItemRow(row: ItemRow): WishlistItem {
  return {
    id: row.id,
    listId: row.list_id,
    title: row.title,
    url: row.url,
    imageUrl: row.image_url,
    priceText: row.price_text,
    priceCents: row.price_cents,
    currency: row.currency,
    storeName: row.store_name,
    notes: row.notes,
    quantity: row.quantity,
    priority: row.priority,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeItemForOwner(
  itemRow: ItemRow,
  viewer: User | null
): SerializedItem {
  const item = mapItemRow(itemRow);
  const db = getDb();
  const listRow = db
    .prepare("SELECT surprise_mode FROM lists WHERE id = ?")
    .get(itemRow.list_id) as { surprise_mode: number } | undefined;

  if (!listRow || listRow.surprise_mode) {
    return {
      ...item,
      claimSummary: null,
    };
  }

  const itemClaims = db
    .prepare("SELECT * FROM claims WHERE item_id = ? ORDER BY created_at ASC")
    .all(itemRow.id) as ClaimRow[];

  return {
    ...item,
    claimSummary: buildClaimSummary(item.quantity, itemClaims, viewer, null),
  };
}

function buildClaimSummary(
  itemQuantity: number,
  claims: ClaimRow[],
  viewer: User | null,
  guestTokenHash: string | null
): ClaimSummary {
  let reservedCount = 0;
  let purchasedCount = 0;
  const views: ItemClaimView[] = claims.map((c) => {
    if (c.status === "purchased") purchasedCount += c.quantity;
    else reservedCount += c.quantity;

    const isMine = Boolean(
      (viewer && c.user_id === viewer.id) ||
        (guestTokenHash && c.guest_token_hash === guestTokenHash)
    );

    return {
      id: c.id,
      claimerName: c.claimer_name,
      status: c.status,
      quantity: c.quantity,
      note: c.note,
      isMine,
      createdAt: c.created_at,
    };
  });

  const totalClaimed = reservedCount + purchasedCount;
  const remaining = Math.max(0, itemQuantity - totalClaimed);

  let status: ItemClaimStatus = "available";
  if (totalClaimed === 0) {
    status = "available";
  } else if (remaining > 0) {
    status = "partial";
  } else if (reservedCount === 0 && purchasedCount > 0) {
    status = "purchased";
  } else {
    status = "reserved";
  }

  return {
    totalClaimed,
    reservedCount,
    purchasedCount,
    remaining,
    status,
    claims: views,
  };
}

function attachPreviewData(rows: Array<ListRow & {
  owner_username?: string;
  owner_display_name?: string;
  saved_at?: string;
}>): WishlistSummary[] {
  if (rows.length === 0) return [];
  const db = getDb();
  const listIds = rows.map((r) => r.id);
  const placeholders = listIds.map(() => "?").join(", ");

  const countRows = db
    .prepare(
      `SELECT list_id,
              COUNT(*) AS cnt,
              SUM(CASE WHEN price_cents IS NOT NULL THEN price_cents * MAX(quantity, 1) ELSE 0 END) AS total_cents,
              COUNT(price_cents) AS priced_cnt,
              COUNT(DISTINCT CASE WHEN price_cents IS NOT NULL THEN UPPER(COALESCE(NULLIF(currency, ''), 'USD')) END) AS currency_cnt,
              MIN(CASE WHEN price_cents IS NOT NULL THEN UPPER(COALESCE(NULLIF(currency, ''), 'USD')) END) AS single_currency
       FROM items
       WHERE list_id IN (${placeholders})
       GROUP BY list_id`
    )
    .all(...listIds) as Array<{
    list_id: string;
    cnt: number;
    total_cents: number | null;
    priced_cnt: number;
    currency_cnt: number;
    single_currency: string | null;
  }>;

  const statsMap = new Map<
    string,
    { count: number; totalCents: number | null; totalCurrency: string | null }
  >();
  for (const r of countRows) {
    const hasSingleCurrencyTotal =
      r.priced_cnt > 0 &&
      r.currency_cnt === 1 &&
      r.total_cents !== null &&
      r.single_currency !== null;
    statsMap.set(r.list_id, {
      count: r.cnt,
      totalCents: hasSingleCurrencyTotal ? r.total_cents : null,
      totalCurrency: hasSingleCurrencyTotal ? r.single_currency : null,
    });
  }

  const previewRows = db
    .prepare(
      `SELECT list_id, image_url
       FROM (
         SELECT list_id, image_url,
                ROW_NUMBER() OVER (PARTITION BY list_id ORDER BY sort_order ASC, created_at DESC) AS rn
         FROM items
         WHERE list_id IN (${placeholders}) AND image_url != ''
       )
       WHERE rn <= 4
       ORDER BY list_id, rn ASC`
    )
    .all(...listIds) as Array<{ list_id: string; image_url: string }>;

  const previewMap = new Map<string, string[]>();
  for (const r of previewRows) {
    const arr = previewMap.get(r.list_id) || [];
    arr.push(r.image_url);
    previewMap.set(r.list_id, arr);
  }

  return rows.map((row) => {
    const stats = statsMap.get(row.id);
    const summary: WishlistSummary = {
      ...mapListRow(row),
      itemCount: stats?.count ?? 0,
      totalCents: stats?.totalCents ?? null,
      totalCurrency: stats?.totalCurrency ?? null,
      previewImages: previewMap.get(row.id) ?? [],
    };
    if (row.owner_username && row.owner_display_name) {
      summary.owner = {
        id: row.owner_id,
        username: row.owner_username,
        displayName: row.owner_display_name,
      };
    }
    if (row.saved_at) {
      summary.savedAt = row.saved_at;
    }
    return summary;
  });
}

export function getOwnedListOptions(userId: string): ListOption[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, priority_mode
       FROM lists
       WHERE owner_id = ?
       ORDER BY COALESCE(last_active_at, updated_at) DESC, updated_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    title: string;
    priority_mode: string | null;
  }>;
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    priorityMode: row.priority_mode === "numerical" ? "numerical" : "tiers",
  }));
}

export function resolveQuickAddTargetFromOptions(
  defaultListId: string | null,
  options: ListOption[]
): QuickAddTarget | null {
  if (options.length === 0) return null;
  if (defaultListId) {
    const pinned = options.find((opt) => opt.id === defaultListId);
    if (pinned) {
      return { id: pinned.id, title: pinned.title, reason: "default" };
    }
  }
  if (options.length === 1) {
    return { id: options[0].id, title: options[0].title, reason: "only" };
  }
  return { id: options[0].id, title: options[0].title, reason: "recent" };
}

export function getSharedListMeta(slug: string): {
  title: string;
  description: string;
  ownerDisplayName: string;
  itemCount: number;
} | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT l.title, l.description, u.display_name AS owner_display_name,
              (SELECT COUNT(*) FROM items i WHERE i.list_id = l.id) AS item_count
       FROM lists l
       JOIN users u ON u.id = l.owner_id
       WHERE l.share_slug = ? AND l.visibility != 'private'`
    )
    .get(slug) as
    | {
        title: string;
        description: string;
        owner_display_name: string;
        item_count: number;
      }
    | undefined;

  if (!row) return null;
  return {
    title: row.title,
    description: row.description,
    ownerDisplayName: row.owner_display_name,
    itemCount: row.item_count,
  };
}

export function touchListActivity(listId: string, at: string = nowIso()): void {
  const db = getDb();
  db.prepare("UPDATE lists SET last_active_at = ? WHERE id = ?").run(
    at,
    listId
  );
}

export function getEffectiveQuickAddTarget(
  user: Pick<User, "id" | "defaultListId">
): QuickAddTarget | null {
  const db = getDb();

  if (user.defaultListId) {
    const pinned = db
      .prepare("SELECT id, title FROM lists WHERE id = ? AND owner_id = ?")
      .get(user.defaultListId, user.id) as
      | { id: string; title: string }
      | undefined;
    if (pinned) {
      return { id: pinned.id, title: pinned.title, reason: "default" };
    }
  }

  const recentRows = db
    .prepare(
      `SELECT id, title FROM lists
       WHERE owner_id = ?
       ORDER BY COALESCE(last_active_at, updated_at) DESC, updated_at DESC, created_at DESC
       LIMIT 2`
    )
    .all(user.id) as Array<{ id: string; title: string }>;

  if (recentRows.length === 0) return null;
  if (recentRows.length === 1) {
    return {
      id: recentRows[0].id,
      title: recentRows[0].title,
      reason: "only",
    };
  }
  return {
    id: recentRows[0].id,
    title: recentRows[0].title,
    reason: "recent",
  };
}

export function resolveQuickAddList(
  user: Pick<User, "id" | "defaultListId">,
  explicitListId?: string
): QuickAddTarget {
  const db = getDb();

  if (explicitListId) {
    const explicit = db
      .prepare("SELECT id, title FROM lists WHERE id = ? AND owner_id = ?")
      .get(explicitListId, user.id) as
      | { id: string; title: string }
      | undefined;
    if (!explicit) {
      throw new DomainError("Target list not found", 404);
    }
    return { id: explicit.id, title: explicit.title, reason: "explicit" };
  }

  const resolved = getEffectiveQuickAddTarget(user);
  if (resolved) {
    return resolved;
  }

  const listId = createId();
  const now = nowIso();
  db.prepare(
    `INSERT INTO lists (id, owner_id, title, description, occasion, accent_color, visibility, share_slug, surprise_mode, allow_guest_claims, created_at, updated_at, last_active_at)
     VALUES (?, ?, 'My Wishlist', '', 'general', 'cobalt', 'unlisted', ?, 1, 1, ?, ?, ?)`
  ).run(listId, user.id, createShareSlug(), now, now, now);

  return { id: listId, title: "My Wishlist", reason: "created" };
}

export function getUserListsOverview(userId: string): {
  ownedLists: WishlistSummary[];
  savedLists: WishlistSummary[];
} {
  const db = getDb();
  const ownedRows = db
    .prepare(
      `SELECT * FROM lists
       WHERE owner_id = ?
       ORDER BY COALESCE(last_active_at, updated_at) DESC, updated_at DESC`
    )
    .all(userId) as ListRow[];

  const savedRows = db
    .prepare(
      `SELECT l.*, u.username AS owner_username, u.display_name AS owner_display_name, s.saved_at
       FROM saved_lists s
       JOIN lists l ON l.id = s.list_id
       JOIN users u ON u.id = l.owner_id
       WHERE s.user_id = ? AND l.visibility != 'private'
       ORDER BY s.saved_at DESC`
    )
    .all(userId) as Array<
    ListRow & {
      owner_username: string;
      owner_display_name: string;
      saved_at: string;
    }
  >;

  return {
    ownedLists: attachPreviewData(ownedRows),
    savedLists: attachPreviewData(savedRows),
  };
}

export function getPublicListsForUsername(username: string): {
  profile: PublicUser;
  lists: WishlistSummary[];
} | null {
  const db = getDb();
  const userRow = db
    .prepare("SELECT id, username, display_name FROM users WHERE username = ?")
    .get(username) as
    | { id: string; username: string; display_name: string }
    | undefined;
  if (!userRow) return null;

  const listRows = db
    .prepare(
      `SELECT * FROM lists
       WHERE owner_id = ? AND visibility = 'public'
       ORDER BY updated_at DESC`
    )
    .all(userRow.id) as ListRow[];

  return {
    profile: {
      id: userRow.id,
      username: userRow.username,
      displayName: userRow.display_name,
    },
    lists: attachPreviewData(listRows),
  };
}

export function getListForViewer(options: {
  listId?: string;
  slug?: string;
  viewer: User | null;
  guestTokenHash: string | null;
}): SerializedListPayload | null {
  const db = getDb();
  const query = options.listId
    ? `SELECT l.*, u.username AS owner_username, u.display_name AS owner_display_name
       FROM lists l JOIN users u ON u.id = l.owner_id
       WHERE l.id = ?`
    : `SELECT l.*, u.username AS owner_username, u.display_name AS owner_display_name
       FROM lists l JOIN users u ON u.id = l.owner_id
       WHERE l.share_slug = ?`;
  const param = options.listId ?? options.slug ?? "";

  const row = db.prepare(query).get(param) as
    | (ListRow & { owner_username: string; owner_display_name: string })
    | undefined;

  if (!row) return null;

  const isOwner = Boolean(options.viewer && options.viewer.id === row.owner_id);
  if (row.visibility === "private" && !isOwner) {
    return null;
  }

  // STRICT SURPRISE MODE ENFORCEMENT:
  // If the creator is viewing their own list and surprise_mode is active,
  // NEVER query or attach any claim records or counts.
  const claimsHidden = isOwner && Boolean(row.surprise_mode);

  const itemRows = db
    .prepare(
      `SELECT * FROM items
       WHERE list_id = ?
       ORDER BY sort_order ASC, created_at DESC`
    )
    .all(row.id) as ItemRow[];

  const claimsByItem = new Map<string, ClaimRow[]>();
  if (!claimsHidden && itemRows.length > 0) {
    const claimRows = db
      .prepare(
        `SELECT c.*
         FROM claims c
         JOIN items i ON i.id = c.item_id
         WHERE i.list_id = ?
         ORDER BY c.created_at ASC`
      )
      .all(row.id) as ClaimRow[];
    for (const c of claimRows) {
      const arr = claimsByItem.get(c.item_id) || [];
      arr.push(c);
      claimsByItem.set(c.item_id, arr);
    }
  }

  const items: SerializedItem[] = itemRows.map((itemRow) => {
    const item = mapItemRow(itemRow);
    if (claimsHidden) {
      return {
        ...item,
        claimSummary: null,
      };
    }
    const itemClaims = claimsByItem.get(item.id) || [];
    return {
      ...item,
      claimSummary: buildClaimSummary(
        item.quantity,
        itemClaims,
        options.viewer,
        options.guestTokenHash
      ),
    };
  });

  let isSaved = false;
  if (options.viewer && !isOwner) {
    const savedRow = db
      .prepare(
        "SELECT 1 FROM saved_lists WHERE user_id = ? AND list_id = ?"
      )
      .get(options.viewer.id, row.id);
    isSaved = Boolean(savedRow);
  }

  return {
    list: mapListRow(row),
    owner: {
      id: row.owner_id,
      username: row.owner_username,
      displayName: row.owner_display_name,
    },
    isOwner,
    isSaved,
    claimsHidden,
    items,
  };
}

export function createClaimAtomic(options: {
  itemId: string;
  viewer: User | null;
  guestTokenHash: string | null;
  claimerName: string;
  status: ClaimStatus;
  quantity: number;
  note: string;
}): { claim: ItemClaimView; claimSummary: ClaimSummary } {
  if (!Number.isFinite(options.quantity) || options.quantity < 1) {
    throw new DomainError("Quantity must be a valid positive number", 400);
  }
  const db = getDb();
  const cleanQty = Math.floor(options.quantity);
  const cleanName =
    (optString(options.claimerName) || "").trim().slice(0, 60) ||
    "A gift giver";
  const cleanNote = (optString(options.note) || "").trim().slice(0, 300);

  return db.transaction(() => {
    const itemRow = db
      .prepare(
        `SELECT i.*, l.owner_id, l.visibility, l.allow_guest_claims
         FROM items i
         JOIN lists l ON l.id = i.list_id
         WHERE i.id = ?`
      )
      .get(options.itemId) as
      | (ItemRow & {
          owner_id: string;
          visibility: Visibility;
          allow_guest_claims: number;
        })
      | undefined;

    if (!itemRow || itemRow.visibility === "private") {
      throw new DomainError("Item not found", 404);
    }

    if (options.viewer && options.viewer.id === itemRow.owner_id) {
      throw new DomainError(
        "You cannot claim items on your own wishlist",
        403
      );
    }

    if (!options.viewer && !itemRow.allow_guest_claims) {
      throw new DomainError(
        "Please sign in to reserve or purchase items on this wishlist",
        401
      );
    }

    const existingClaims = db
      .prepare("SELECT * FROM claims WHERE item_id = ? ORDER BY created_at ASC")
      .all(options.itemId) as ClaimRow[];

    const claimedSoFar = existingClaims.reduce((acc, c) => acc + c.quantity, 0);
    const remaining = Math.max(0, itemRow.quantity - claimedSoFar);

    if (cleanQty > remaining) {
      throw new DomainError(
        remaining === 0
          ? "This item has already been claimed"
          : `Only ${remaining} left available to claim`,
        409
      );
    }

    const id = createId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO claims (id, item_id, user_id, guest_token_hash, claimer_name, status, quantity, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      options.itemId,
      options.viewer?.id ?? null,
      options.viewer ? null : options.guestTokenHash,
      cleanName,
      options.status,
      cleanQty,
      cleanNote,
      now,
      now
    );

    const updatedClaims = db
      .prepare("SELECT * FROM claims WHERE item_id = ? ORDER BY created_at ASC")
      .all(options.itemId) as ClaimRow[];

    const claimSummary = buildClaimSummary(
      itemRow.quantity,
      updatedClaims,
      options.viewer,
      options.guestTokenHash
    );

    const createdView = claimSummary.claims.find((c) => c.id === id)!;
    return { claim: createdView, claimSummary };
  })();
}

export function updateClaimAtomic(options: {
  claimId: string;
  viewer: User | null;
  guestTokenHash: string | null;
  status?: ClaimStatus;
  quantity?: number;
  note?: string;
}): ClaimSummary {
  if (
    options.quantity !== undefined &&
    (!Number.isFinite(options.quantity) || options.quantity < 1)
  ) {
    throw new DomainError("Quantity must be a valid positive number", 400);
  }
  const db = getDb();

  return db.transaction(() => {
    const claim = db
      .prepare("SELECT * FROM claims WHERE id = ?")
      .get(options.claimId) as ClaimRow | undefined;
    if (!claim) {
      throw new DomainError("Claim not found", 404);
    }

    const ownsClaim = Boolean(
      (options.viewer && claim.user_id === options.viewer.id) ||
        (options.guestTokenHash && claim.guest_token_hash === options.guestTokenHash)
    );
    if (!ownsClaim) {
      throw new DomainError("You can only modify your own claim", 403);
    }

    const item = db
      .prepare("SELECT * FROM items WHERE id = ?")
      .get(claim.item_id) as ItemRow | undefined;
    if (!item) {
      throw new DomainError("Item not found", 404);
    }

    const nextQty =
      options.quantity !== undefined
        ? Math.max(1, Math.floor(options.quantity))
        : claim.quantity;

    if (nextQty > claim.quantity) {
      const othersSumRow = db
        .prepare(
          "SELECT COALESCE(SUM(quantity), 0) AS total FROM claims WHERE item_id = ? AND id != ?"
        )
        .get(claim.item_id, claim.id) as { total: number };
      const availableForThis = Math.max(0, item.quantity - othersSumRow.total);
      if (nextQty > availableForThis) {
        throw new DomainError(
          `Only ${availableForThis} total units available for this claim`,
          409
        );
      }
    }

    const nextStatus = options.status ?? claim.status;
    const noteInput = optString(options.note);
    const nextNote =
      noteInput !== undefined ? noteInput.trim().slice(0, 300) : claim.note;

    db.prepare(
      `UPDATE claims SET status = ?, quantity = ?, note = ?, updated_at = ? WHERE id = ?`
    ).run(nextStatus, nextQty, nextNote, nowIso(), claim.id);

    const allClaims = db
      .prepare("SELECT * FROM claims WHERE item_id = ? ORDER BY created_at ASC")
      .all(claim.item_id) as ClaimRow[];

    return buildClaimSummary(
      item.quantity,
      allClaims,
      options.viewer,
      options.guestTokenHash
    );
  })();
}

export function deleteClaimAtomic(options: {
  claimId: string;
  viewer: User | null;
  guestTokenHash: string | null;
}): ClaimSummary {
  const db = getDb();

  return db.transaction(() => {
    const claim = db
      .prepare("SELECT * FROM claims WHERE id = ?")
      .get(options.claimId) as ClaimRow | undefined;
    if (!claim) {
      throw new DomainError("Claim not found", 404);
    }

    const ownsClaim = Boolean(
      (options.viewer && claim.user_id === options.viewer.id) ||
        (options.guestTokenHash && claim.guest_token_hash === options.guestTokenHash)
    );
    if (!ownsClaim) {
      throw new DomainError("You can only release your own claim", 403);
    }

    const item = db
      .prepare("SELECT * FROM items WHERE id = ?")
      .get(claim.item_id) as ItemRow | undefined;

    db.prepare("DELETE FROM claims WHERE id = ?").run(claim.id);

    const remainingClaims = db
      .prepare("SELECT * FROM claims WHERE item_id = ? ORDER BY created_at ASC")
      .all(claim.item_id) as ClaimRow[];

    return buildClaimSummary(
      item ? item.quantity : 1,
      remainingClaims,
      options.viewer,
      options.guestTokenHash
    );
  })();
}

export function reorderListItemsAtomic(
  listId: string,
  ownerId: string,
  orderedIds: string[]
): string[] {
  const db = getDb();

  return db.transaction(() => {
    const list = db
      .prepare("SELECT id, owner_id FROM lists WHERE id = ?")
      .get(listId) as { id: string; owner_id: string } | undefined;

    if (!list) {
      throw new DomainError("Wishlist not found", 404);
    }
    if (list.owner_id !== ownerId) {
      throw new DomainError("Forbidden", 403);
    }

    const existing = db
      .prepare(
        `SELECT id FROM items
         WHERE list_id = ?
         ORDER BY sort_order ASC, created_at DESC`
      )
      .all(listId) as Array<{ id: string }>;

    const existingSet = new Set(existing.map((r) => r.id));
    const finalOrder: string[] = [];
    const seen = new Set<string>();

    for (const candidate of orderedIds) {
      if (
        typeof candidate === "string" &&
        existingSet.has(candidate) &&
        !seen.has(candidate)
      ) {
        seen.add(candidate);
        finalOrder.push(candidate);
      }
    }

    for (const row of existing) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        finalOrder.push(row.id);
      }
    }

    const updateStmt = db.prepare(
      "UPDATE items SET sort_order = ? WHERE id = ? AND list_id = ?"
    );
    finalOrder.forEach((itemId, idx) => {
      updateStmt.run(idx, itemId, listId);
    });

    const now = nowIso();
    db.prepare(
      "UPDATE lists SET updated_at = ?, last_active_at = ? WHERE id = ?"
    ).run(now, now, listId);

    return finalOrder;
  })();
}
