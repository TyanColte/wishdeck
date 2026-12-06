import { NextResponse } from "next/server";
import { getRequestOrigin, sanitizeNextPath } from "@/lib/auth";
import { createOidcLoginRedirect, getOidcConfig } from "@/lib/oidc";

export async function GET(request: Request) {
  const origin = getRequestOrigin(request);
  const url = new URL(request.url);
  const nextPath = sanitizeNextPath(url.searchParams.get("next"));

  if (!getOidcConfig()) {
    return NextResponse.redirect(`${origin}/login?error=oidc_not_configured`);
  }

  try {
    const authUrl = await createOidcLoginRedirect(origin, nextPath);
    return NextResponse.redirect(authUrl);
  } catch (err) {
    console.error("OIDC login initiation failed:", err);
    return NextResponse.redirect(`${origin}/login?error=oidc_failed`);
  }
}
