import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedListClient } from "@/components/SharedListClient";
import { getCurrentUser, getGuestTokenHash } from "@/lib/auth";
import { getListForViewer, getSharedListMeta } from "@/lib/wishlist-service";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const meta = getSharedListMeta(slug);

  if (!meta) {
    return { title: "Wishlist Not Found" };
  }

  const title = `${meta.title} — ${meta.ownerDisplayName}'s Wishlist`;
  const description =
    meta.description ||
    `Browse ${meta.itemCount} wishlist item${meta.itemCount === 1 ? "" : "s"} shared by ${meta.ownerDisplayName} on Wishdeck.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
  };
}

export default async function SharedListPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const viewer = await getCurrentUser();
  const guestTokenHash = viewer ? null : await getGuestTokenHash();

  const payload = getListForViewer({
    slug,
    viewer,
    guestTokenHash,
  });

  if (!payload) {
    notFound();
  }

  return <SharedListClient viewer={viewer} initialPayload={payload} />;
}
