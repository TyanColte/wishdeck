import { NextResponse } from "next/server";
import { getCurrentUser, getGuestTokenHash } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  handleRouteError,
  jsonError,
  parsePositiveInt,
} from "@/lib/http";
import type { ClaimStatus } from "@/lib/types";
import { deleteClaimAtomic, updateClaimAtomic } from "@/lib/wishlist-service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!checkRateLimit(`claim:${getClientIp(request)}`, 40, 60_000)) {
      return jsonError("Rate limit exceeded. Please wait a moment.", 429);
    }

    const { id: claimId } = await context.params;
    const body = (await request.json()) as {
      status?: ClaimStatus;
      quantity?: number;
      note?: string;
    };

    let quantity: number | undefined;
    if (body.quantity !== undefined) {
      const parsedQty = parsePositiveInt(body.quantity, 1, 99);
      if (parsedQty === null) {
        return jsonError("Quantity must be a positive integer between 1 and 99", 400);
      }
      quantity = parsedQty;
    }

    const viewer = await getCurrentUser();
    const guestTokenHash = viewer ? null : await getGuestTokenHash();
    if (!viewer && !guestTokenHash) {
      return jsonError("You can only modify your own claim", 403);
    }

    const status =
      body.status === "purchased" || body.status === "reserved"
        ? body.status
        : undefined;

    const claimSummary = updateClaimAtomic({
      claimId,
      viewer,
      guestTokenHash,
      status,
      quantity,
      note: body.note,
    });

    return NextResponse.json({ claimSummary });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!checkRateLimit(`claim:${getClientIp(request)}`, 40, 60_000)) {
      return jsonError("Rate limit exceeded. Please wait a moment.", 429);
    }

    const { id: claimId } = await context.params;
    const viewer = await getCurrentUser();
    const guestTokenHash = viewer ? null : await getGuestTokenHash();
    if (!viewer && !guestTokenHash) {
      return jsonError("You can only release your own claim", 403);
    }

    const claimSummary = deleteClaimAtomic({
      claimId,
      viewer,
      guestTokenHash,
    });

    return NextResponse.json({ claimSummary });
  } catch (err) {
    return handleRouteError(err);
  }
}
