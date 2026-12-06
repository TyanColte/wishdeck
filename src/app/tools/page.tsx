import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ToolsClient } from "@/components/ToolsClient";
import {
  getCurrentUser,
  listApiTokens,
  sanitizeOriginFromHeaders,
} from "@/lib/auth";
import { sanitizeShortcutImportUrl } from "@/lib/bookmarklet";
import {
  getOwnedListOptions,
  resolveQuickAddTargetFromOptions,
} from "@/lib/wishlist-service";

export const dynamic = "force-dynamic";

export default async function ToolsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/tools");
  }

  const hdrs = await headers();
  const initialOrigin =
    process.env.APP_URL?.replace(/\/+$/, "") ||
    sanitizeOriginFromHeaders(
      hdrs.get("x-forwarded-proto"),
      hdrs.get("x-forwarded-host") || hdrs.get("host"),
      "http://localhost:3000"
    );
  const iosShortcutUrl = sanitizeShortcutImportUrl(process.env.IOS_SHORTCUT_URL);

  const ownedLists = getOwnedListOptions(user.id);
  const tokens = listApiTokens(user.id);
  const effectiveTarget = resolveQuickAddTargetFromOptions(
    user.defaultListId,
    ownedLists
  );

  return (
    <ToolsClient
      user={user}
      lists={ownedLists}
      effectiveTarget={effectiveTarget}
      initialTokens={tokens}
      initialOrigin={initialOrigin}
      iosShortcutUrl={iosShortcutUrl}
    />
  );
}
