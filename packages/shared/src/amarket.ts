/**
 * Amarket: collectible cards, inventory Binder, and player card trade.
 * Numbers from Marco (inventory, set prizes, play drops).
 */

import { MARKET_LISTING_TTL_DAYS, bigBlackMarketFee } from "./market.js";
import {
  SERVER_COMPONENT_KINDS,
  serverComponentMaxLevel,
} from "./server-components.js";
import { VIRUS_TYPE_IDS, virusCreateDays, type VirusTypeId } from "./virus.js";
import {
  VANITY_ULTRA_CARDS_BY_ID,
  type VanityUltraCardDef,
} from "./vanity.js";

export const AMARKET_APP_ID = "amarket" as const;

/** Shared card-back art (card flip and pack opening) */
export const AMARKET_CARD_BACK_PATH = "/amarket/cards/back.webp";

/** Set completion prizes. Paid each time the set is completed; cards then burn one copy. */
export const AMARKET_SERIES_PRIZE_COMMON = 100_000;
export const AMARKET_SERIES_PRIZE_UNCOMMON = 500_000;
export const AMARKET_SERIES_PRIZE_RARE = 1_000_000;

export type AmarketSeriesRarity = "common" | "uncommon" | "rare";
/** Series cards plus the five ultra rare vanity cards. */
export type AmarketCardRarity = AmarketSeriesRarity | "ultra";

export function amarketSeriesPrize(rarity: AmarketCardRarity): number {
  if (rarity === "common") return AMARKET_SERIES_PRIZE_COMMON;
  if (rarity === "uncommon") return AMARKET_SERIES_PRIZE_UNCOMMON;
  if (rarity === "ultra") return 0;
  return AMARKET_SERIES_PRIZE_RARE;
}

/** Chance to receive a card after a qualifying play action: 1 in 50. */
export const AMARKET_PLAY_DROP_ONE_IN = 50;
export const AMARKET_PLAY_DROP_CHANCE = 1 / AMARKET_PLAY_DROP_ONE_IN;

/** Play drop rarity table: common 60% / uncommon 35% / rare 5%. */
export const AMARKET_PLAY_RARITY_WEIGHTS = {
  common: 60,
  uncommon: 35,
  rare: 5,
} as const;

export type AmarketPackKind = "standard" | "premium";

export const AMARKET_STANDARD_PACK_PRICE = 2_000;
export const AMARKET_STANDARD_PACK_CARDS = 3;
export const AMARKET_STANDARD_PACK_DAILY_LIMIT = 10;
/** Percent weights (sum 100): common 68% / uncommon 27% / rare 5%. */
export const AMARKET_STANDARD_PACK_RARITY_WEIGHTS = {
  common: 68,
  uncommon: 27,
  rare: 5,
} as const;

export const AMARKET_PREMIUM_PACK_PRICE = 5_000;
export const AMARKET_PREMIUM_PACK_CARDS = 5;
export const AMARKET_PREMIUM_PACK_DAILY_LIMIT = 3;
/** Percent weights (sum 100): common 50% / uncommon 40% / rare 10%. */
export const AMARKET_PREMIUM_PACK_RARITY_WEIGHTS = {
  common: 50,
  uncommon: 40,
  rare: 10,
} as const;

export function amarketPackRarityWeights(kind: AmarketPackKind): {
  common: number;
  uncommon: number;
  rare: number;
} {
  return kind === "standard"
    ? { ...AMARKET_STANDARD_PACK_RARITY_WEIGHTS }
    : { ...AMARKET_PREMIUM_PACK_RARITY_WEIGHTS };
}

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

export function amarketCardLookup(cardId: string): {
  id: string;
  name: string;
  imagePath: string;
  seriesId: string;
  seriesName: string;
  rarity: AmarketCardRarity;
} | null {
  const seriesCard = AMARKET_CARDS_BY_ID.get(cardId);
  if (seriesCard) {
    const series = AMARKET_SERIES_BY_ID.get(seriesCard.seriesId);
    return {
      id: seriesCard.id,
      name: seriesCard.name,
      imagePath: seriesCard.imagePath,
      seriesId: seriesCard.seriesId,
      seriesName: series?.name ?? seriesCard.seriesId,
      rarity: series?.rarity ?? "common",
    };
  }
  const ultra: VanityUltraCardDef | undefined =
    VANITY_ULTRA_CARDS_BY_ID.get(cardId);
  if (!ultra) return null;
  return {
    id: ultra.id,
    name: ultra.name,
    imagePath: ultra.imagePath,
    seriesId: ultra.seriesId,
    seriesName: ultra.seriesName,
    rarity: "ultra",
  };
}

export function isKnownAmarketCard(cardId: string): boolean {
  return amarketCardLookup(cardId) != null;
}

export const AMARKET_SERIES_BY_ID: ReadonlyMap<string, AmarketSeriesDef> =
  new Map(AMARKET_SERIES.map((s) => [s.id, s]));

export function amarketSeriesIdsForRarity(
  rarity: AmarketSeriesRarity,
): string[] {
  return AMARKET_SERIES.filter((s) => s.rarity === rarity).map((s) => s.id);
}

/** Official Store featured-card rotation (same offers for every player) */
export const AMARKET_STORE_ROTATION_DAYS = 3;
export const AMARKET_STORE_OFFER_COUNT_MIN = 2;
export const AMARKET_STORE_OFFER_COUNT_MAX = 3;
export const AMARKET_STORE_PRICE_COMMON = 10_000;
export const AMARKET_STORE_PRICE_UNCOMMON = 20_000;
/** Featured-cycle rare price before 31 December 2026. Shop uses 100 000. */
export const AMARKET_STORE_PRICE_RARE = 50_000;
export const AMARKET_SHOP_PRICE_COMMON = 10_000;
export const AMARKET_SHOP_PRICE_UNCOMMON = 20_000;
export const AMARKET_SHOP_PRICE_RARE = 100_000;
export const AMARKET_SHOP_CARD_STOCK_PER_PLAYER = {
  common: 4,
  uncommon: 2,
  rare: 1,
} as const;
/** Amarket virus price: this much money for each creation day of that type. */
export const AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY = 200_000;
export const AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE = 3;
export const AMARKET_SHOP_STOCK_MIN = 1;
export const AMARKET_SHOP_CONNECTED_DAYS = 7;
/** Daily shop assortment decided by Marco on 31 December 2026. Cards reduced to 4 the same day. */
export const AMARKET_SHOP_WEEK_CARD_COUNT = 4;
export const AMARKET_SHOP_WEEK_COMPONENT_COUNT = 6;
export const AMARKET_SHOP_WEEK_VIRUS_COUNT = 2;

/** Shop slot band weights. Each slot picks a band, then one unused item in it. */
export const AMARKET_SHOP_CARD_BAND_WEIGHTS = {
  common: 75,
  uncommon: 20,
  rare: 5,
} as const;
export const AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS = {
  1: 39,
  2: 29,
  3: 19,
  4: 10,
  5: 3,
} as const;
export const AMARKET_SHOP_VIRUS_TYPE_WEIGHTS: Record<VirusTypeId, number> = {
  data_siphon: 30,
  thin_loot: 25,
  slow_hack: 20,
  dull_hack: 15,
  cash_siphon: 10,
};

export function amarketShopCardPrice(rarity: AmarketSeriesRarity): number {
  if (rarity === "common") return AMARKET_SHOP_PRICE_COMMON;
  if (rarity === "uncommon") return AMARKET_SHOP_PRICE_UNCOMMON;
  return AMARKET_SHOP_PRICE_RARE;
}

/** Shop virus price from that type's creation days. */
export function amarketShopVirusPrice(virusType: VirusTypeId): number {
  return virusCreateDays(virusType) * AMARKET_SHOP_VIRUS_PRICE_PER_CREATE_DAY;
}

/** Daily restock uses the same stock: floor(players × rate), at least 1. */
export function amarketWeeklyStock(
  connectedPlayers: number,
  perPlayer: number,
): number {
  const players = Math.max(0, Math.floor(connectedPlayers));
  return Math.max(
    AMARKET_SHOP_STOCK_MIN,
    Math.floor(players * perPlayer),
  );
}

export function amarketWeeklyVirusStock(connectedPlayers: number): number {
  const players = Math.max(0, Math.floor(connectedPlayers));
  return Math.max(
    AMARKET_SHOP_STOCK_MIN,
    Math.floor(players / AMARKET_SHOP_VIRUS_PLAYERS_PER_PIECE),
  );
}

export function amarketShopCardSkus(): string[] {
  return [...AMARKET_CARDS_BY_ID.keys()].map((cardId) => `card:${cardId}`);
}

export function amarketShopComponentSkus(): string[] {
  const out: string[] = [];
  for (const kind of SERVER_COMPONENT_KINDS) {
    const max = serverComponentMaxLevel(kind);
    for (let level = 1; level <= max; level++) {
      out.push(`component:${kind}:${level}`);
    }
  }
  return out;
}

export function amarketShopVirusSkus(): string[] {
  return VIRUS_TYPE_IDS.map((virusType) => `virus:${virusType}`);
}

/** Pick `count` distinct items. Same rng sequence gives the same pick. */
export function amarketPickRandom<T>(
  items: readonly T[],
  count: number,
  rng: () => number,
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const roll = rng();
    const j = Math.min(i, Math.max(0, Math.floor(roll * (i + 1))));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  const n = Math.max(0, Math.min(Math.floor(count), copy.length));
  return copy.slice(0, n);
}

/**
 * Keep at most `count` SKUs from those already on the shelf this game day.
 * Extra catalog rows from the old full listing are dropped.
 */
export function amarketKeepShopWeekSkus(
  present: readonly string[],
  catalog: readonly string[],
  count: number,
  rng: () => number,
): string[] {
  const allowed = new Set(catalog);
  const valid = present.filter((sku) => allowed.has(sku));
  if (valid.length <= count) return valid;
  return amarketPickRandom(valid, count, rng);
}

function pickWeightedBand<K extends string>(
  rng: () => number,
  bands: readonly K[],
  weights: Readonly<Record<K, number>>,
): K {
  const total = bands.reduce((sum, band) => sum + weights[band], 0);
  let roll = Math.floor(rng() * total);
  for (const band of bands) {
    if (roll < weights[band]) return band;
    roll -= weights[band];
  }
  return bands[bands.length - 1]!;
}

/**
 * Pick `count` distinct items: each slot draws a band, then one unused item
 * in that band. If the band is empty, the next band in `bands` that still
 * has a free item is used, same as featured Store offers.
 */
export function amarketPickShopBandSkus<K extends string>(
  items: readonly string[],
  count: number,
  bandOf: (sku: string) => K | null,
  bands: readonly K[],
  weights: Readonly<Record<K, number>>,
  rng: () => number,
): string[] {
  const remaining = new Map<K, string[]>();
  for (const band of bands) remaining.set(band, []);
  for (const sku of items) {
    const band = bandOf(sku);
    if (band == null) continue;
    remaining.get(band)?.push(sku);
  }
  const n = Math.max(0, Math.min(Math.floor(count), items.length));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    let band = pickWeightedBand(rng, bands, weights);
    let pool = remaining.get(band) ?? [];
    if (pool.length === 0) {
      for (const fallback of bands) {
        pool = remaining.get(fallback) ?? [];
        if (pool.length > 0) {
          band = fallback;
          break;
        }
      }
    }
    if (pool.length === 0) break;
    const index = Math.min(
      pool.length - 1,
      Math.max(0, Math.floor(rng() * pool.length)),
    );
    const picked = pool[index]!;
    pool.splice(index, 1);
    remaining.set(band, pool);
    out.push(picked);
  }
  return out;
}

function shopCardSkuRarity(sku: string): AmarketSeriesRarity | null {
  if (!sku.startsWith("card:")) return null;
  const card = AMARKET_CARDS_BY_ID.get(sku.slice(5));
  if (!card) return null;
  return AMARKET_SERIES_BY_ID.get(card.seriesId)?.rarity ?? null;
}

function shopComponentSkuLevel(sku: string): "1" | "2" | "3" | "4" | "5" | null {
  if (!sku.startsWith("component:")) return null;
  const level = sku.split(":")[2];
  if (
    level === "1" ||
    level === "2" ||
    level === "3" ||
    level === "4" ||
    level === "5"
  ) {
    return level;
  }
  return null;
}

function shopVirusSkuType(sku: string): VirusTypeId | null {
  if (!sku.startsWith("virus:")) return null;
  const virusType = sku.slice(6);
  if ((VIRUS_TYPE_IDS as readonly string[]).includes(virusType)) {
    return virusType as VirusTypeId;
  }
  return null;
}

const AMARKET_SHOP_CARD_BANDS = ["common", "uncommon", "rare"] as const;
const AMARKET_SHOP_COMPONENT_BANDS = ["1", "2", "3", "4", "5"] as const;
const AMARKET_SHOP_VIRUS_BANDS = [
  "data_siphon",
  "thin_loot",
  "slow_hack",
  "dull_hack",
  "cash_siphon",
] as const;

const AMARKET_SHOP_COMPONENT_LEVEL_WEIGHT_KEYS = {
  "1": AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[1],
  "2": AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[2],
  "3": AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[3],
  "4": AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[4],
  "5": AMARKET_SHOP_COMPONENT_LEVEL_WEIGHTS[5],
} as const;

/** Daily shop SKUs: 4 cards, 6 parts, and 2 virus types. */
export function pickAmarketShopWeekSkus(rng: () => number): string[] {
  return [
    ...amarketPickShopBandSkus(
      amarketShopCardSkus(),
      AMARKET_SHOP_WEEK_CARD_COUNT,
      shopCardSkuRarity,
      AMARKET_SHOP_CARD_BANDS,
      AMARKET_SHOP_CARD_BAND_WEIGHTS,
      rng,
    ),
    ...amarketPickShopBandSkus(
      amarketShopComponentSkus(),
      AMARKET_SHOP_WEEK_COMPONENT_COUNT,
      shopComponentSkuLevel,
      AMARKET_SHOP_COMPONENT_BANDS,
      AMARKET_SHOP_COMPONENT_LEVEL_WEIGHT_KEYS,
      rng,
    ),
    ...amarketPickShopBandSkus(
      amarketShopVirusSkus(),
      AMARKET_SHOP_WEEK_VIRUS_COUNT,
      shopVirusSkuType,
      AMARKET_SHOP_VIRUS_BANDS,
      AMARKET_SHOP_VIRUS_TYPE_WEIGHTS,
      rng,
    ),
  ];
}

function amarketShopMixSeed(gameDayUtc: string): number {
  let hash = 2166136261;
  const text = `amarket-shop-mix:${gameDayUtc}`;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Mix shop offers for the vetrina. The same game day always gives the same
 * order, so reopening Amarket does not reshuffle until the next restock.
 */
export function amarketMixShopDayOffers<T extends { sku: string }>(
  offers: readonly T[],
  gameDayUtc: string,
): T[] {
  const copy = [...offers].sort((a, b) =>
    a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0,
  );
  const rng = amarketMulberry32(amarketShopMixSeed(gameDayUtc));
  for (let i = copy.length - 1; i > 0; i--) {
    const roll = rng();
    const j = Math.min(i, Math.max(0, Math.floor(roll * (i + 1))));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export const AMARKET_STORE_RARITY_WEIGHTS = {
  common: 70,
  uncommon: 25,
  rare: 5,
} as const;

export function amarketStoreOfferPrice(rarity: AmarketSeriesRarity): number {
  if (rarity === "common") return AMARKET_STORE_PRICE_COMMON;
  if (rarity === "uncommon") return AMARKET_STORE_PRICE_UNCOMMON;
  return AMARKET_STORE_PRICE_RARE;
}

/** UTC calendar day number since Unix epoch for YYYY-MM-DD */
export function amarketUtcDayNumber(gameDayUtc: string): number {
  const [ys, ms, ds] = gameDayUtc.split("-");
  const y = Number(ys);
  const m = Number(ms);
  const d = Number(ds);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return 0;
  }
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function amarketStoreCycleIndex(gameDayUtc: string): number {
  return Math.floor(
    amarketUtcDayNumber(gameDayUtc) / AMARKET_STORE_ROTATION_DAYS,
  );
}

export function amarketStoreCycleDayRange(cycleIndex: number): {
  startDayNumber: number;
  endDayNumberExclusive: number;
  startsOnUtc: string;
  endsOnUtc: string;
} {
  const startDayNumber = cycleIndex * AMARKET_STORE_ROTATION_DAYS;
  const endDayNumberExclusive = startDayNumber + AMARKET_STORE_ROTATION_DAYS;
  return {
    startDayNumber,
    endDayNumberExclusive,
    startsOnUtc: utcDayIso(startDayNumber),
    endsOnUtc: utcDayIso(endDayNumberExclusive),
  };
}

function utcDayIso(dayNumber: number): string {
  const ms = dayNumber * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Deterministic mulberry32 PRNG (shared client/server) */
export function amarketMulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeightedRaritySeeded(
  rng: () => number,
  weights: Readonly<Record<AmarketSeriesRarity, number>>,
): AmarketSeriesRarity {
  const total = weights.common + weights.uncommon + weights.rare;
  let roll = Math.floor(rng() * total);
  if (roll < weights.common) return "common";
  roll -= weights.common;
  if (roll < weights.uncommon) return "uncommon";
  return "rare";
}

function cardsForRarity(rarity: AmarketSeriesRarity): AmarketCardDef[] {
  return AMARKET_SERIES.filter((s) => s.rarity === rarity).flatMap(
    (s) => s.cards,
  );
}

export interface AmarketStoreOfferDef {
  cardId: string;
  rarity: AmarketSeriesRarity;
  price: number;
}

/**
 * Featured Store offers for a UTC cycle. Same for every player.
 * Seed is the cycle index only (no per-player entropy).
 */
export function amarketStoreOffersForCycle(
  cycleIndex: number,
): AmarketStoreOfferDef[] {
  const rng = amarketMulberry32(cycleIndex >>> 0);
  const span =
    AMARKET_STORE_OFFER_COUNT_MAX - AMARKET_STORE_OFFER_COUNT_MIN + 1;
  const count =
    AMARKET_STORE_OFFER_COUNT_MIN + Math.floor(rng() * span);
  const used = new Set<string>();
  const out: AmarketStoreOfferDef[] = [];
  const rarities: AmarketSeriesRarity[] = ["common", "uncommon", "rare"];

  for (let i = 0; i < count; i++) {
    let rarity = pickWeightedRaritySeeded(rng, AMARKET_STORE_RARITY_WEIGHTS);
    let pool = cardsForRarity(rarity).filter((c) => !used.has(c.id));
    if (pool.length === 0) {
      for (const fallback of rarities) {
        pool = cardsForRarity(fallback).filter((c) => !used.has(c.id));
        if (pool.length > 0) {
          rarity = fallback;
          break;
        }
      }
    }
    if (pool.length === 0) break;
    const card = pool[Math.floor(rng() * pool.length)]!;
    used.add(card.id);
    out.push({
      cardId: card.id,
      rarity,
      price: amarketStoreOfferPrice(rarity),
    });
  }
  return out;
}

export type AmarketPlayDropSource =
  | "figa"
  | "manual_hack"
  | "group_hack"
  | "virus_create";

export type AmarketAuditKind =
  | "login_grant"
  | "steal_drop"
  | "scam_drop"
  | "play_drop"
  | "pack_open"
  | "pack_grant"
  | "series_prize"
  | "series_burn"
  | "listing_create"
  | "listing_buy"
  | "listing_cancel"
  | "listing_expire"
  | "bounty_create"
  | "bounty_fill"
  | "bounty_cancel"
  | "bounty_expire"
  | "store_buy";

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

/** A distinct infected card, visible only to its current owner. */
export interface AmarketInfectedCardView {
  id: string;
  qty: number;
  listed: boolean;
  listingId: string | null;
}

export interface AmarketSeriesProgressView {
  seriesId: string;
  name: string;
  rarity: AmarketSeriesRarity;
  prize: number;
  ownedUnique: number;
  totalCards: number;
  complete: boolean;
  timesCompleted: number;
  cards: Array<{
    cardId: string;
    name: string;
    imagePath: string;
    index: number;
    qty: number;
    listedQty: number;
    availableQty: number;
    owned: boolean;
    /** Owner-only inventory information. */
    infectedQty?: number;
    cleanQty?: number;
    cleanListedQty?: number;
    cleanAvailableQty?: number;
    infectedCards?: AmarketInfectedCardView[];
    /** True when the owner locked this card from BigBlackMarket inventory. */
    locked?: boolean;
  }>;
}

export interface AmarketListingView {
  id: string;
  sellerAccountId: string;
  sellerNick: string;
  cardId: string;
  cardName: string;
  seriesId: string;
  rarity: AmarketCardRarity;
  imagePath: string;
  qty: number;
  /** Total list price for the whole qty */
  price: number;
  status: AmarketListingStatus;
  createdAt: string;
  expiresAt: string;
  mine: boolean;
  /** Uncamouflaged virus sold as a virus. */
  listingKind?: "card" | "virus";
  virusType?: string;
  virusName?: string;
  /**
   * Seller-only: this card listing is a camouflaged virus.
   * Buyers never receive this field as true.
   */
  camouflagedVirus?: boolean;
  /** Whether the listed card has a virus attached. Sent only to the seller. */
  hasVirus?: boolean;
}

export interface AmarketBountyView {
  id: string;
  posterAccountId: string;
  posterNick: string;
  cardId: string;
  cardName: string;
  seriesId: string;
  rarity: AmarketCardRarity;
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
  /** Per-card series rarity odds as percent (sum 100). */
  rarityOdds: {
    common: number;
    uncommon: number;
    rare: number;
  };
}

export interface AmarketStoreOfferView {
  cardId: string;
  cardName: string;
  seriesId: string;
  rarity: AmarketSeriesRarity;
  imagePath: string;
  price: number;
  purchasedByViewer: boolean;
}

export interface AmarketStoreRotationView {
  cycleIndex: number;
  startsOnUtc: string;
  /** First UTC game day of the next cycle (offers change at 00:00 UTC that day) */
  nextChangeOnUtc: string;
  /** Milliseconds until nextChangeOnUtc 00:00 UTC from server now */
  msUntilChange: number;
  offerCount: number;
}

export interface AmarketStatusResponse {
  gameDayUtc: string;
  series: AmarketSeriesProgressView[];
  storeOffers: AmarketStoreOfferView[];
  storeRotation: AmarketStoreRotationView;
  listings: AmarketListingView[];
  bounties: AmarketBountyView[];
  suggestedPrices: AmarketSuggestedPrice[];
  money: number;
  packs?: import("./inventory-items.js").InventoryPackView[];
  components?: import("./inventory-items.js").InventoryComponentView[];
  objectListings?: import("./inventory-items.js").MarketObjectListingView[];
  specials?: import("./inventory-items.js").InventorySpecialView[];
  ultraCards?: Array<{
    cardId: string;
    name: string;
    imagePath: string;
    qty: number;
    listedQty: number;
    availableQty: number;
    locked?: boolean;
    infectedCards?: import("./amarket.js").AmarketInfectedCardView[];
  }>;
}

export interface AmarketBuyStoreOfferRequest {
  cardId: string;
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
  /** Omit to list clean copies. */
  infectedCardId?: string;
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
  /** Omit to deliver clean copies. */
  infectedCardId?: string;
}
