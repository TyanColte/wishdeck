import { NextResponse } from "next/server";
import { createApiToken, getCurrentUser, listApiTokens } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/http";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Authentication required", 401);
  return NextResponse.json({ tokens: listApiTokens(user.id) });
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Authentication required", 401);

    const body = (await request.json().catch(() => ({}))) as { name?: string };
    const name = (body.name || "iOS Shortcut").trim().slice(0, 60);
    const { summary, rawToken } = createApiToken(user.id, name);

    return NextResponse.json({ token: summary, rawToken }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
