import Link from "next/link";
import { notFound } from "next/navigation";
import { Calendar, ExternalLink, Gift } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { getAccentMeta, getOccasionLabel } from "@/components/ui-constants";
import { getCurrentUser } from "@/lib/auth";
import { formatGroupSubtotal } from "@/lib/item-grouping";
import { getPublicListsForUsername } from "@/lib/wishlist-service";

export const dynamic = "force-dynamic";

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const viewer = await getCurrentUser();
  const data = getPublicListsForUsername(username);
  if (!data) {
    notFound();
  }

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <Navbar user={viewer} />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
        <div className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-xl font-bold text-accent">
            {data.profile.displayName.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="text-2xl font-bold text-fg">
              {data.profile.displayName}
            </h1>
            <p className="text-sm text-muted">
              @{data.profile.username} · {data.lists.length} public{" "}
              {data.lists.length === 1 ? "wishlist" : "wishlists"}
            </p>
          </div>
        </div>

        {data.lists.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
            <Gift className="h-9 w-9 text-muted/60" />
            <p className="mt-2 text-sm text-muted">
              No public wishlists yet. Unlisted wishlists can still be opened
              with their direct share link.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.lists.map((list) => {
              const accent = getAccentMeta(list.accentColor);
              const formattedTotal = formatGroupSubtotal(
                list.totalCents,
                list.totalCurrency
              );
              return (
                <article
                  key={list.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xs"
                >
                  <div
                    className={`h-1.5 w-full bg-gradient-to-r ${accent.barClass}`}
                  />
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${accent.badgeClass}`}
                        >
                          {getOccasionLabel(list.occasion)}
                        </span>
                        <span className="text-muted">
                          {list.itemCount}{" "}
                          {list.itemCount === 1 ? "item" : "items"}
                        </span>
                        {formattedTotal && (
                          <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold text-fg">
                            {formattedTotal}
                          </span>
                        )}
                        {list.eventDate && (
                          <span className="inline-flex items-center gap-1 text-muted">
                            <Calendar className="h-3 w-3" />
                            {list.eventDate}
                          </span>
                        )}
                      </div>
                      <h2 className="text-lg font-bold text-fg">
                        {list.title}
                      </h2>
                      {list.description && (
                        <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-muted">
                          {list.description}
                        </p>
                      )}
                    </div>
                    <div className="mt-auto pt-2">
                      <Link
                        href={`/s/${list.shareSlug}`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
                      >
                        Open Wishlist
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
