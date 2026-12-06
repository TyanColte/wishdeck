import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { getCurrentUser, sanitizeNextPath } from "@/lib/auth";
import { getOidcConfig } from "@/lib/oidc";

export const dynamic = "force-dynamic";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  const nextPath = sanitizeNextPath(sp.next);
  const user = await getCurrentUser();
  if (user) {
    redirect(nextPath);
  }

  const oidc = getOidcConfig();
  return (
    <AuthForm
      mode="register"
      nextPath={nextPath}
      oidcEnabled={Boolean(oidc)}
      oidcProviderName={oidc?.providerName ?? null}
      registrationAllowed={process.env.ALLOW_REGISTRATION !== "false"}
    />
  );
}
