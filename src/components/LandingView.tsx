import Link from "next/link";
import {
  BookmarkCheck,
  Gift,
  Link2,
  MoonStar,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";

interface LandingViewProps {
  oidcEnabled: boolean;
  oidcProviderName: string | null;
}

export function LandingView({
  oidcEnabled,
  oidcProviderName,
}: LandingViewProps) {
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <Navbar user={null} />

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
        {/* Hero */}
        <section className="mx-auto max-w-3xl text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-muted shadow-xs">
            <Sparkles className="h-3.5 w-3.5 text-accent" />
            Zero ads · Zero tracking · Self-hosted &amp; fast
          </div>

          <h1 className="text-4xl font-extrabold tracking-tight text-fg sm:text-5xl">
            Clean wishlists from{" "}
            <span className="text-accent">any store on the web</span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            Save links from Amazon, Etsy, Target, Steam, or anywhere else into
            one distraction-free list with product images, prices, and direct
            deep links. Share with family and friends without spoiling your own
            surprises.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-2xl bg-accent px-6 py-3.5 text-sm font-semibold text-accent-fg shadow-md transition hover:bg-accent-hover"
            >
              <Gift className="h-4 w-4" />
              Create Your Wishlist
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-2xl border border-border bg-surface px-6 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2"
            >
              Sign In
            </Link>
            {oidcEnabled && (
              <a
                href="/api/auth/oidc/login"
                className="inline-flex items-center gap-2 rounded-2xl border border-border bg-surface-2 px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2/80"
              >
                Continue with {oidcProviderName || "SSO"}
              </a>
            )}
          </div>
        </section>

        {/* Feature Grid */}
        <section className="mt-16 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Link2 className="h-5 w-5" />
            </span>
            <h2 className="text-base font-bold text-fg">
              Paste Any Link, Instant Preview
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Drop in a product URL to automatically extract the title, image,
              price, and store name — with a direct deep link back to the item.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-purchased-soft text-purchased">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <h2 className="text-base font-bold text-fg">
              Duplicate-Free Surprise Mode
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Gift givers can reserve or mark items as purchased so nobody buys
              the same gift twice — while keeping every claim hidden from the
              list creator.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-reserved-soft text-reserved">
              <Smartphone className="h-5 w-5" />
            </span>
            <h2 className="text-base font-bold text-fg">
              Apple &amp; Android Share Sheets
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Install as a PWA on Android for native Web Share Target support,
              or add our guided Apple Shortcut for 1-tap iPhone sharing from any
              app.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-fg">
              <BookmarkCheck className="h-5 w-5" />
            </span>
            <h2 className="text-base font-bold text-fg">
              Share &amp; Save Live Lists
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Share a secret link or QR code. Loved ones can browse as guests or
              save live lists directly to their own dashboard to check back any
              time.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-fg">
              <MoonStar className="h-5 w-5" />
            </span>
            <h2 className="text-base font-bold text-fg">
              Adaptive Light &amp; Dark Mode
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Follows your device theme automatically with zero flash, or pin
              Light or Dark mode in one click.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-fg">
              <Gift className="h-5 w-5" />
            </span>
            <h2 className="text-base font-bold text-fg">
              Built Without the Bloat
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              No social feeds, spammy emails, or forced affiliate redirects.
              Multi-user accounts, clean cards, and fast navigation.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
