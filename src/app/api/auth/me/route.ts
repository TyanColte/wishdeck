import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getOidcConfig } from "@/lib/oidc";

export async function GET() {
  const user = await getCurrentUser();
  const oidc = getOidcConfig();
  return NextResponse.json({
    user,
    oidcEnabled: Boolean(oidc),
    oidcProviderName: oidc?.providerName ?? null,
    registrationAllowed: process.env.ALLOW_REGISTRATION !== "false",
  });
}
