"use client";

import { useId } from "react";
import { useTheme } from "@/components/ThemeProvider";
import { getAccentPalette } from "@/lib/theme";

interface WishdeckLogoProps {
  className?: string;
}

export function WishdeckLogo({ className = "h-8 w-8" }: WishdeckLogoProps) {
  const { accent } = useTheme();
  const { gradStart, gradEnd, accentHex } = getAccentPalette(accent);
  const gradId = useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="14"
          y1="10"
          x2="114"
          y2="118"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={gradStart} />
          <stop offset="100%" stopColor={gradEnd} />
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="116" height="116" rx="30" fill={`url(#${gradId})`} />
      <rect
        x="28"
        y="26"
        width="72"
        height="22"
        rx="8"
        fill="#ffffff"
        fillOpacity="0.38"
      />
      <rect
        x="24"
        y="37"
        width="80"
        height="22"
        rx="8"
        fill="#ffffff"
        fillOpacity="0.68"
      />
      <rect x="20" y="50" width="88" height="52" rx="11" fill="#ffffff" />
      <rect
        x="32"
        y="65"
        width="40"
        height="8"
        rx="4"
        fill={accentHex}
        fillOpacity="0.25"
      />
      <rect
        x="32"
        y="80"
        width="26"
        height="8"
        rx="4"
        fill={accentHex}
        fillOpacity="0.18"
      />
      <circle cx="88" cy="76" r="10" fill={accentHex} />
      <path
        d="M84 76.2L86.8 79L92.2 73.2"
        stroke="#ffffff"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
