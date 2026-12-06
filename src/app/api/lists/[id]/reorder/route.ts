import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/http";
import { reorderListItemsAtomic } from "@/lib/wishlist-service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const { id: listId } = await context.params;
    const body = (await request.json()) as { itemIds?: unknown };

    if (!Array.isArray(body.itemIds)) {
      return jsonError("itemIds array is required", 400);
    }

    const orderedIds = reorderListItemsAtomic(
      listId,
      user.id,
      body.itemIds.filter((x): x is string => typeof x === "string")
    );

    return NextResponse.json({ ok: true, orderedIds });
  } catch (err) {
    return handleRouteError(err);
  }
}
