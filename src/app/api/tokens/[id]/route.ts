import { NextResponse } from "next/server";
import { getCurrentUser, revokeApiToken } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/http";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const { id } = await context.params;
    const removed = revokeApiToken(user.id, id);
    if (!removed) return jsonError("Token not found", 404);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
