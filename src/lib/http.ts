import { NextResponse } from "next/server";
import { SsrfBlockedError } from "@/lib/ssrf";
import type {
  AccentColor,
  ItemPriority,
  OccasionType,
  PriorityMode,
  SharedViewPreference,
  Visibility,
} from "@/lib/types";
import { DomainError } from "@/lib/wishlist-service";

export const VALID_OCCASIONS = new Set<OccasionType>([
  "general",
  "birthday",
  "holiday",
  "wedding",
  "baby",
  "housewarming",
  "anniversary",
]);

export const VALID_ACCENTS = new Set<AccentColor>([
  "cobalt",
  "teal",
  "emerald",
  "indigo",
  "amber",
  "violet",
  "slate",
]);

export const VALID_VISIBILITIES = new Set<Visibility>([
  "unlisted",
  "public",
  "private",
]);

export const VALID_PRIORITIES = new Set<ItemPriority>([
  "normal",
  "must_have",
  "low",
]);

export const VALID_PRIORITY_MODES = new Set<PriorityMode>([
  "tiers",
  "numerical",
]);

export const VALID_SHARED_VIEW_PREFERENCES = new Set<SharedViewPreference>([
  "none",
  "priority",
  "shop",
]);

export const MAX_PRICE_CENTS = 1_000_000_000;

export function optString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export function parseBoundedCents(v: unknown): number | null {
  if (
    typeof v !== "number" ||
    !Number.isFinite(v) ||
    v < 0 ||
    v > MAX_PRICE_CENTS
  ) {
    return null;
  }
  const rounded = Math.round(v);
  return rounded <= MAX_PRICE_CENTS ? rounded : null;
}

export function noStoreJson(data: unknown, init?: ResponseInit): NextResponse {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Vary", "Cookie");
  return NextResponse.json(data, { ...init, headers });
}

export function jsonError(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof DomainError) {
    return jsonError(err.message, err.status);
  }
  if (err instanceof SsrfBlockedError) {
    return jsonError(err.message, 400);
  }
  if (err instanceof SyntaxError) {
    return jsonError("Invalid JSON request body", 400);
  }
  console.error("Unhandled API error:", err);
  return jsonError("Internal server error", 500);
}

export function sanitizeExternalUrl(raw: string | undefined | null): string {
  const trimmed = (optString(raw) || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export function sanitizeImageUrlInput(raw: string | undefined | null): string {
  const trimmed = (optString(raw) || "").trim();
  if (!trimmed) return "";
  if (
    /^\/api\/images\/[a-f0-9]{32}\.(?:jpg|jpeg|png|webp|gif|avif)$/.test(
      trimmed
    )
  ) {
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

const MAX_RATE_BUCKETS = 10_000;
const RATE_SWEEP_INTERVAL_MS = 60_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
let lastRateSweepMs = 0;

function sweepRateBuckets(now: number): void {
  if (
    now - lastRateSweepMs >= RATE_SWEEP_INTERVAL_MS ||
    rateBuckets.size >= MAX_RATE_BUCKETS
  ) {
    lastRateSweepMs = now;
    for (const [k, v] of rateBuckets) {
      if (v.resetAt <= now) {
        rateBuckets.delete(k);
      }
    }
  }
  while (rateBuckets.size >= MAX_RATE_BUCKETS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    rateBuckets.delete(oldestKey);
  }
}

export function checkRateLimit(
  key: string,
  limit = 30,
  windowMs = 60_000
): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (entry && entry.resetAt > now) {
    if (entry.count >= limit) {
      return false;
    }
    entry.count += 1;
    if (now - lastRateSweepMs >= RATE_SWEEP_INTERVAL_MS) {
      sweepRateBuckets(now);
    }
    return true;
  }

  if (entry) {
    rateBuckets.delete(key);
  }
  sweepRateBuckets(now);
  rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
  return true;
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

export function parsePositiveInt(
  value: unknown,
  fallback: number,
  max = 99
): number | null {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 1 &&
    value <= max
  ) {
    return Math.floor(value);
  }
  return null;
}
