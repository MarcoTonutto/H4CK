/**
 * Amarket — collectible cards album, packs, and player card trade.
 * Numbers from the approved collectibles proposal (Marco).
 */

import { MARKET_LISTING_TTL_DAYS, bigBlackMarketFee } from "./market.js";

export const AMARKET_APP_ID = "amarket" as const;

/** Series completion prizes (once per account per series) */
export const AMARKET_SERIES_PRIZE_COMMON = 10_000;
export const AMARKET_SERIES_PRIZE_UNCOMMON = 50_000;
export const AMARKET_SERIES_PRIZE_RARE = 100_000;

export type AmarketSeriesRarity = "common" | "uncommon" | "rare";

export function amarketSeriesPrize(rarity: AmarketSeriesRarity): number {
  if (rarity === "common") return AMARKET_SERIES_PRIZE_COMMON;
  if (rarity === "uncommon") return AMARKET_SERIES_PRIZE_UNCOMMON;
  return AMARKET_SERIES_PRIZE_RARE;
}

/** Login drop rarity table (series rarity weights) */
export const AMARKET_LOGIN_RARITY_WEIGHTS = {
  common: 70,
  uncommon: 25,
  rare: 5,
} as const;

/** Manual steal/scam drop chance when the job succeeds */
export const AMARKET_STEAL_DROP_CHANCE = 0.1;
export const AMARKET_SCAM_DROP_CHANCE = 0.08;

/** Activity drop rarity table */
export const AMARKET_ACTIVITY_RARITY_WEIGHTS = {
  common: 50,
  uncommon: 35,
  rare: 15,
} as const;

export type AmarketPackKind = "standard" | "premium";

export const AMARKET_STANDARD_PACK_PRICE = 3_000;
export const AMARKET_STANDARD_PACK_CARDS = 3;
export const AMARKET_STANDARD_PACK_DAILY_LIMIT = 10;
export const AMARKET_STANDARD_PACK_RARITY_WEIGHTS = {
  common: 60,
  uncommon: 30,
  rare: 10,
} as const;

export const AMARKET_PREMIUM_PACK_PRICE = 8_000;
export const AMARKET_PREMIUM_PACK_CARDS = 5;
export const AMARKET_PREMIUM_PACK_DAILY_LIMIT = 3;
export const AMARKET_PREMIUM_PACK_RARITY_WEIGHTS = {
  common: 40,
  uncommon: 40,
  rare: 20,
} as const;

/** Suggested price: median of last N sales; floor when fewer than M sales */
export const AMARKET_SUGGESTED_SALES_WINDOW = 20;
export const AMARKET_SUGGESTED_MIN_SALES = 5;
export const AMARKET_SUGGESTED_FLOOR_COMMON = 400;
export const AMARKET_SUGGESTED_FLOOR_UNCOMMON = 2_000;
export const AMARKET_SUGGESTED_FLOOR_RARE = 8_000;

/** Same fee rate and listing lifetime as BigBlackMarket data trade */
export const AMARKET_CARD_LISTING_TTL_DAYS = MARKET_LISTING_TTL_DAYS;

export function amarketCardFee(price: number): number {
  return bigBlackMarketFee(price);
}

export function amarketCardBuyerTotal(price: number): number {
  const p = Math.max(0, Math.floor(price));
  return p + amarketCardFee(p);
}

export function amarketCardSellerPayout(price: number): number {
  const p = Math.max(0, Math.floor(price));
  return p - amarketCardFee(p);
}

export function amarketSuggestedFloor(rarity: AmarketSeriesRarity): number {
  if (rarity === "common") return AMARKET_SUGGESTED_FLOOR_COMMON;
  if (rarity === "uncommon") return AMARKET_SUGGESTED_FLOOR_UNCOMMON;
  return AMARKET_SUGGESTED_FLOOR_RARE;
}

/** Median of a non-empty sorted copy of values */
export function amarketMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return Math.floor((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export interface AmarketCardDef {
  id: string;
  seriesId: string;
  index: number;
  name: string;
  /** Public web path under /amarket/cards/ */
  imagePath: string;
}

export interface AmarketSeriesDef {
  id: string;
  name: string;
  rarity: AmarketSeriesRarity;
  cards: AmarketCardDef[];
}

function card(
  seriesId: string,
  serieFolder: string,
  index: number,
  fileSlug: string,
  name: string,
): AmarketCardDef {
  const id = `${seriesId}-${String(index).padStart(2, "0")}`;
  return {
    id,
    seriesId,
    index,
    name,
    imagePath: `/amarket/cards/${serieFolder}/${String(index).padStart(2, "0")}-${fileSlug}.webp`,
  };
}

function series(
  id: string,
  name: string,
  rarity: AmarketSeriesRarity,
  serieFolder: string,
  entries: Array<[string, string]>,
): AmarketSeriesDef {
  return {
    id,
    name,
    rarity,
    cards: entries.map(([slug, cardName], i) =>
      card(id, serieFolder, i + 1, slug, cardName),
    ),
  };
}

/** Catalog: 5 series × 10 cards (rarity is per series) */
export const AMARKET_SERIES: readonly AmarketSeriesDef[] = [
  series("messy-kitchen-kids", "Messy Kitchen Kids", "common", "serie-1", [
    ["grease-gus", "Grease Gus"],
    ["burnt-toast-tina", "Burnt Toast Tina"],
    ["sink-sludge-sam", "Sink Sludge Sam"],
    ["spatula-spike", "Spatula Spike"],
    ["moldy-mayo-marge", "Moldy Mayo Marge"],
    ["crumb-crusher-carl", "Crumb Crusher Carl"],
    ["sticky-spoon-sue", "Sticky Spoon Sue"],
    ["pickle-pete", "Pickle Pete"],
    ["dishrag-dolly", "Dishrag Dolly"],
    ["fridge-fungus-fred", "Fridge Fungus Fred"],
  ]),
  series("laundry-lemons", "Laundry Lemons", "common", "serie-2", [
    ["stinky-sock-sid", "Stinky Sock Sid"],
    ["lint-larry", "Lint Larry"],
    ["washer-wally", "Washer Wally"],
    ["dryer-dust-dana", "Dryer Dust Dana"],
    ["hamper-harry", "Hamper Harry"],
    ["soap-scum-sally", "Soap Scum Sally"],
    ["lost-button-betty", "Lost Button Betty"],
    ["wrinkle-rex", "Wrinkle Rex"],
    ["bleach-blob-bob", "Bleach Blob Bob"],
    ["tangled-tee-tim", "Tangled Tee Tim"],
  ]),
  series("bathroom-bandits", "Bathroom Bandits", "uncommon", "serie-3", [
    ["toothpaste-tom", "Toothpaste Tom"],
    ["drain-drip-dan", "Drain Drip Dan"],
    ["bubbly-brenda", "Bubbly Brenda"],
    ["hairball-hank", "Hairball Hank"],
    ["paper-roll-tony", "Paper Roll Tony"],
    ["rubber-duck-rex", "Rubber Duck Rex"],
    ["mirror-mist-mike", "Mirror Mist Mike"],
    ["plunger-pete", "Plunger Pete"],
    ["shower-scum-sheila", "Shower Scum Sheila"],
    ["clogged-clyde", "Clogged Clyde"],
  ]),
  series("yard-yardbirds", "Yard Yardbirds", "uncommon", "serie-4", [
    ["wormy-wendy", "Wormy Wendy"],
    ["compost-carl", "Compost Carl"],
    ["mudpie-max", "Mudpie Max"],
    ["slug-sammy", "Slug Sammy"],
    ["puddle-paula", "Puddle Paula"],
    ["rake-rick", "Rake Rick"],
    ["weed-wally", "Weed Wally"],
    ["bird-poop-bill", "Bird Poop Bill"],
    ["leaf-litter-liz", "Leaf Litter Liz"],
    ["gnome-gunk", "Gnome Gunk"],
  ]),
  series("royal-gravy-court", "Royal Gravy Court", "rare", "serie-5", [
    ["duke-drool", "Duke Drool"],
    ["count-clotted-cream", "Count Clotted Cream"],
    ["baron-burnt-butter", "Baron Burnt Butter"],
    ["princess-pudding", "Princess Pudding"],
    ["king-ketchup", "King Ketchup"],
    ["queen-quiche", "Queen Quiche"],
    ["lord-leftover", "Lord Leftover"],
    ["duchess-dough", "Duchess Dough"],
    ["sir-sauce-splash", "Sir Sauce Splash"],
    ["marquis-mustard", "Marquis Mustard"],
  ]),
];

export const AMARKET_CARDS_BY_ID: ReadonlyMap<string, AmarketCardDef> = new Map(
  AMARKET_SERIES.flatMap((s) => s.cards.map((c) => [c.id, c] as const)),
);

export const AMARKET_SERIES_BY_ID: ReadonlyMap<string, AmarketSeriesDef> =
  new Map(AMARKET_SERIES.map((s) => [s.id, s]));

export function amarketSeriesIdsForRarity(
  rarity: AmarketSeriesRarity,
): string[] {
  return AMARKET_SERIES.filter((s) => s.rarity === rarity).map((s) => s.id);
}

export type AmarketAuditKind =
  | "login_grant"
  | "steal_drop"
  | "scam_drop"
  | "pack_open"
  | "series_prize"
  | "listing_create"
  | "listing_buy"
  | "listing_cancel"
  | "listing_expire"
  | "bounty_create"
  | "bounty_fill"
  | "bounty_cancel"
  | "bounty_expire";

export type AmarketListingStatus =
  | "active"
  | "sold"
  | "expired"
  | "cancelled";

export type AmarketBountyStatus =
  | "active"
  | "filled"
  | "expired"
  | "cancelled";

export interface AmarketCardHoldingView {
  cardId: string;
  qty: number;
  listedQty: number;
  /** qty - listedQty */
  availableQty: number;
}

export interface AmarketSeriesProgressView {
  seriesId: string;
  name: string;
  rarity: AmarketSeriesRarity;
  prize: number;
  ownedUnique: number;
  totalCards: number;
  complete: boolean;
  prizeClaimed: boolean;
  cards: Array<{
    cardId: string;
    name: string;
    imagePath: string;
    index: number;
    qty: number;
    listedQty: number;
    availableQty: number;
    owned: boolean;
  }>;
}

export interface AmarketListingView {
  id: string;
  sellerAccountId: string;
  sellerNick: string;
  cardId: string;
  cardName: string;
  seriesId: string;
  rarity: AmarketSeriesRarity;
  imagePath: string;
  qty: number;
  /** Total list price for the whole qty */
  price: number;
  status: AmarketListingStatus;
  createdAt: string;
  expiresAt: string;
  mine: boolean;
}

export interface AmarketBountyView {
  id: string;
  posterAccountId: string;
  posterNick: string;
  cardId: string;
  cardName: string;
  seriesId: string;
  rarity: AmarketSeriesRarity;
  imagePath: string;
  qty: number;
  price: number;
  status: AmarketBountyStatus;
  createdAt: string;
  expiresAt: string;
  mine: boolean;
  viewerOwnedQty: number;
}

export interface AmarketSuggestedPrice {
  cardId: string;
  /** Median of recent sales, or rarity floor */
  suggested: number;
  source: "median" | "floor";
  sampleSize: number;
}

export interface AmarketPackInfo {
  kind: AmarketPackKind;
  price: number;
  cardCount: number;
  dailyLimit: number;
  openedToday: number;
  remainingToday: number;
}

export interface AmarketStatusResponse {
  gameDayUtc: string;
  loginCardGrantedToday: boolean;
  series: AmarketSeriesProgressView[];
  packs: AmarketPackInfo[];
  listings: AmarketListingView[];
  bounties: AmarketBountyView[];
  suggestedPrices: AmarketSuggestedPrice[];
  money: number;
}

export interface AmarketOpenPackRequest {
  kind: AmarketPackKind;
}

export interface AmarketOpenPackResponse {
  cards: Array<{ cardId: string; name: string; imagePath: string; seriesId: string; rarity: AmarketSeriesRarity }>;
  seriesPrizes: Array<{ seriesId: string; amount: number }>;
  money: number;
  status: AmarketStatusResponse;
}

export interface AmarketCreateListingRequest {
  cardId: string;
  qty: number;
  /** Total list price for qty */
  price: number;
}

export interface AmarketCancelListingRequest {
  listingId: string;
}

export interface AmarketBuyListingRequest {
  listingId: string;
}

export interface AmarketCreateBountyRequest {
  cardId: string;
  qty: number;
  price: number;
}

export interface AmarketCancelBountyRequest {
  bountyId: string;
}

export interface AmarketFillBountyRequest {
  bountyId: string;
}
