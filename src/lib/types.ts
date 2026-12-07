export type OccasionType =
  | "general"
  | "birthday"
  | "holiday"
  | "wedding"
  | "baby"
  | "housewarming"
  | "anniversary";

export type ThemeMode = "system" | "light" | "dark";

export type ThemeAccent =
  | "cobalt"
  | "teal"
  | "emerald"
  | "indigo"
  | "amber"
  | "violet"
  | "graphite";

export type AccentColor =
  | "cobalt"
  | "teal"
  | "emerald"
  | "indigo"
  | "amber"
  | "violet"
  | "slate";

export type Visibility = "unlisted" | "public" | "private";

export type ItemPriority = "normal" | "must_have" | "low";

export type PriorityMode = "tiers" | "numerical";

export type SharedViewPreference = "none" | "priority" | "shop";

export type ClaimStatus = "reserved" | "purchased";

export type ItemClaimStatus =
  | "available"
  | "partial"
  | "reserved"
  | "purchased";

export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: "admin" | "user";
  authProvider: "local" | "oidc";
  oidcSub: string | null;
  defaultListId: string | null;
  quickAddAuto: boolean;
  themeMode: ThemeMode;
  themeAccent: ThemeAccent;
  createdAt: string;
  updatedAt: string;
}

export type QuickAddTargetReason =
  | "explicit"
  | "default"
  | "only"
  | "recent"
  | "created";

export interface QuickAddTarget {
  id: string;
  title: string;
  reason: QuickAddTargetReason;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
}

export interface Wishlist {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  occasion: OccasionType;
  eventDate: string | null;
  accentColor: AccentColor;
  visibility: Visibility;
  shareSlug: string;
  surpriseMode: boolean;
  allowGuestClaims: boolean;
  priorityMode: PriorityMode;
  sharedViewPreference: SharedViewPreference;
  createdAt: string;
  updatedAt: string;
}

export interface ListOption {
  id: string;
  title: string;
  priorityMode: PriorityMode;
}

export interface WishlistSummary extends Wishlist {
  itemCount: number;
  totalCents: number | null;
  totalCurrency: string | null;
  previewImages: string[];
  owner?: PublicUser;
  savedAt?: string;
}

export interface WishlistItem {
  id: string;
  listId: string;
  title: string;
  url: string;
  imageUrl: string;
  priceText: string;
  priceCents: number | null;
  currency: string;
  storeName: string;
  notes: string;
  quantity: number;
  priority: ItemPriority;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ItemClaimView {
  id: string;
  claimerName: string;
  status: ClaimStatus;
  quantity: number;
  note: string;
  isMine: boolean;
  createdAt: string;
}

export interface ClaimSummary {
  totalClaimed: number;
  reservedCount: number;
  purchasedCount: number;
  remaining: number;
  status: ItemClaimStatus;
  claims: ItemClaimView[];
}

export interface SerializedItem extends WishlistItem {
  claimSummary: ClaimSummary | null;
}

export interface SerializedListPayload {
  list: Wishlist;
  owner: PublicUser;
  isOwner: boolean;
  isSaved: boolean;
  claimsHidden: boolean;
  items: SerializedItem[];
}

export interface ScrapedMetadata {
  url: string;
  title: string;
  imageUrl: string;
  imageCandidates: string[];
  priceText: string;
  priceCents: number | null;
  currency: string;
  storeName: string;
  partial: boolean;
}

export interface ApiTokenSummary {
  id: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}
