import type { ThemeAccent, ThemeMode } from "@/lib/types";

export interface AccentPalette {
  id: ThemeAccent;
  label: string;
  swatchHex: string;
  gradStart: string;
  gradEnd: string;
  accentHex: string;
}

export const THEME_ACCENTS: AccentPalette[] = [
  {
    id: "cobalt",
    label: "Cobalt",
    swatchHex: "#2563eb",
    gradStart: "#3b82f6",
    gradEnd: "#2563eb",
    accentHex: "#2563eb",
  },
  {
    id: "teal",
    label: "Teal",
    swatchHex: "#0d9488",
    gradStart: "#14b8a6",
    gradEnd: "#0d9488",
    accentHex: "#0d9488",
  },
  {
    id: "emerald",
    label: "Emerald",
    swatchHex: "#059669",
    gradStart: "#10b981",
    gradEnd: "#059669",
    accentHex: "#059669",
  },
  {
    id: "indigo",
    label: "Indigo",
    swatchHex: "#4f46e5",
    gradStart: "#6366f1",
    gradEnd: "#4f46e5",
    accentHex: "#4f46e5",
  },
  {
    id: "amber",
    label: "Amber",
    swatchHex: "#d97706",
    gradStart: "#f59e0b",
    gradEnd: "#d97706",
    accentHex: "#d97706",
  },
  {
    id: "violet",
    label: "Violet",
    swatchHex: "#7c3aed",
    gradStart: "#8b5cf6",
    gradEnd: "#7c3aed",
    accentHex: "#7c3aed",
  },
  {
    id: "graphite",
    label: "Graphite",
    swatchHex: "#3f3f46",
    gradStart: "#52525b",
    gradEnd: "#27272a",
    accentHex: "#3f3f46",
  },
];

export const VALID_THEME_MODES = new Set<ThemeMode>(["system", "light", "dark"]);
export const VALID_THEME_ACCENTS = new Set<ThemeAccent>(
  THEME_ACCENTS.map((a) => a.id)
);

const PALETTE_BY_ID = new Map<ThemeAccent, AccentPalette>(
  THEME_ACCENTS.map((a) => [a.id, a])
);

export function isValidThemeMode(val: unknown): val is ThemeMode {
  return typeof val === "string" && VALID_THEME_MODES.has(val as ThemeMode);
}

export function isValidThemeAccent(val: unknown): val is ThemeAccent {
  return (
    typeof val === "string" && VALID_THEME_ACCENTS.has(val as ThemeAccent)
  );
}

export function getAccentPalette(accent: ThemeAccent): AccentPalette {
  return PALETTE_BY_ID.get(accent) ?? THEME_ACCENTS[0];
}

export function buildFaviconSvg(accent: ThemeAccent): string {
  const { gradStart, gradEnd, accentHex } = getAccentPalette(accent);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none"><defs><linearGradient id="bg" x1="14" y1="10" x2="114" y2="118" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="${gradStart}"/><stop offset="100%" stop-color="${gradEnd}"/></linearGradient></defs><rect x="6" y="6" width="116" height="116" rx="30" fill="url(#bg)"/><rect x="28" y="26" width="72" height="22" rx="8" fill="#ffffff" fill-opacity="0.38"/><rect x="24" y="37" width="80" height="22" rx="8" fill="#ffffff" fill-opacity="0.68"/><rect x="20" y="50" width="88" height="52" rx="11" fill="#ffffff"/><rect x="32" y="65" width="40" height="8" rx="4" fill="${accentHex}" fill-opacity="0.25"/><rect x="32" y="80" width="26" height="8" rx="4" fill="${accentHex}" fill-opacity="0.18"/><circle cx="88" cy="76" r="10" fill="${accentHex}"/><path d="M84 76.2L86.8 79L92.2 73.2" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function buildFaviconDataUri(accent: ThemeAccent): string {
  return `data:image/svg+xml,${encodeURIComponent(buildFaviconSvg(accent))}`;
}

export function applyThemeToDom(mode: ThemeMode, accent: ThemeAccent): void {
  if (typeof document === "undefined") return;

  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", mode === "system" ? "light dark" : mode);
  }

  if (accent === "cobalt") {
    delete document.documentElement.dataset.accent;
  } else {
    document.documentElement.dataset.accent = accent;
  }

  const href = buildFaviconDataUri(accent);
  const existing = document.getElementById("wishdeck-favicon");
  let linkEl: HTMLLinkElement;
  if (existing instanceof HTMLLinkElement) {
    linkEl = existing;
  } else {
    linkEl = document.createElement("link");
    linkEl.id = "wishdeck-favicon";
    linkEl.rel = "icon";
    linkEl.type = "image/svg+xml";
    document.head.appendChild(linkEl);
  }
  linkEl.href = href;

  const extraIcons = document.querySelectorAll(
    'link[rel="icon"]:not(#wishdeck-favicon), link[rel="shortcut icon"]'
  );
  extraIcons.forEach((node) => node.parentNode?.removeChild(node));
}
