import type { AccentColor, OccasionType, Visibility } from "@/lib/types";

export const OCCASIONS: Array<{ value: OccasionType; label: string }> = [
  { value: "general", label: "Everyday / General" },
  { value: "birthday", label: "Birthday" },
  { value: "holiday", label: "Holidays" },
  { value: "wedding", label: "Wedding / Registry" },
  { value: "baby", label: "Baby / Shower" },
  { value: "housewarming", label: "Housewarming" },
  { value: "anniversary", label: "Anniversary" },
];

export const ACCENT_COLORS: Array<{
  value: AccentColor;
  label: string;
  swatchClass: string;
  badgeClass: string;
  barClass: string;
}> = [
  {
    value: "cobalt",
    label: "Cobalt",
    swatchClass: "bg-blue-600",
    badgeClass: "bg-blue-500/12 text-blue-700 dark:text-blue-300",
    barClass: "from-blue-600 to-sky-500",
  },
  {
    value: "teal",
    label: "Teal",
    swatchClass: "bg-teal-600",
    badgeClass: "bg-teal-500/12 text-teal-700 dark:text-teal-300",
    barClass: "from-teal-600 to-cyan-500",
  },
  {
    value: "emerald",
    label: "Emerald",
    swatchClass: "bg-emerald-600",
    badgeClass: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    barClass: "from-emerald-600 to-teal-500",
  },
  {
    value: "indigo",
    label: "Indigo",
    swatchClass: "bg-indigo-600",
    badgeClass: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300",
    barClass: "from-indigo-600 to-blue-500",
  },
  {
    value: "amber",
    label: "Amber",
    swatchClass: "bg-amber-600",
    badgeClass: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
    barClass: "from-amber-500 to-orange-500",
  },
  {
    value: "violet",
    label: "Violet",
    swatchClass: "bg-violet-600",
    badgeClass: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
    barClass: "from-violet-600 to-purple-500",
  },
  {
    value: "slate",
    label: "Graphite",
    swatchClass: "bg-zinc-700",
    badgeClass: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300",
    barClass: "from-zinc-700 to-zinc-500",
  },
];

export const VISIBILITIES: Array<{
  value: Visibility;
  label: string;
  description: string;
}> = [
  {
    value: "unlisted",
    label: "Unlisted (Anyone with link)",
    description:
      "Hidden from your public profile, accessible via your secret share link.",
  },
  {
    value: "public",
    label: "Public",
    description: "Shown on your profile page and accessible via share link.",
  },
  {
    value: "private",
    label: "Private (Only you)",
    description: "Disabled for others; share link will not open for anyone else.",
  },
];

export function getAccentMeta(accent: AccentColor) {
  return ACCENT_COLORS.find((a) => a.value === accent) ?? ACCENT_COLORS[0];
}

export function getOccasionLabel(occasion: OccasionType): string {
  return OCCASIONS.find((o) => o.value === occasion)?.label ?? "Wishlist";
}
