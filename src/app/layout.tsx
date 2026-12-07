import type { Metadata, Viewport } from "next";
import { SwRegister } from "@/components/SwRegister";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToastProvider } from "@/components/ToastProvider";
import { getCurrentUser } from "@/lib/auth";
import { buildFaviconDataUri, THEME_ACCENTS } from "@/lib/theme";
import type { ThemeAccent, ThemeMode } from "@/lib/types";
import "./globals.css";

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Wishdeck";

export const metadata: Metadata = {
  title: {
    default: `${appName} — Bloat-Free Shared Wishlists`,
    template: `%s | ${appName}`,
  },
  description:
    "Aggregate links from any store into clean wishlists with images, deep links, surprise-safe gift claiming, and native Apple & Android sharing.",
  icons: {
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: {
    capable: true,
    title: appName,
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1115" },
  ],
};

const ACCENT_SVG_COLORS = THEME_ACCENTS.reduce<
  Record<string, [string, string, string]>
>((acc, item) => {
  acc[item.id] = [item.gradStart, item.gradEnd, item.accentHex];
  return acc;
}, {});

const GUEST_FOUC_SCRIPT = `try{var s=localStorage.getItem("color-scheme");if(s==="light"||s==="dark"){document.querySelector('meta[name="color-scheme"]').content=s;}var a=localStorage.getItem("wishdeck-accent");var m=${JSON.stringify(ACCENT_SVG_COLORS)};var p=a&&Object.prototype.hasOwnProperty.call(m,a)?m[a]:null;if(p){document.documentElement.dataset.accent=a;var fl=document.getElementById("wishdeck-favicon");if(fl){fl.href="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none"><defs><linearGradient id="bg" x1="14" y1="10" x2="114" y2="118" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="'+p[0]+'"/><stop offset="100%" stop-color="'+p[1]+'"/></linearGradient></defs><rect x="6" y="6" width="116" height="116" rx="30" fill="url(#bg)"/><rect x="28" y="26" width="72" height="22" rx="8" fill="#ffffff" fill-opacity="0.38"/><rect x="24" y="37" width="80" height="22" rx="8" fill="#ffffff" fill-opacity="0.68"/><rect x="20" y="50" width="88" height="52" rx="11" fill="#ffffff"/><rect x="32" y="65" width="40" height="8" rx="4" fill="'+p[2]+'" fill-opacity="0.25"/><rect x="32" y="80" width="26" height="8" rx="4" fill="'+p[2]+'" fill-opacity="0.18"/><circle cx="88" cy="76" r="10" fill="'+p[2]+'"/><path d="M84 76.2L86.8 79L92.2 73.2" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>');}}}catch(e){}`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let user = null;
  try {
    user = await getCurrentUser();
  } catch {
    user = null;
  }

  const initialMode: ThemeMode = user?.themeMode ?? "system";
  const initialAccent: ThemeAccent = user?.themeAccent ?? "cobalt";
  const initialColorScheme =
    initialMode === "system" ? "light dark" : initialMode;

  return (
    <html
      lang="en"
      data-accent={initialAccent === "cobalt" ? undefined : initialAccent}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content={initialColorScheme} />
        <link
          id="wishdeck-favicon"
          rel="icon"
          type="image/svg+xml"
          href={buildFaviconDataUri(initialAccent)}
        />
        {!user && (
          <script dangerouslySetInnerHTML={{ __html: GUEST_FOUC_SCRIPT }} />
        )}
      </head>
      <body className="min-h-dvh bg-bg text-fg font-sans selection:bg-accent-soft selection:text-fg">
        <SwRegister />
        <ToastProvider>
          <ThemeProvider
            initialMode={initialMode}
            initialAccent={initialAccent}
            isAuthenticated={Boolean(user)}
          >
            {children}
          </ThemeProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
