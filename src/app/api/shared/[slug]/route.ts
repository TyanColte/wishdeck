import { NextResponse } from "next/server";
import { getCurrentUser, getGuestTokenHash } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/http";
import { getListForViewer } from "@/lib/wishlist-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const viewer = await getCurrentUser();
    const guestTokenHash = viewer ? null : await getGuestTokenHash();

    const payload = getListForViewer({
      slug,
      viewer,
      guestTokenHash,
    });

    if (!payload) {
      return jsonError("Shared wishlist not found", 404);
    }

    return NextResponse.json(payload);
  } catch (err) {
    return handleRouteError(err);
  }
}
