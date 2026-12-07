"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookmarkMinus,
  Calendar,
  ExternalLink,
  Gift,
  Globe,
  Lock,
  Plus,
  Share2,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { ListFormModal } from "@/components/ListFormModal";
import { Navbar } from "@/components/Navbar";
import { PasteLinkBar } from "@/components/PasteLinkBar";
import { QuickAddModal } from "@/components/QuickAddModal";
import { ShareListModal } from "@/components/ShareListModal";
import { useToast } from "@/components/ToastProvider";
import { getAccentMeta, getOccasionLabel } from "@/components/ui-constants";
import { formatGroupSubtotal } from "@/lib/item-grouping";
import type { User, Wishlist, WishlistSummary } from "@/lib/types";

interface DashboardClientProps {
  user: User;
  initialOwned: WishlistSummary[];
  initialSaved: WishlistSummary[];
}

export function DashboardClient({
  user,
  initialOwned,
  initialSaved,
}: DashboardClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [ownedLists, setOwnedLists] = useState<WishlistSummary[]>(initialOwned);
  const [savedLists, setSavedLists] = useState<WishlistSummary[]>(initialSaved);
  const [listModalOpen, setListModalOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [pendingUrl, setPendingUrl] = useState("");
  const [shareList, setShareList] = useState<Wishlist | null>(null);

  useEffect(() => {
    setOwnedLists(initialOwned);
  }, [initialOwned]);

  useEffect(() => {
    setSavedLists(initialSaved);
  }, [initialSaved]);

  const handleListSaved = (saved: Wishlist) => {
    setOwnedLists((prev) => {
      const idx = prev.findIndex((l) => l.id === saved.id);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...saved };
        return next;
      }
      return [
        {
          ...saved,
          itemCount: 0,
          totalCents: null,
          totalCurrency: null,
          previewImages: [],
        },
        ...prev,
      ];
    });
  };

  const handleItemSaved = (
    item: {
      imageUrl: string;
      priceCents?: number | null;
      currency?: string;
      quantity?: number;
    },
    listId: string
  ) => {
    if (!ownedLists.some((l) => l.id === listId)) {
      router.refresh();
      return;
    }
    setOwnedLists((prev) =>
      prev.map((l) => {
        if (l.id !== listId) return l;
        const previews =
          item.imageUrl && l.previewImages.length < 4
            ? [item.imageUrl, ...l.previewImages]
            : l.previewImages;

        let nextTotalCents = l.totalCents;
        let nextTotalCurrency = l.totalCurrency;
        if (item.priceCents !== undefined && item.priceCents !== null) {
          const qty =
            item.quantity && Number.isFinite(item.quantity) && item.quantity > 0
              ? Math.floor(item.quantity)
              : 1;
          const added = item.priceCents * qty;
          const itemCur = (item.currency || "USD").toUpperCase();
          if (l.itemCount === 0) {
            nextTotalCents = added;
            nextTotalCurrency = itemCur;
          } else if (l.totalCurrency === itemCur && l.totalCents !== null) {
            nextTotalCents = l.totalCents + added;
          } else if (l.totalCurrency !== null && l.totalCurrency !== itemCur) {
            nextTotalCents = null;
            nextTotalCurrency = null;
          }
        }

        return {
          ...l,
          itemCount: l.itemCount + 1,
          totalCents: nextTotalCents,
          totalCurrency: nextTotalCurrency,
          previewImages: previews,
        };
      })
    );
  };

  const handleUnsave = async (slug: string, listId: string) => {
    try {
      const res = await fetch(`/api/shared/${slug}/save`, { method: "DELETE" });
      if (res.ok) {
        setSavedLists((prev) => prev.filter((l) => l.id !== listId));
        toast("Removed from saved lists", "info");
      } else {
        toast("Could not remove saved list", "error");
      }
    } catch {
      toast("Network error while removing saved list", "error");
    }
  };

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <Navbar
        user={user}
        onQuickAdd={() => {
          setPendingUrl("");
          setQuickAddOpen(true);
        }}
      />

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        {/* Welcome & Quick Paste */}
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                Welcome back, {user.displayName}
              </h1>
              <p className="mt-1 text-sm text-muted">
                Paste a link below to add it instantly, or pick a list to
                curate and share.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/tools"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-fg transition hover:bg-surface-2"
              >
                <Smartphone className="h-3.5 w-3.5 text-accent" />
                Phone Share Sheets
              </Link>
              <button
                type="button"
                onClick={() => setListModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
              >
                <Plus className="h-4 w-4" />
                New Wishlist
              </button>
            </div>
          </div>

          <PasteLinkBar
            onSubmitUrl={(raw) => {
              setPendingUrl(raw);
              setQuickAddOpen(true);
            }}
            onAddManual={() => {
              setPendingUrl("");
              setQuickAddOpen(true);
            }}
          />
        </section>

        {/* Owned Wishlists */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-fg">Your Wishlists</h2>
            <span className="text-xs font-medium text-muted">
              {ownedLists.length} {ownedLists.length === 1 ? "list" : "lists"}
            </span>
          </div>

          {ownedLists.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
              <Gift className="h-10 w-10 text-accent" />
              <h3 className="mt-3 text-base font-semibold text-fg">
                Create your first wishlist
              </h3>
              <p className="mt-1 max-w-md text-sm text-muted">
                Start collecting links from any store, organize by occasion, and
                share a surprise-safe link with friends and family.
              </p>
              <button
                type="button"
                onClick={() => setListModalOpen(true)}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg"
              >
                <Plus className="h-4 w-4" />
                Create Wishlist
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {ownedLists.map((list) => {
                const accent = getAccentMeta(list.accentColor);
                const formattedTotal = formatGroupSubtotal(
                  list.totalCents,
                  list.totalCurrency
                );
                return (
                  <article
                    key={list.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xs transition hover:shadow-md"
                  >
                    <div
                      className={`h-1.5 w-full bg-gradient-to-r ${accent.barClass}`}
                    />
                    <Link
                      href={`/lists/${list.id}`}
                      className="grid h-36 grid-cols-4 gap-1 bg-surface-2 p-2"
                    >
                      {list.previewImages.length > 0 ? (
                        [0, 1, 2, 3].map((slot) => {
                          const src = list.previewImages[slot];
                          return (
                            <div
                              key={slot}
                              className="flex items-center justify-center overflow-hidden rounded-lg bg-surface"
                            >
                              {src ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={src}
                                  alt=""
                                  loading="lazy"
                                  className="h-full w-full object-contain p-1"
                                />
                              ) : (
                                <Gift className="h-4 w-4 text-muted/30" />
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <div className="col-span-4 flex flex-col items-center justify-center gap-1 text-muted">
                          <Gift className="h-7 w-7 text-muted/50" />
                          <span className="text-xs">No items yet</span>
                        </div>
                      )}
                    </Link>

                    <div className="flex flex-1 flex-col gap-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/lists/${list.id}`} className="min-w-0 flex-1">
                          <h3 className="truncate text-base font-bold text-fg group-hover:text-accent">
                            {list.title}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${accent.badgeClass}`}
                            >
                              {getOccasionLabel(list.occasion)}
                            </span>
                            <span>
                              {list.itemCount}{" "}
                              {list.itemCount === 1 ? "item" : "items"}
                            </span>
                            {formattedTotal && (
                              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-fg">
                                {formattedTotal}
                              </span>
                            )}
                            {list.eventDate && (
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {list.eventDate}
                              </span>
                            )}
                          </div>
                        </Link>
                      </div>

                      {list.description && (
                        <p className="line-clamp-2 whitespace-pre-wrap text-xs text-muted">
                          {list.description}
                        </p>
                      )}

                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs">
                        <div className="flex items-center gap-2 text-muted">
                          {list.visibility === "public" ? (
                            <span className="inline-flex items-center gap-1">
                              <Globe className="h-3.5 w-3.5" /> Public
                            </span>
                          ) : list.visibility === "private" ? (
                            <span className="inline-flex items-center gap-1">
                              <Lock className="h-3.5 w-3.5" /> Private
                            </span>
                          ) : (
                            <span>Unlisted</span>
                          )}
                          {list.surpriseMode && (
                            <span
                              title="Surprise mode active"
                              className="inline-flex items-center gap-1 text-accent"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" /> Surprise
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShareList(list)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 font-semibold text-fg transition hover:bg-surface-2"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            Share
                          </button>
                          <Link
                            href={`/lists/${list.id}`}
                            className="rounded-lg bg-surface-2 px-2.5 py-1.5 font-semibold text-fg transition hover:bg-border/60"
                          >
                            Open
                          </Link>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Saved Live Lists */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-fg">Saved Live Lists</h2>
              <p className="text-xs text-muted">
                Wishlists shared with you by others — always synced live.
              </p>
            </div>
          </div>

          {savedLists.length === 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
              When someone shares a wishlist link (<code className="text-xs">/s/...</code>),
              click <strong>Save Live List</strong> to keep it pinned right here.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {savedLists.map((list) => {
                const accent = getAccentMeta(list.accentColor);
                const formattedTotal = formatGroupSubtotal(
                  list.totalCents,
                  list.totalCurrency
                );
                return (
                  <article
                    key={list.id}
                    className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/s/${list.shareSlug}`}
                            className="text-base font-bold text-fg hover:text-accent"
                          >
                            {list.title}
                          </Link>
                          <p className="text-xs text-muted">
                            By {list.owner?.displayName} (@{list.owner?.username})
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${accent.badgeClass}`}
                          >
                            {list.itemCount}{" "}
                            {list.itemCount === 1 ? "item" : "items"}
                          </span>
                          {formattedTotal && (
                            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-fg">
                              {formattedTotal}
                            </span>
                          )}
                        </div>
                      </div>
                      {list.description && (
                        <p className="line-clamp-2 whitespace-pre-wrap text-xs text-muted">
                          {list.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
                      <button
                        type="button"
                        onClick={() => handleUnsave(list.shareSlug, list.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-danger"
                      >
                        <BookmarkMinus className="h-3.5 w-3.5" />
                        Remove
                      </button>
                      <Link
                        href={`/s/${list.shareSlug}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
                      >
                        View Live List
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <ListFormModal
        open={listModalOpen}
        onClose={() => setListModalOpen(false)}
        onSaved={handleListSaved}
      />

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        lists={ownedLists}
        defaultListId={user.defaultListId || ownedLists[0]?.id}
        initialUrl={pendingUrl}
        onSaved={handleItemSaved}
      />

      {shareList && (
        <ShareListModal
          open={Boolean(shareList)}
          list={shareList}
          onClose={() => setShareList(null)}
          onUpdated={(updated) => {
            setShareList(updated);
            handleListSaved(updated);
          }}
        />
      )}
    </div>
  );
}
