import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { getCurrentUser, sanitizeNextPath } from "@/lib/auth";
import { getOidcConfig } from "@/lib/oidc";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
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
      mode="login"
      nextPath={nextPath}
      oidcEnabled={Boolean(oidc)}
      oidcProviderName={oidc?.providerName ?? null}
      registrationAllowed={process.env.ALLOW_REGISTRATION !== "false"}
      initialError={
        sp.error ? "Single sign-on could not be completed. Please try again." : null
      }
    />
  );
}
