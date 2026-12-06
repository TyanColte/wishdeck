import { notFound, redirect } from "next/navigation";
import { OwnerListClient } from "@/components/OwnerListClient";
import { getCurrentUser } from "@/lib/auth";
import { getListForViewer, touchListActivity } from "@/lib/wishlist-service";

export const dynamic = "force-dynamic";

export default async function OwnerListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/lists/${id}`)}`);
  }

  const payload = getListForViewer({
    listId: id,
    viewer: user,
    guestTokenHash: null,
  });

  if (!payload || !payload.isOwner) {
    notFound();
  }

  touchListActivity(id);

  return <OwnerListClient user={user} initialPayload={payload} />;
}
