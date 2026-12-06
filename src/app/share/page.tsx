import { redirect } from "next/navigation";
import { ShareReceiverClient } from "@/components/ShareReceiverClient";
import { getCurrentUser } from "@/lib/auth";
import { sanitizeImageUrlInput } from "@/lib/http";
import { extractSharedPayload, inferStoreName } from "@/lib/url-extract";
import {
  getOwnedListOptions,
  resolveQuickAddTargetFromOptions,
} from "@/lib/wishlist-service";

export const dynamic = "force-dynamic";

export default async function SharePage({
  searchParams,
}: {
  searchParams: Promise<{
    url?: string;
    text?: string;
    title?: string;
    image?: string;
    price?: string;
    store?: string;
    popup?: string;
    review?: string;
  }>;
}) {
  const sp = await searchParams;
  const user = await getCurrentUser();

  if (!user) {
    const qs = new URLSearchParams();
    if (sp.url) qs.set("url", sp.url);
    if (sp.text) qs.set("text", sp.text);
    if (sp.title) qs.set("title", sp.title);
    if (sp.image) qs.set("image", sp.image);
    if (sp.price) qs.set("price", sp.price);
    if (sp.store) qs.set("store", sp.store);
    if (sp.popup) qs.set("popup", sp.popup);
    if (sp.review) qs.set("review", sp.review);
    const nextUrl = qs.toString() ? `/share?${qs.toString()}` : "/share";
    redirect(`/login?next=${encodeURIComponent(nextUrl)}`);
  }

  const extracted = extractSharedPayload({
    url: sp.url,
    text: sp.text,
    title: sp.title,
  });
  const initialUrl = extracted.url || "";
  const initialImageUrl = sanitizeImageUrlInput(sp.image);
  const initialPrice = (sp.price || "").trim().slice(0, 40);
  let initialStore = (sp.store || "").trim().slice(0, 80);
  if (!initialStore && initialUrl) {
    try {
      initialStore = inferStoreName(new URL(initialUrl));
    } catch {
      initialStore = "";
    }
  }

  const ownedLists = getOwnedListOptions(user.id);
  const resolvedTarget = resolveQuickAddTargetFromOptions(
    user.defaultListId,
    ownedLists
  );

  return (
    <ShareReceiverClient
      user={user}
      lists={ownedLists}
      resolvedTarget={resolvedTarget}
      initialUrl={initialUrl}
      initialTitle={extracted.fallbackTitle}
      initialImageUrl={initialImageUrl}
      initialPrice={initialPrice}
      initialStore={initialStore}
      popupMode={sp.popup === "1"}
      reviewMode={sp.review === "1"}
    />
  );
}
