import { redirect } from "next/navigation";
import { SettingsClient } from "@/components/SettingsClient";
import { getCurrentUser, listApiTokens } from "@/lib/auth";
import {
  getOwnedListOptions,
  resolveQuickAddTargetFromOptions,
} from "@/lib/wishlist-service";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/settings");
  }

  const ownedLists = getOwnedListOptions(user.id);
  const tokens = listApiTokens(user.id);
  const effectiveTarget = resolveQuickAddTargetFromOptions(
    user.defaultListId,
    ownedLists
  );

  return (
    <SettingsClient
      initialUser={user}
      lists={ownedLists}
      initialTokens={tokens}
      effectiveTarget={effectiveTarget}
    />
  );
}
