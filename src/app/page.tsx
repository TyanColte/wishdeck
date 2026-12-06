import { DashboardClient } from "@/components/DashboardClient";
import { LandingView } from "@/components/LandingView";
import { getCurrentUser } from "@/lib/auth";
import { getOidcConfig } from "@/lib/oidc";
import { getUserListsOverview } from "@/lib/wishlist-service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    const { ownedLists, savedLists } = getUserListsOverview(user.id);
    return (
      <DashboardClient
        user={user}
        initialOwned={ownedLists}
        initialSaved={savedLists}
      />
    );
  }

  const oidc = getOidcConfig();
  return (
    <LandingView
      oidcEnabled={Boolean(oidc)}
      oidcProviderName={oidc?.providerName ?? null}
    />
  );
}
