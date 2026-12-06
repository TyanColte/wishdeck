import { NextResponse } from "next/server";
import { createSession, getRequestOrigin } from "@/lib/auth";
import { completeOidcCallback } from "@/lib/oidc";

export async function GET(request: Request) {
  const origin = getRequestOrigin(request);
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (error || !code || !state) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(error || "oidc_cancelled")}`
    );
  }

  try {
    const { user, nextPath } = await completeOidcCallback(code, state, origin);
    await createSession(user.id, request.headers.get("user-agent"));
    return NextResponse.redirect(`${origin}${nextPath}`);
  } catch (err) {
    console.error("OIDC callback failed:", err);
    return NextResponse.redirect(`${origin}/login?error=oidc_callback_failed`);
  }
}
