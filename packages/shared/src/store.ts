/**
 * Store catalog ids, unlock prices, listings, and store status API types.
 */

import { DEAD_DROP_DONUT_PRICE } from "./dead-drop-donut.js";
import type { HomeActiveHackView, HomeLayoutItem } from "./home-layout.js";
import type { OsAppId } from "./os-apps.js";
import type { MemoryStatus } from "./serverhub.js";
import { STOCK_AND_TONIC_PRICE } from "./stock-and-tonic.js";
import { SYNDICATE_COORDINATOR_PRICE } from "./syndicate.js";
import { FAKENEWSER_PRICE } from "./fakenewser.js";
import { AI_HELPERS_PRICE } from "./ai-helpers.js";
import { CASYNO_PRICE } from "./casyno.js";
import {
  ANTIVIRUS_PRICE,
  MAIL_PRICE,
  VIRUS_PRICE,
} from "./virus.js";

/** Apps listed in the Store catalog (UserFaces is preinstalled; Store is system) */
export const STORE_CATALOG_IDS = [
  "moneybank",
  "workworkwork",
  "h4ck",
  "serverhub",
  "bitch",
  "aiagents",
  "bigblackmarket",
  "entrepeniour",
  "globalnews23",
  "figa",
  "stockandtonic",
  "deaddropdonut",
  "syndicatecoordinator",
  "missions",
  "mail",
  "virus",
  "antivirus",
  "fakenewser",
  "aihelpers",
  "casyno",
  "amarket",
] as const;

export type StoreCatalogId = (typeof STORE_CATALOG_IDS)[number];

export interface StoreListing {
  id: StoreCatalogId;
  name: string;
  blurb: string;
  /** Base price in in-game money (0 = free) */
  price: number;
  free: boolean;
}

/** Store unlock — BigBlackMarket (NPC sale + P2P data market) */
export const BIG_BLACK_MARKET_PRICE = 800;
/** Buyer + seller each pay this fraction of list price (sink) */
export const BIG_BLACK_MARKET_FEE_RATE = 0.02;
/** Store unlock — DataCrawlers (parallel steal crawlers) */
export const AI_AGENTS_PRICE = 10_000;
/** Store unlock — B.I.T.C.H. (Ban Invasive Trackers & Clear History) */
export const BITCH_PRICE = 50_000;
/**
 * Continuous delete hourly rate at upgrade level 0.
 * Prepaid at turn-on: hours chosen × hourly rate for the account level.
 */
export const BITCH_CONTINUOUS_DELETE_HOURLY_FEE = 1_000;
/** Each upgrade level multiplies the hourly rate by this. */
export const BITCH_CONTINUOUS_DELETE_HOURLY_FEE_MULT = 3;
/** First continuous-delete upgrade price (level 0 → 1) */
export const BITCH_DELETE_UPGRADE_BASE_COST = 100_000;
/** Each further continuous-delete upgrade costs this × the previous */
export const BITCH_DELETE_UPGRADE_COST_MULT = 3;
/** Highest continuous-delete upgrade level that can be bought */
export const BITCH_DELETE_UPGRADE_MAX_LEVEL = 10;
/**
 * Data removed each hour, inclusive, indexed by upgrade level.
 * These integers are the design values: do not derive them from a formula.
 */
export const BITCH_DELETE_DATA_PER_HOUR: readonly {
  readonly min: number;
  readonly max: number;
}[] = [
  { min: 0, max: 5 },
  { min: 2, max: 9 },
  { min: 4, max: 15 },
  { min: 6, max: 25 },
  { min: 10, max: 41 },
  { min: 17, max: 69 },
  { min: 28, max: 117 },
  { min: 47, max: 197 },
  { min: 79, max: 333 },
  { min: 134, max: 563 },
  { min: 225, max: 951 },
];
/** Prepaid continuous-delete duration slider bounds (hours) */
export const BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS = 1;
export const BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS = 168;
/** Store unlock — WorkWorkWork (Gambero unlocks free in tutorial; catalog price remains) */
export const WORKWORKWORK_PRICE = 50;
/** Store unlock — H4CK (Gambero unlocks free in tutorial; catalog price remains) */
export const H4CK_PRICE = 200;
/** Store unlock — ServerHub (Gambero unlocks free in tutorial; catalog price remains) */
export const SERVERHUB_PRICE = 100;
/** Store unlock — GlobalNews23 (free; download from Store like MoneyBank) */
export const GLOBALNEWS23_PRICE = 0;
/** Store unlock — F.I.G.A. (free, not preinstalled; download from Store) */
export const FIGA_PRICE = 0;
/** Store unlock — Missions (free; Gambero enables it at the end of the tutorial) */
export const MISSIONS_STORE_PRICE = 0;
/**
 * Store unlock — Entrepeniour (100k). Founding a company is free;
 * this is the app unlock cost only.
 */
export const ENTREPENIOUR_PRICE = 100_000;
/**
 * Store unlock for Amarket. Free from 31 December 2026.
 * Historical paid price was 5 000. Existing buyers are not refunded.
 */
export const AMARKET_PRICE = 0;
export { ANTIVIRUS_PRICE, MAIL_PRICE, VIRUS_PRICE, FAKENEWSER_PRICE, AI_HELPERS_PRICE };
export const STORE_CATALOG: Record<StoreCatalogId, StoreListing> = {
  moneybank: {
    id: "moneybank",
    name: "MoneyBank",
    blurb: "See your money and every payment.",
    price: 0,
    free: true,
  },
  workworkwork: {
    id: "workworkwork",
    name: "WorkWorkWork",
    blurb: "Take a job and get paid every day.",
    price: WORKWORKWORK_PRICE,
    free: false,
  },
  h4ck: {
    id: "h4ck",
    name: "H4CK",
    blurb: "Steal data from targets, or scam them for money.",
    price: H4CK_PRICE,
    free: false,
  },
  serverhub: {
    id: "serverhub",
    name: "ServerHub",
    blurb: "Grow Disk space, speed up hacks, and back up data.",
    price: SERVERHUB_PRICE,
    free: false,
  },
  bitch: {
    id: "bitch",
    name: "B.I.T.C.H.",
    blurb: "Find who holds your data and remove those copies.",
    price: BITCH_PRICE,
    free: false,
  },
  aiagents: {
    id: "aiagents",
    name: "DataCrawlers",
    blurb: "Crawlers steal data on easy targets while you do other work.",
    price: AI_AGENTS_PRICE,
    free: false,
  },
  bigblackmarket: {
    id: "bigblackmarket",
    name: "BigBlackMarket",
    blurb: "Trade data, collectible cards, and viruses. Your inventory lives here.",
    price: BIG_BLACK_MARKET_PRICE,
    free: false,
  },
  entrepeniour: {
    id: "entrepeniour",
    name: "Entrepeniour",
    blurb: "Found your company and manage your team.",
    price: ENTREPENIOUR_PRICE,
    free: false,
  },
  globalnews23: {
    id: "globalnews23",
    name: "GlobalNews23",
    blurb: "Read the world: nations, products, and relations.",
    price: GLOBALNEWS23_PRICE,
    free: true,
  },
  figa: {
    id: "figa",
    name: "F.I.G.A.",
    blurb:
      "One button duel: guard when still, strike when they are open, climb the arena leaderboard.",
    price: FIGA_PRICE,
    free: true,
  },
  stockandtonic: {
    id: "stockandtonic",
    name: "Stock&Tonic",
    blurb: "Buy and sell shares in player companies.",
    price: STOCK_AND_TONIC_PRICE,
    free: false,
  },
  deaddropdonut: {
    id: "deaddropdonut",
    name: "Dead Drop Donut",
    blurb:
      "Quiet your failed hacks: permanent upgrades that cut Interception noise.",
    price: DEAD_DROP_DONUT_PRICE,
    free: false,
  },
  syndicatecoordinator: {
    id: "syndicatecoordinator",
    name: "Syndicate Coordinator",
    blurb:
      "Form a hacker syndicate: shared vault, group attacks, and crew upgrades.",
    price: SYNDICATE_COORDINATOR_PRICE,
    free: false,
  },
  missions: {
    id: "missions",
    name: "Missions",
    blurb: "Daily and weekly jobs. Gambero opens this after the tutorial.",
    price: MISSIONS_STORE_PRICE,
    free: true,
  },
  mail: {
    id: "mail",
    name: "Mail",
    blurb: "Write to other players and send money, data, cards, or a virus.",
    price: MAIL_PRICE,
    free: true,
  },
  virus: {
    id: "virus",
    name: "Virus",
    blurb: "Craft viruses, camouflage them, and send them to other players.",
    price: VIRUS_PRICE,
    free: false,
  },
  antivirus: {
    id: "antivirus",
    name: "Antivirus",
    blurb: "Scan your system for viruses and remove the ones you choose.",
    price: ANTIVIRUS_PRICE,
    free: false,
  },
  fakenewser: {
    id: "fakenewser",
    name: "FakeNewser",
    blurb:
      "Push nation product taste, block nation services, or boost later Disinformation.",
    price: FAKENEWSER_PRICE,
    free: false,
  },
  aihelpers: {
    id: "aihelpers",
    name: "AIHelpers",
    blurb:
      "Helpers repeat one chosen hack on one chosen target while you do other work.",
    price: AI_HELPERS_PRICE,
    free: false,
  },
  casyno: {
    id: "casyno",
    name: "Casyno",
    blurb: "Spin the slot machine and chase the shared jackpot.",
    price: CASYNO_PRICE,
    free: true,
  },
  amarket: {
    id: "amarket",
    name: "Amarket",
    blurb: "Buy cards, server parts, and viruses from the daily shop.",
    price: AMARKET_PRICE,
    free: true,
  },
};

export const STORE_CATALOG_LIST: StoreListing[] = STORE_CATALOG_IDS.map(
  (id) => STORE_CATALOG[id],
);

export interface StoreAppStatus {
  listing: StoreListing;
  installed: boolean;
  /** Price after Accountant discount (if any). 0 when Gambero unlocked a tutorial app. */
  priceNow: number;
  /**
   * Tutorial apps start locked until Gambero reaches that step.
   * Locked apps cannot be installed (even with money).
   */
  locked: boolean;
}

export interface StoreStatusResponse {
  catalog: StoreAppStatus[];
  installedAppIds: OsAppId[];
  /** Resolved home grid (apps + widgets) in player order. */
  homeLayout: HomeLayoutItem[];
  money: number;
  /**
   * Oldest running manual H4CK job, or null.
   * Prefer `activeHackJobs` when showing every Parallel Threads slot.
   */
  activeHackJob: HomeActiveHackView | null;
  /** All running manual H4CK jobs (oldest first) for the home hack widget. */
  activeHackJobs: HomeActiveHackView[];
  accountantDiscount: boolean;
  memory: MemoryStatus;
  gameDayUtc: string;
}

export interface SaveHomeLayoutRequest {
  /** Ordered keys (`app:store`, `widget:bank`, …). */
  items: string[];
}

export interface SaveHomeLayoutResponse {
  ok: boolean;
  homeLayout: HomeLayoutItem[];
}

export interface InstallAppRequest {
  appId: StoreCatalogId;
}
