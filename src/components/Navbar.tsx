"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  LogOut,
  Plus,
  Settings,
  Share2,
  User as UserIcon,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { ThemeToggle } from "@/components/ThemeToggle";
import { WishdeckLogo } from "@/components/WishdeckLogo";
import type { User } from "@/lib/types";

interface NavbarProps {
  user: User | null;
  onQuickAdd?: () => void;
}

export function Navbar({ user, onQuickAdd }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resetGuestTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    if (typeof caches !== "undefined") {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith("wishdeck-"))
            .map((k) => caches.delete(k))
        );
      } catch {
        // Ignore cache cleanup errors
      }
    }
    resetGuestTheme();
    setMenuOpen(false);
    router.push("/");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-fg"
          >
            <WishdeckLogo className="h-8 w-8 shrink-0 drop-shadow-xs" />
            <span>Wishdeck</span>
          </Link>

          {user && (
            <nav
              aria-label="Primary"
              className="hidden items-center gap-1 sm:flex"
            >
              <Link
                href="/"
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  pathname === "/"
                    ? "bg-surface-2 text-fg"
                    : "text-muted hover:bg-surface-2/60 hover:text-fg"
                }`}
              >
                My Lists
              </Link>
              <Link
                href="/tools"
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  pathname === "/tools"
                    ? "bg-surface-2 text-fg"
                    : "text-muted hover:bg-surface-2/60 hover:text-fg"
                }`}
              >
                Share Tools
              </Link>
              <Link
                href="/settings"
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  pathname === "/settings"
                    ? "bg-surface-2 text-fg"
                    : "text-muted hover:bg-surface-2/60 hover:text-fg"
                }`}
              >
                Settings
              </Link>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2">
          {user &&
            (onQuickAdd ? (
              <button
                type="button"
                onClick={onQuickAdd}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden xs:inline sm:inline">Add Item</span>
              </button>
            ) : (
              <Link
                href="/share"
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Add Link</span>
              </Link>
            ))}

          <ThemeToggle />

          {user ? (
            <div ref={menuRef} className="relative z-50">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-sm font-medium text-fg transition hover:bg-surface-2/70"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
                  {user.displayName.charAt(0).toUpperCase()}
                </span>
                <span className="hidden max-w-[120px] truncate md:inline">
                  {user.displayName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-muted" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-56 rounded-2xl border border-border bg-surface p-1.5 shadow-xl"
                >
                  <div className="border-b border-border px-3 py-2">
                    <p className="truncate text-sm font-semibold text-fg">
                      {user.displayName}
                    </p>
                    <p className="truncate text-xs text-muted">
                      @{user.username}
                    </p>
                  </div>
                  <div className="py-1">
                    <Link
                      href={`/u/${user.username}`}
                      onClick={() => setMenuOpen(false)}
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-fg transition hover:bg-surface-2"
                    >
                      <UserIcon className="h-4 w-4 text-muted" />
                      Public Profile
                    </Link>
                    <Link
                      href="/tools"
                      onClick={() => setMenuOpen(false)}
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-fg transition hover:bg-surface-2"
                    >
                      <Share2 className="h-4 w-4 text-muted" />
                      Share Sheet &amp; Tools
                    </Link>
                    <Link
                      href="/settings"
                      onClick={() => setMenuOpen(false)}
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-fg transition hover:bg-surface-2"
                    >
                      <Settings className="h-4 w-4 text-muted" />
                      Settings
                    </Link>
                  </div>
                  <div className="border-t border-border pt-1">
                    <button
                      type="button"
                      onClick={handleLogout}
                      role="menuitem"
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-danger transition hover:bg-danger-soft"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-medium text-fg transition hover:bg-surface-2"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
