"use client";

import type { CSSProperties } from "react";
import { LayoutGrid, Square } from "lucide-react";

export const GRID_CARD_SIZE_MIN = 180;
export const GRID_CARD_SIZE_MAX = 420;
export const GRID_CARD_SIZE_STEP = 20;
export const GRID_CARD_SIZE_DEFAULT = 280;
export const GRID_CARD_SIZE_STORAGE_KEY = "wishdeck-grid-card-size";

export function clampGridCardSize(value: number): number {
  if (!Number.isFinite(value)) return GRID_CARD_SIZE_DEFAULT;
  const clamped = Math.min(
    GRID_CARD_SIZE_MAX,
    Math.max(GRID_CARD_SIZE_MIN, value)
  );
  return (
    Math.round(clamped / GRID_CARD_SIZE_STEP) * GRID_CARD_SIZE_STEP
  );
}

function getGridSizeLabel(size: number): string {
  if (size <= 200) return "Compact";
  if (size <= 240) return "Cozy";
  if (size <= 300) return "Standard";
  if (size <= 360) return "Large";
  return "Extra Large";
}

interface GridSizeSliderProps {
  value: number;
  onChange: (nextSize: number) => void;
}

export function GridSizeSlider({ value, onChange }: GridSizeSliderProps) {
  const clamped = clampGridCardSize(value);
  const label = getGridSizeLabel(clamped);

  const sliderStyle = {
    "--attr-min": GRID_CARD_SIZE_MIN,
    "--attr-max": GRID_CARD_SIZE_MAX,
    "--control-value": clamped,
  } as CSSProperties;

  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-0.5"
      title={`Grid card size: ${label} (${clamped}px)`}
    >
      <LayoutGrid
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0 text-muted"
      />
      <div className="-my-1 w-20 sm:w-24">
        <input
          type="range"
          min={GRID_CARD_SIZE_MIN}
          max={GRID_CARD_SIZE_MAX}
          step={GRID_CARD_SIZE_STEP}
          value={clamped}
          style={sliderStyle}
          aria-label="Grid card size"
          aria-valuetext={`${label} (${clamped}px)`}
          onChange={(e) =>
            onChange(clampGridCardSize(Number(e.target.value)))
          }
          className="grid-size-slider"
        />
      </div>
      <Square
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0 text-muted"
      />
    </div>
  );
}
