import { NextResponse } from "next/server";
import { getCurrentUser, getOrCreateGuestTokenHash } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  handleRouteError,
  jsonError,
  parsePositiveInt,
} from "@/lib/http";
import type { ClaimStatus } from "@/lib/types";
import { createClaimAtomic } from "@/lib/wishlist-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!checkRateLimit(`claim:${getClientIp(request)}`, 40, 60_000)) {
      return jsonError("Rate limit exceeded. Please wait a moment.", 429);
    }

    const { id: itemId } = await context.params;
    const body = (await request.json()) as {
      status?: ClaimStatus;
      quantity?: number;
      claimerName?: string;
      note?: string;
    };

    const status: ClaimStatus =
      body.status === "purchased" ? "purchased" : "reserved";
    const quantity = parsePositiveInt(body.quantity, 1, 99);
    if (quantity === null) {
      return jsonError("Quantity must be a positive integer between 1 and 99", 400);
    }
    const note = (body.note || "").trim();

    const viewer = await getCurrentUser();
    const guestTokenHash = viewer ? null : await getOrCreateGuestTokenHash();
    const claimerName =
      (body.claimerName || "").trim() ||
      viewer?.displayName ||
      "A gift giver";

    const result = createClaimAtomic({
      itemId,
      viewer,
      guestTokenHash,
      claimerName,
      status,
      quantity,
      note,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
