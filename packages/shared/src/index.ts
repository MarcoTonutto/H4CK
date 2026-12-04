/** Shared types for Future Hackers / H4CK alpha */

import {
  statePowerPartsFromSeed,
  type WorldNationId,
} from "./world.js";

export interface GlobalClock {
  /** ISO-8601 UTC timestamp from the authoritative server clock */
  nowUtc: string;
  /** Unix epoch milliseconds (UTC) */
  epochMs: number;
  /** Calendar date in UTC (YYYY-MM-DD) — game day boundary uses 00:00 UTC */
  gameDayUtc: string;
  /** Midnight of the current game day (00:00 UTC) as ISO string */
  midnightUtc: string;
}

export interface AuthUserPublic {
  id: string;
  email: string;
  createdAt: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: AuthUserPublic;
}

export interface MeResponse {
  user: AuthUserPublic | null;
}

/** App ids on the OS home screen (MVP core + preinstalled + paid) */
export const OS_APP_IDS = [
  "store",
  "userfaces",
  "moneybank",
  "workworkwork",
  "h4ck",
  "serverhub",
  "bitch",
  "bigblackmarket",
  "aiagents",
  "entrepeniour",
  "globalnews23",
] as const;

export type OsAppId = (typeof OS_APP_IDS)[number];

/** @deprecated Prefer OsAppId — kept for existing shell imports */
export type StubAppId = OsAppId;
/** @deprecated Prefer OS_APP_IDS */
export const STUB_APP_IDS = OS_APP_IDS;

export const OS_APPS: Record<
  OsAppId,
  { name: string; label: string; preinstalled: boolean; system: boolean }
> = {
  userfaces: {
    name: "UserFaces",
    label: "Social",
    preinstalled: true,
    system: false,
  },
  store: { name: "Store", label: "Apps", preinstalled: true, system: true },
  moneybank: {
    name: "MoneyBank",
    label: "Bank",
    preinstalled: false,
    system: false,
  },
  workworkwork: {
    name: "WorkWorkWork",
    label: "Jobs",
    preinstalled: false,
    system: false,
  },
  h4ck: { name: "H4CK", label: "Tools", preinstalled: false, system: false },
  serverhub: {
    name: "ServerHub",
    label: "Servers",
    preinstalled: false,
    system: false,
  },
  bitch: {
    name: "B.I.T.C.H.",
    label: "Privacy",
    preinstalled: false,
    system: false,
  },
  bigblackmarket: {
    name: "BigBlackMarket",
    label: "Market",
    preinstalled: false,
    system: false,
  },
  aiagents: {
    name: "AI Agents",
    label: "Bots",
    preinstalled: false,
    system: false,
  },
  entrepeniour: {
    name: "Entrepeniour",
    label: "Company",
    preinstalled: false,
    system: false,
  },
  globalnews23: {
    name: "GlobalNews23",
    label: "News",
    preinstalled: false,
    system: false,
  },
};

/** @deprecated Prefer OS_APPS */
export const STUB_APPS = OS_APPS;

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

/** Store unlock — BigBlackMarket (P2P data market) */
export const BIG_BLACK_MARKET_PRICE = 100_000;
/** Buyer + seller each pay this fraction of list price (sink) */
export const BIG_BLACK_MARKET_FEE_RATE = 0.02;
/** Store unlock — AI Agents (parallel steal/scam bots) */
export const AI_AGENTS_PRICE = 15_000;
/** Store unlock — B.I.T.C.H. (Ban Invasive Trackers & Clear History) */
export const BITCH_PRICE = 50_000;
/** Continuous-delete daily fee while the switch stays ON */
export const BITCH_CONTINUOUS_DELETE_FEE = 1_000;
/** One-shot invalidate-all foreign copies */
export const BITCH_CHANGE_ALL_COST = 100_000_000;
/** Continuous delete removes 1–10 random foreign copies per hour */
export const BITCH_DELETE_PER_HOUR_MIN = 1;
export const BITCH_DELETE_PER_HOUR_MAX = 10;
/** Store unlock — ServerHub */
export const SERVERHUB_PRICE = 500;
/** Store unlock — GlobalNews23 */
export const GLOBALNEWS23_PRICE = 1_000;
/**
 * Store unlock — Entrepeniour (2M). Founding a company is free;
 * this is the app unlock cost only.
 */
export const ENTREPENIOUR_PRICE = 2_000_000;

/**
 * No hard roster cap. Purchase cost for slot n≥2 is 100k×10^(n−2);
 * beyond this n the cost exceeds Number.MAX_SAFE_INTEGER so buy is refused.
 * n=12 → 100k×10^10 = 1e15 (safe); n=13 → 1e16 (unsafe).
 */
export const AI_AGENT_PURCHASE_COST_SAFE_MAX_N = 12;
/**
 * Cost of the 2nd agent. 1st is free with app unlock; n≥2 → base × radix^(n−2)
 * → 100k, 1M, 10M, 100M, …
 */
export const AI_AGENT_BASE_COST = 100_000;
/** Purchase cost growth radix for n≥2 (100k × 10^(n−2)) */
export const AI_AGENT_COST_RADIX = 10;
/** Prepaid run duration bounds (game/UTC days) */
export const AI_AGENT_RUN_DAYS_MIN = 1;
export const AI_AGENT_RUN_DAYS_MAX = 30;
/** Prepaid run cost: day 1 (= 1k/day per agent) */
export const AI_AGENT_RUN_COST_DAY1 = 1_000;
/** Prepaid run cost: day 30 (= 1k × 30) */
export const AI_AGENT_RUN_COST_DAY30 = 30_000;
/**
 * Agent fail heat multiplier vs manual. Aligned to 1 — same heat rules as
 * manual hacks. Agents differ only by risk targeting and run cost.
 */
export const AI_AGENT_HEAT_SCALE = 1;

export const AI_AGENT_ACTIONS = ["steal", "scam", "disinfo"] as const;
export type AiAgentAction = (typeof AI_AGENT_ACTIONS)[number];

export const AI_AGENT_RISK_BANDS = ["easy", "mid", "hard"] as const;
export type AiAgentRiskBand = (typeof AI_AGENT_RISK_BANDS)[number];

export type AiAgentStatus = "idle" | "active";

/** Cap for per-agent objective history returned to the client. */
export const AI_AGENT_HISTORY_CAP = 50;

/** Settled objective/action entry for an AI agent (derived from hack_jobs). */
export interface AiAgentHistoryEntry {
  id: string;
  action: AiAgentAction;
  targetLabel: string;
  /** ISO timestamp when the objective settled */
  at: string;
  /** True when the job succeeded with loot / shift */
  ok: boolean;
  /** Short English outcome line when available */
  outcome: string | null;
}

/**
 * Cost of the nth owned agent (1-indexed).
 * Slot 1 = 0 (included with AI Agents unlock). Slot n≥2 = 100k × 10^(n−2).
 * Throws when n &lt; 1 or when cost would exceed Number.MAX_SAFE_INTEGER.
 */
export function aiAgentPurchaseCost(nth: number): number {
  const n = Math.floor(nth);
  if (n < 1) {
    throw new Error("Agent slot must be ≥ 1");
  }
  if (n === 1) return 0;
  if (n > AI_AGENT_PURCHASE_COST_SAFE_MAX_N) {
    throw new Error(
      `Agent slot ${n} cost exceeds safe integer (max slot ${AI_AGENT_PURCHASE_COST_SAFE_MAX_N})`,
    );
  }
  return Math.floor(AI_AGENT_BASE_COST * AI_AGENT_COST_RADIX ** (n - 2));
}

/** Next buy price, or null when the next slot would overflow safe integer. */
export function aiAgentNextPurchaseCost(ownedCount: number): number | null {
  const next = Math.floor(ownedCount) + 1;
  if (next < 1 || next > AI_AGENT_PURCHASE_COST_SAFE_MAX_N) return null;
  return aiAgentPurchaseCost(next);
}

/**
 * Prepaid run cost for duration days (1–30), per agent.
 * Linear ~1000/day: day1 = 1k, day30 = 30k.
 */
export function aiAgentRunCost(days: number): number {
  const d = Math.floor(days);
  if (d < AI_AGENT_RUN_DAYS_MIN || d > AI_AGENT_RUN_DAYS_MAX) {
    throw new Error(
      `Run duration must be ${AI_AGENT_RUN_DAYS_MIN}..${AI_AGENT_RUN_DAYS_MAX} days`,
    );
  }
  if (d === 1) return AI_AGENT_RUN_COST_DAY1;
  if (d === AI_AGENT_RUN_DAYS_MAX) return AI_AGENT_RUN_COST_DAY30;
  const step =
    (AI_AGENT_RUN_COST_DAY30 - AI_AGENT_RUN_COST_DAY1) /
    (AI_AGENT_RUN_DAYS_MAX - 1);
  return Math.round(AI_AGENT_RUN_COST_DAY1 + (d - 1) * step);
}

/** Flat fee each side pays on a BigBlackMarket sale (floor of rate × price). */
export function bigBlackMarketFee(price: number): number {
  const p = Math.max(0, Math.floor(price));
  return Math.floor(p * BIG_BLACK_MARKET_FEE_RATE);
}

/** Total debit from buyer wallet (list price + 2% fee). */
export function bigBlackMarketBuyerTotal(price: number): number {
  const p = Math.max(0, Math.floor(price));
  return p + bigBlackMarketFee(p);
}

/** Credit to seller wallet (list price − 2% fee). */
export function bigBlackMarketSellerPayout(price: number): number {
  const p = Math.max(0, Math.floor(price));
  return p - bigBlackMarketFee(p);
}

export const STORE_CATALOG: Record<StoreCatalogId, StoreListing> = {
  moneybank: {
    id: "moneybank",
    name: "MoneyBank",
    blurb: "Official balance and ledger. Your money lives here.",
    price: 0,
    free: true,
  },
  workworkwork: {
    id: "workworkwork",
    name: "WorkWorkWork",
    blurb: "Public jobs board. One job at a time. Daily salary.",
    price: 0,
    free: true,
  },
  h4ck: {
    id: "h4ck",
    name: "H4CK",
    blurb: "Steal data, run scams, sell packets to NPC buyers.",
    price: 0,
    free: true,
  },
  serverhub: {
    id: "serverhub",
    name: "ServerHub",
    blurb: "First server, Disk upgrades, and Backup snapshots.",
    price: SERVERHUB_PRICE,
    free: false,
  },
  bitch: {
    id: "bitch",
    name: "B.I.T.C.H.",
    blurb: "Ban Invasive Trackers & Clear History. Scan holders, wipe foreign copies.",
    price: BITCH_PRICE,
    free: false,
  },
  aiagents: {
    id: "aiagents",
    name: "AI Agents",
    blurb: "Hire bots for parallel steal and scam runs. Mid-game multiplier.",
    price: AI_AGENTS_PRICE,
    free: false,
  },
  bigblackmarket: {
    id: "bigblackmarket",
    name: "BigBlackMarket",
    blurb: "Player data marketplace. 2% buyer + 2% seller fee on every sale.",
    price: BIG_BLACK_MARKET_PRICE,
    free: false,
  },
  entrepeniour: {
    id: "entrepeniour",
    name: "Entrepeniour",
    blurb: "Found a company. Pick a nation and industry sector.",
    price: ENTREPENIOUR_PRICE,
    free: false,
  },
  globalnews23: {
    id: "globalnews23",
    name: "GlobalNews23",
    blurb: "Read-only geopolitics desk. Nations, affinities, friends.",
    price: GLOBALNEWS23_PRICE,
    free: false,
  },
};

export const STORE_CATALOG_LIST: StoreListing[] = STORE_CATALOG_IDS.map(
  (id) => STORE_CATALOG[id],
);

/**
 * ServerHub economy — four axes.
 * API/DB ids: memory | power | speed | security.
 * EN UI labels (Marco 2026-12-02): Disk | CPU | Bandwidth | Firewall.
 */
export const MEMORY_CAP_NO_SERVER = 100;
export const MEMORY_CAP_FIRST_SERVER = 1000;
export const MEMORY_CAP_PER_LEVEL = 10;
export const MEMORY_COST_MULT = 11;
export const FIRST_SERVER_COST = 1000;
export const BACKUP_COST = 10_000;

/** CPU / Bandwidth / Firewall with a server: base × growth^level */
export const SERVER_AXIS_BASE = 10;
export const SERVER_AXIS_GROWTH = 1.2;
/** First CPU/Bandwidth/Firewall upgrade cost, then × mult each level */
export const AXIS_UPGRADE_BASE_COST = 2_200;
/** CPU (power) + Firewall (security) cost growth per level */
export const AXIS_UPGRADE_COST_MULT = 1.82;
/** Bandwidth (speed) cost growth per level — cheaper than CPU/Firewall */
export const SPEED_UPGRADE_COST_MULT = 1.5;
/** Without a server, all combat axes are 1 */
export const NO_SERVER_AXIS_STAT = 1;
/**
 * Daily ServerHub upkeep: `floor(45 × 1.2^avgCombatLevel)` where
 * avg = (CPU + Bandwidth + Firewall levels) / 3. Charged at 00:00 UTC.
 */
export const SERVER_UPKEEP_BASE = 45;
export const SERVER_UPKEEP_GROWTH = 1.2;

/** Base steal raw: minutes = 120 × Sec / V (before STEAL_TIME_MULT) */
export const HACK_TIME_SEC_PER_SPEED = 120;
/** Steal duration multiplier on raw minutes (design: ×2 vs original curve) */
export const STEAL_TIME_MULT = 2;
export const HACK_TIME_FLOOR_PLAYER_MIN = 15;
export const HACK_TIME_FLOOR_HARD_MIN = 120;
/**
 * @deprecated Scam no longer uses this; kept for disinfo / legacy docs.
 * Disinfo duration multiplier on base steal_raw (before floor).
 */
export const SCAM_TIME_MULT = 2.5;
/** Alias: disinfo still uses steal_raw × 2.5 with hard floors */
export const DISINFO_TIME_MULT = SCAM_TIME_MULT;
/** Scam duration window (minutes), independent of steal floors */
export const SCAM_DURATION_MIN_MINUTES = 1;
export const SCAM_DURATION_MAX_MINUTES = 5;
/**
 * Map base steal_raw → short scam minutes before clamp:
 * `clamp(ceil(steal_raw / SCAM_RAW_TO_MINUTES_DIVISOR), 1, 5)`.
 */
export const SCAM_RAW_TO_MINUTES_DIVISOR = 48;

/** Success: p = 1 / (1 + (Sec / (k × P))^exp) */
export const HACK_SUCCESS_SEC_DIVISOR = 2.3;
export const HACK_SUCCESS_EXPONENT = 1.3;
/** Steal only: chance never below this floor (scam/disinfo unchanged) */
export const STEAL_SUCCESS_CHANCE_FLOOR = 0.5;

/** @deprecated Legacy 8h / ÷3 placeholders — prefer {@link stealMinutes} */
export const HACK_TIME_NO_SERVER_HOURS = 8;
/** @deprecated */
export const HACK_TIME_SERVER_DIVISOR = 3;
/** @deprecated */
export const HACK_TIME_WITH_SERVER_HOURS =
  Math.round((HACK_TIME_NO_SERVER_HOURS / HACK_TIME_SERVER_DIVISOR) * 100) /
  100;

export type ServerAxisId = "memory" | "power" | "speed" | "security";

/** EN display names for ServerHub tracks (ids stay memory/power/speed/security). */
export const SERVER_AXIS_LABELS = {
  memory: "Disk",
  power: "CPU",
  speed: "Bandwidth",
  security: "Firewall",
} as const satisfies Record<ServerAxisId, string>;

export interface ServerAxesLevels {
  memoryLevel: number;
  powerLevel: number;
  speedLevel: number;
  securityLevel: number;
}

export interface ServerAxesStats {
  power: number;
  speed: number;
  security: number;
  memoryCap: number;
}

/** Accountant job: −3% on in-game purchases */
export const ACCOUNTANT_PURCHASE_DISCOUNT = 0.03;

export function purchasePrice(
  basePrice: number,
  accountantDiscount: boolean,
): number {
  if (!accountantDiscount || basePrice <= 0) return basePrice;
  return Math.floor(basePrice * (1 - ACCOUNTANT_PURCHASE_DISCOUNT));
}

export function isMemoryFull(used: number, cap: number): boolean {
  return used >= cap;
}

/**
 * Memory cap from level: 0 → 100; 1 → 1000; each further level ×10.
 */
export function memoryCapForLevel(memoryLevel: number): number {
  const level = Math.max(0, Math.floor(memoryLevel));
  if (level <= 0) return MEMORY_CAP_NO_SERVER;
  return Math.floor(
    MEMORY_CAP_FIRST_SERVER * Math.pow(MEMORY_CAP_PER_LEVEL, level - 1),
  );
}

/**
 * Cost to raise memory from `currentLevel` → currentLevel+1.
 * Level 0→1 = first server (1000); then ×11 each step.
 */
export function memoryUpgradeCost(currentLevel: number): number {
  const level = Math.max(0, Math.floor(currentLevel));
  return Math.floor(FIRST_SERVER_COST * Math.pow(MEMORY_COST_MULT, level));
}

export type CombatAxisId = "power" | "speed" | "security";

/**
 * Cost to raise Power/Speed/Security from `currentLevel` → +1.
 * First upgrade 2200; then ×1.82 for CPU/Firewall, ×1.50 for Bandwidth.
 */
export function axisUpgradeCost(
  currentLevel: number,
  axis: CombatAxisId = "power",
): number {
  const level = Math.max(0, Math.floor(currentLevel));
  const mult =
    axis === "speed" ? SPEED_UPGRADE_COST_MULT : AXIS_UPGRADE_COST_MULT;
  return Math.floor(AXIS_UPGRADE_BASE_COST * Math.pow(mult, level));
}

/**
 * Daily server upkeep for a player who owns a server.
 * `floor(45 × 1.2^((power+speed+security)/3))`.
 */
export function serverDailyUpkeep(levels: {
  powerLevel: number;
  speedLevel: number;
  securityLevel: number;
}): number {
  const avg =
    (Math.max(0, levels.powerLevel) +
      Math.max(0, levels.speedLevel) +
      Math.max(0, levels.securityLevel)) /
    3;
  return Math.floor(SERVER_UPKEEP_BASE * Math.pow(SERVER_UPKEEP_GROWTH, avg));
}

/**
 * Combat level used for Entrepeniour extract gate: min(CPU, Bandwidth).
 * No server → 0.
 */
export function combatLevel(
  hasServer: boolean,
  powerLevel: number,
  speedLevel: number,
): number {
  if (!hasServer) return 0;
  return Math.min(
    Math.max(0, Math.floor(powerLevel)),
    Math.max(0, Math.floor(speedLevel)),
  );
}

/** Cumulative spend to reach `toLevel` from 0 on one combat axis (no refunds). */
export function axisUpgradeCumulativeCost(
  toLevel: number,
  axis: CombatAxisId = "power",
): number {
  const n = Math.max(0, Math.floor(toLevel));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += axisUpgradeCost(i, axis);
  return sum;
}

/**
 * Effective Power / Speed / Security.
 * No server → 1; with server → 10 × 1.2^level.
 */
export function axisStat(hasServer: boolean, level: number): number {
  if (!hasServer) return NO_SERVER_AXIS_STAT;
  const lvl = Math.max(0, Math.floor(level));
  return SERVER_AXIS_BASE * Math.pow(SERVER_AXIS_GROWTH, lvl);
}

export function serverAxesStats(
  hasServer: boolean,
  levels: ServerAxesLevels,
): ServerAxesStats {
  return {
    power: axisStat(hasServer, levels.powerLevel),
    speed: axisStat(hasServer, levels.speedLevel),
    security: axisStat(hasServer, levels.securityLevel),
    memoryCap: memoryCapForLevel(hasServer ? Math.max(1, levels.memoryLevel) : 0),
  };
}

/** Player target Sec: 1 without server, else axial security (10×1.2^lvl). */
export function playerTargetSecurity(
  hasServer: boolean,
  securityLevel: number,
): number {
  return axisStat(hasServer, securityLevel);
}

/** Company Sec = 100 + Σ employee productivity (NPC seeds use stored sec_rating). */
export function companyTargetSecurity(employeeProd: number): number {
  return 100 + Math.max(0, Math.floor(employeeProd));
}

/** Steal-data packet size proxy for player-founded companies (no world_targets row). */
export function playerCompanyDataStock(employeeCount: number): number {
  const n = Math.max(1, Math.floor(employeeCount));
  return Math.max(5, Math.min(40, n * 5));
}

/** State Sec = 250 × state power (alpha: geopolitics proxy). */
export function stateTargetSecurity(statePower: number): number {
  return 250 * Math.max(1, statePower);
}

/**
 * Soft NPC Sec from legacy 0–1 difficulty (alpha seeds).
 * Prefer stored `sec_rating` on world_targets when present.
 */
export function npcTargetSecurity(difficulty: number): number {
  const d = Math.min(1, Math.max(0, difficulty));
  return Math.max(1, Math.round(d * 20));
}

/**
 * Security bands for seeded NPC / company targets (pyramid: more soft, fewer elite).
 * NPC bands use absolute Sec; company bands use Sec = 100 + prod.
 */
export const SECURITY_BAND_IDS = [
  "soft",
  "easy",
  "mid",
  "hard",
  "elite",
] as const;
export type SecurityBandId = (typeof SECURITY_BAND_IDS)[number];

/** NPC absolute-Sec band edges (inclusive max via next min). */
export const NPC_SECURITY_BANDS: Record<
  SecurityBandId,
  { minSec: number; maxSec: number }
> = {
  soft: { minSec: 1, maxSec: 3 },
  easy: { minSec: 4, maxSec: 7 },
  mid: { minSec: 8, maxSec: 14 },
  hard: { minSec: 15, maxSec: 29 },
  elite: { minSec: 30, maxSec: 9999 },
};

/** Company Sec = 100+prod band edges. */
export const COMPANY_SECURITY_BANDS: Record<
  SecurityBandId,
  { minSec: number; maxSec: number }
> = {
  soft: { minSec: 100, maxSec: 109 },
  easy: { minSec: 110, maxSec: 129 },
  mid: { minSec: 130, maxSec: 169 },
  hard: { minSec: 170, maxSec: 249 },
  elite: { minSec: 250, maxSec: 9999 },
};

/**
 * Deterministic available money for seeded world NPCs / NPC companies.
 * Linear in Sec between population min/max (seed pyramid extremes).
 * Scam reads this (or synced `world_targets.money`); balances never drop on scam.
 */
export const NPC_AVAILABLE_MONEY_MIN = 1_000;
export const NPC_AVAILABLE_MONEY_MAX = 100_000;
/** Sec at money floor (soft band min / parking-meter seed). */
export const NPC_MONEY_SEC_MIN = NPC_SECURITY_BANDS.soft.minSec;
/** Sec at money ceiling (elite seed IndustrialPLC = 40). */
export const NPC_MONEY_SEC_MAX = 40;

export const COMPANY_AVAILABLE_MONEY_MIN = 100_000;
export const COMPANY_AVAILABLE_MONEY_MAX = 1_000_000;
/** Sec at company money floor (soft band min = 100+prod). */
export const COMPANY_MONEY_SEC_MIN = COMPANY_SECURITY_BANDS.soft.minSec;
/** Sec at company money ceiling (elite seed Aetherion = 320). */
export const COMPANY_MONEY_SEC_MAX = 320;

/**
 * Strongest seeded person NPC (provisional label). Sec matches Firewall
 * axis at server level 10 (`round(10 × 1.2^10)` ≈ 62). Fixed money 500k —
 * the only person NPC outside the 1k–100k Sec lerp; still non-depletable.
 */
export const HARDENED_RACK_NPC_ID = "npc-hardened-rack";
export const HARDENED_RACK_NPC_LABEL = "HardenedRack_NPC";
/** Same as `Math.round(axisStat(true, 10))`. */
export const HARDENED_RACK_NPC_SEC = 62;
export const HARDENED_RACK_NPC_MONEY = 500_000;

/** Per-id money overrides for seeded person NPCs (skip Sec lerp). */
export const WORLD_NPC_MONEY_OVERRIDES: Readonly<Record<string, number>> = {
  [HARDENED_RACK_NPC_ID]: HARDENED_RACK_NPC_MONEY,
};

function lerpIntClamped(
  sec: number,
  secMin: number,
  secMax: number,
  moneyMin: number,
  moneyMax: number,
): number {
  const s = Math.max(1, Math.floor(sec));
  const span = Math.max(1, secMax - secMin);
  const t = Math.min(1, Math.max(0, (s - secMin) / span));
  return Math.round(moneyMin + t * (moneyMax - moneyMin));
}

/** Available money for a person NPC from absolute Sec (monotonic lerp). */
export function worldNpcAvailableMoney(secRating: number): number {
  return lerpIntClamped(
    secRating,
    NPC_MONEY_SEC_MIN,
    NPC_MONEY_SEC_MAX,
    NPC_AVAILABLE_MONEY_MIN,
    NPC_AVAILABLE_MONEY_MAX,
  );
}

/**
 * Person NPC scam/sync balance: fixed override by id when present,
 * otherwise Sec lerp. Never depletes on scam.
 */
export function worldNpcTargetAvailableMoney(
  targetId: string,
  secRating: number,
): number {
  const fixed = WORLD_NPC_MONEY_OVERRIDES[targetId];
  if (typeof fixed === "number" && Number.isFinite(fixed)) {
    return Math.floor(fixed);
  }
  return worldNpcAvailableMoney(secRating);
}

/** Available money for a seeded NPC company from Sec = 100+prod. */
export function worldCompanyAvailableMoney(secRating: number): number {
  return lerpIntClamped(
    secRating,
    COMPANY_MONEY_SEC_MIN,
    COMPANY_MONEY_SEC_MAX,
    COMPANY_AVAILABLE_MONEY_MIN,
    COMPANY_AVAILABLE_MONEY_MAX,
  );
}

export function securityBandForNpc(sec: number): SecurityBandId {
  const s = Math.max(1, Math.floor(sec));
  if (s <= NPC_SECURITY_BANDS.soft.maxSec) return "soft";
  if (s <= NPC_SECURITY_BANDS.easy.maxSec) return "easy";
  if (s <= NPC_SECURITY_BANDS.mid.maxSec) return "mid";
  if (s <= NPC_SECURITY_BANDS.hard.maxSec) return "hard";
  return "elite";
}

export function securityBandForCompany(sec: number): SecurityBandId {
  const s = Math.max(1, Math.floor(sec));
  if (s <= COMPANY_SECURITY_BANDS.soft.maxSec) return "soft";
  if (s <= COMPANY_SECURITY_BANDS.easy.maxSec) return "easy";
  if (s <= COMPANY_SECURITY_BANDS.mid.maxSec) return "mid";
  if (s <= COMPANY_SECURITY_BANDS.hard.maxSec) return "hard";
  return "elite";
}

/**
 * @deprecated Legacy AI risk → absolute NPC/company band ids (pre chance-band pick).
 */
export function securityBandsForAiRisk(
  risk: AiAgentRiskBand,
): SecurityBandId[] {
  if (risk === "easy") return ["soft", "easy"];
  if (risk === "mid") return ["mid"];
  return ["hard", "elite"];
}

/**
 * AI Agents risk targeting by success % (same formula as manual H4CK UI).
 *
 * Contiguous integer-% bands (Marco overlap 80/81 and 60/61 resolved without holes):
 * - **easy**: rounded success ≥ **80%** (100%–80%)
 * - **mid**: **60%** ≤ rounded success &lt; **80%**
 * - **hard**: **30%** ≤ rounded success &lt; **60%**, and steal duration &lt; {@link AI_HARD_STEAL_MAX_DAYS} days
 * - below **30%**: discarded
 *
 * Chance source matches the action: steal uses {@link stealSuccessChance} (50% floor);
 * scam/disinfo use {@link hackSuccessChance} (no floor).
 */
/** @deprecated Sec-vs-Power easy window — replaced by chance bands. */
export const AI_EASY_SEC_RATIO = 0.5;
/** @deprecated */
export const AI_EASY_SEC_ABS_MAX = NPC_SECURITY_BANDS.easy.maxSec;
/** @deprecated */
export const AI_PEER_SEC_RATIO_LO = 0.75;
/** @deprecated */
export const AI_PEER_SEC_RATIO_HI = 1.25;
/** @deprecated Raw 20% hard gate — replaced by {@link AI_RISK_HARD_MIN_CHANCE}. */
export const AI_HARD_MIN_SUCCESS_CHANCE = 0.3;

export const AI_HARD_STEAL_MAX_DAYS = 5;
/** Easy band: rounded success percent ≥ this (inclusive). */
export const AI_RISK_EASY_MIN_CHANCE = 0.8;
/** Mid band lower bound (inclusive); upper is exclusive {@link AI_RISK_EASY_MIN_CHANCE}. */
export const AI_RISK_MID_MIN_CHANCE = 0.6;
/** Hard band lower bound (inclusive); upper is exclusive {@link AI_RISK_MID_MIN_CHANCE}. */
export const AI_RISK_HARD_MIN_CHANCE = 0.3;

/** @deprecated Prefer chance-band eligibility. */
export function aiEasySecMax(attackerPower: number): number {
  const p = Math.max(NO_SERVER_AXIS_STAT, attackerPower);
  return Math.max(AI_EASY_SEC_ABS_MAX, Math.floor(p * AI_EASY_SEC_RATIO));
}

/** @deprecated Prefer chance-band eligibility. */
export function aiPeerSecRange(attackerPower: number): {
  minSec: number;
  maxSec: number;
} {
  const p = Math.max(NO_SERVER_AXIS_STAT, attackerPower);
  return {
    minSec: Math.max(1, Math.floor(p * AI_PEER_SEC_RATIO_LO)),
    maxSec: Math.max(1, Math.ceil(p * AI_PEER_SEC_RATIO_HI)),
  };
}

/**
 * Manual/UI success chance for an action (no job perk).
 * Steal includes the 50% floor; scam/disinfo do not.
 */
export function actionSuccessChance(
  power: number,
  secTarget: number,
  hackType: HackType,
): number {
  if (hackType === "steal_data") {
    return stealSuccessChance(power, secTarget);
  }
  return hackSuccessChance(power, secTarget);
}

/** Rounded percent 0–100 as shown in the H4CK UI (`Math.round(chance × 100)`). */
export function actionSuccessPercent(
  power: number,
  secTarget: number,
  hackType: HackType,
): number {
  return Math.round(actionSuccessChance(power, secTarget, hackType) * 100);
}

/**
 * Map a rounded success percent to an AI risk band, or null if discarded (&lt; 30%).
 * Boundaries: 80+ → easy; 60–79 → mid; 30–59 → hard.
 */
export function aiRiskBandForSuccessPercent(
  successPercent: number,
): AiAgentRiskBand | null {
  const p = Math.max(0, Math.min(100, Math.round(successPercent)));
  if (p >= AI_RISK_EASY_MIN_CHANCE * 100) return "easy";
  if (p >= AI_RISK_MID_MIN_CHANCE * 100) return "mid";
  if (p >= AI_RISK_HARD_MIN_CHANCE * 100) return "hard";
  return null;
}

export function isAiRiskTargetEligible(opts: {
  risk: AiAgentRiskBand;
  secTarget: number;
  attackerPower: number;
  attackerSpeed: number;
  targetKind: TargetKind;
  /** Action whose UI success % drives the band (steal includes 50% floor). */
  hackType: HackType;
}): boolean {
  const sec = Math.max(1, Math.floor(opts.secTarget));
  const pct = actionSuccessPercent(
    opts.attackerPower,
    sec,
    opts.hackType,
  );
  const band = aiRiskBandForSuccessPercent(pct);
  if (band !== opts.risk) return false;
  if (opts.risk === "hard") {
    const floor = hackTimeFloorMinutes(opts.targetKind);
    const stealMin = stealMinutes(sec, opts.attackerSpeed, floor);
    if (stealMin >= AI_HARD_STEAL_MAX_DAYS * 24 * 60) return false;
  }
  return true;
}

/** True when band counts form a soft→elite pyramid (non-increasing). */
export function isSecurityPyramid(
  counts: Partial<Record<SecurityBandId, number>>,
): boolean {
  const seq = SECURITY_BAND_IDS.map((id) => counts[id] ?? 0);
  for (let i = 1; i < seq.length; i++) {
    if (seq[i]! > seq[i - 1]!) return false;
  }
  return seq[0]! > 0 && SECURITY_BAND_IDS.every((id) => (counts[id] ?? 0) >= 1);
}

export function hackTimeFloorMinutes(targetKind: TargetKind): number {
  if (targetKind === "company" || targetKind === "state") {
    return HACK_TIME_FLOOR_HARD_MIN;
  }
  return HACK_TIME_FLOOR_PLAYER_MIN;
}

/**
 * Base steal raw minutes (no STEAL_TIME_MULT): 120 × Sec / V.
 * Used by scam/disinfo duration curves; steal applies {@link STEAL_TIME_MULT} on top.
 */
export function stealRawMinutes(secTarget: number, speed: number): number {
  const v = Math.max(NO_SERVER_AXIS_STAT, speed);
  const sec = Math.max(0, secTarget);
  return (HACK_TIME_SEC_PER_SPEED * sec) / v;
}

/**
 * Steal duration in minutes: max(floor, steal_raw × {@link STEAL_TIME_MULT}).
 */
export function stealMinutes(
  secTarget: number,
  speed: number,
  floorMinutes: number,
): number {
  return Math.max(
    floorMinutes,
    stealRawMinutes(secTarget, speed) * STEAL_TIME_MULT,
  );
}

/**
 * Scam duration in minutes: clamp(ceil(steal_raw / divisor), 1, 5).
 * Short window (~1–5 min); floors for company/state do **not** apply.
 * `floorMinutes` is ignored (kept for call-site compatibility).
 */
export function scamMinutes(
  secTarget: number,
  speed: number,
  _floorMinutes?: number,
): number {
  const raw = stealRawMinutes(secTarget, speed);
  const scaled = Math.ceil(raw / SCAM_RAW_TO_MINUTES_DIVISOR);
  return Math.min(
    SCAM_DURATION_MAX_MINUTES,
    Math.max(SCAM_DURATION_MIN_MINUTES, scaled),
  );
}

/**
 * Disinfo duration: max(floor, steal_raw × {@link DISINFO_TIME_MULT}).
 * Unchanged from the pre-scam-v2 curve (does not use the short scam window).
 */
export function disinfoMinutes(
  secTarget: number,
  speed: number,
  floorMinutes: number,
): number {
  return Math.max(
    floorMinutes,
    stealRawMinutes(secTarget, speed) * DISINFO_TIME_MULT,
  );
}

export function hackDurationMinutes(opts: {
  hackType: HackType;
  secTarget: number;
  speed: number;
  targetKind: TargetKind;
}): number {
  const floor = hackTimeFloorMinutes(opts.targetKind);
  if (opts.hackType === "scam") {
    return scamMinutes(opts.secTarget, opts.speed, floor);
  }
  if (opts.hackType === "disinfo") {
    return disinfoMinutes(opts.secTarget, opts.speed, floor);
  }
  return stealMinutes(opts.secTarget, opts.speed, floor);
}

/**
 * Base success chance from Power vs target Sec (no job perk).
 * Peer (Sec≈P) ≈ 74–80%; asymptotes 0 / 1.
 * Scam / disinfo use this as-is; Steal uses {@link stealSuccessChance}.
 */
export function hackSuccessChance(power: number, secTarget: number): number {
  const p = Math.max(NO_SERVER_AXIS_STAT, power);
  const sec = Math.max(0, secTarget);
  const ratio = sec / (HACK_SUCCESS_SEC_DIVISOR * p);
  const chance = 1 / (1 + Math.pow(ratio, HACK_SUCCESS_EXPONENT));
  return Math.min(1, Math.max(0, chance));
}

/**
 * Steal success chance: same formula as {@link hackSuccessChance}, floored at 50%.
 */
export function stealSuccessChance(power: number, secTarget: number): number {
  return Math.max(
    STEAL_SUCCESS_CHANCE_FLOOR,
    hackSuccessChance(power, secTarget),
  );
}

/**
 * Approx easy Steal hours vs a soft peer Sec (= own security).
 * Replaces the old fixed 8h / ÷3 placeholders for UI.
 */
export function approxHackHours(opts: {
  hasServer: boolean;
  speedLevel?: number;
  securityLevel?: number;
}): number {
  const speed = axisStat(opts.hasServer, opts.speedLevel ?? 0);
  const sec = playerTargetSecurity(opts.hasServer, opts.securityLevel ?? 0);
  const minutes = stealMinutes(sec, speed, HACK_TIME_FLOOR_PLAYER_MIN);
  return Math.round((minutes / 60) * 100) / 100;
}

/** WorkWorkWork job catalog (alpha numbers — playtest later) */
export const JOB_IDS = [
  "software_engineer",
  "crypto_lover",
  "influencer",
  "network_technician",
  "accountant",
] as const;

export type JobId = (typeof JOB_IDS)[number];

export interface JobDefinition {
  id: JobId;
  name: string;
  /** Full daily salary in in-game money */
  dailySalary: number;
  /** Short EN perk blurb shown on the job board */
  perk: string;
  /** True when the perk is not active in this alpha slice */
  perkDeferred: boolean;
}

export const JOBS: Record<JobId, JobDefinition> = {
  software_engineer: {
    id: "software_engineer",
    name: "Software Engineer",
    dailySalary: 420,
    perk: "−3% hacking times",
    perkDeferred: false,
  },
  crypto_lover: {
    id: "crypto_lover",
    name: "Crypto Lover",
    dailySalary: 500,
    perk: "Investment fee discount (post-MVP)",
    perkDeferred: true,
  },
  influencer: {
    id: "influencer",
    name: "Influencer",
    dailySalary: 330,
    perk: "Feed post chance (deferred until UserFaces feed)",
    perkDeferred: true,
  },
  network_technician: {
    id: "network_technician",
    name: "Network Technician",
    dailySalary: 470,
    perk: "+2% hacking success chance",
    perkDeferred: false,
  },
  accountant: {
    id: "accountant",
    name: "Accountant",
    dailySalary: 390,
    perk: "−3% in-game purchase prices",
    perkDeferred: false,
  },
};

export const JOB_LIST: JobDefinition[] = JOB_IDS.map((id) => JOBS[id]);

/** Partial salary rate when absent for a full game day (00:00 UTC boundary) */
export const SALARY_PARTIAL_RATE = 0.3;
/** Max consecutive absence partials that still pay */
export const SALARY_ABSENCE_CAP_DAYS = 30;

export type LedgerKind =
  | "salary_full"
  | "salary_partial"
  | "store_install"
  | "server_purchase"
  | "server_upgrade"
  | "backup"
  | "scam_loot"
  | "scam_loss"
  | "npc_data_sale"
  | "market_sale"
  | "market_buy"
  | "market_fee"
  | "company_found"
  | "company_invest"
  | "company_seat_open"
  | "company_salary"
  | "ai_agent_buy"
  | "ai_agent_run"
  | "server_upkeep"
  | "bitch_continuous_delete"
  | "bitch_change_all"
  | "dev_cheat";

/**
 * DEV-only MoneyBank grant per click (never auto-applied; NODE_ENV=production
 * hard-off). Enough for BigBlackMarket unlock + server/backup buffer.
 */
export const DEV_MONEY_GRANT = 1_000_000;

export interface LedgerEntry {
  id: string;
  amount: number;
  balanceAfter: number;
  kind: LedgerKind | string;
  memo: string;
  createdAt: string;
}

/** One point on a balance-over-time line chart */
export interface BalancePoint {
  /** YYYY-MM-DD label day (UTC / game day) */
  dayUtc: string;
  /** ISO timestamp used for chronological ordering */
  at: string;
  /** Account / company cash after this ledger row */
  balance: number;
}

/**
 * Build a chronological balance series from ledger rows that carry
 * `balanceAfter`. Prefers `gameDay` for the tick label when present
 * (company cash ledger); otherwise uses the `createdAt` date.
 * Input order does not matter; output is oldest to newest.
 */
export function balanceSeriesFromLedger(
  ledger: ReadonlyArray<{
    balanceAfter: number;
    createdAt: string;
    gameDay?: string | null;
  }>,
): BalancePoint[] {
  const points: BalancePoint[] = [];
  for (const entry of ledger) {
    if (!Number.isFinite(entry.balanceAfter)) continue;
    const fromGame =
      entry.gameDay && /^\d{4}-\d{2}-\d{2}$/.test(entry.gameDay)
        ? entry.gameDay
        : null;
    const dayUtc = fromGame ?? entry.createdAt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayUtc)) continue;
    points.push({
      dayUtc,
      at: entry.createdAt,
      balance: entry.balanceAfter,
    });
  }
  return points.sort((a, b) => {
    if (a.at < b.at) return -1;
    if (a.at > b.at) return 1;
    return a.dayUtc < b.dayUtc ? -1 : a.dayUtc > b.dayUtc ? 1 : 0;
  });
}

export interface EmploymentState {
  activeJobId: JobId | null;
  activeJob: JobDefinition | null;
  lastSalaryGameDay: string | null;
  lastLoginGameDay: string | null;
  salaryAbsenceDays: number;
  todaySalaryPaid: boolean;
}

export interface WorkStatusResponse {
  jobs: JobDefinition[];
  employment: EmploymentState;
  money: number;
  gameDayUtc: string;
  partialRate: number;
  absenceCapDays: number;
  /**
   * Player-company employment summary for WorkWorkWork chrome.
   * Full RO desk is `GET /api/work/employer`.
   */
  playerCompany: {
    role: "none" | "employee" | "owner";
    companyName: string | null;
    canLeave: boolean;
  };
}

export interface TakeJobRequest {
  jobId: JobId;
}

export interface BankSummaryResponse {
  money: number;
  ledger: LedgerEntry[];
  gameDayUtc: string;
  /**
   * Present only when server DEV cheats are active
   * (NODE_ENV=development or DEV_CHEATS=1; never in production).
   */
  devCheats?: boolean;
  /** Amount credited per explicit DEV grant click (only if devCheats). */
  devMoneyGrant?: number;
}

export interface MemoryStatus {
  used: number;
  cap: number;
  full: boolean;
  /** Actions blocked when memory is full */
  blocks: {
    stealData: boolean;
    newBackup: boolean;
    buyData: boolean;
    /** AI Agents — blocked when Disk is full */
    startAi: boolean;
  };
}

export interface StoreAppStatus {
  listing: StoreListing;
  installed: boolean;
  /** Price after Accountant discount (if any) */
  priceNow: number;
}

export interface StoreStatusResponse {
  catalog: StoreAppStatus[];
  installedAppIds: OsAppId[];
  money: number;
  accountantDiscount: boolean;
  memory: MemoryStatus;
  gameDayUtc: string;
}

export interface InstallAppRequest {
  appId: StoreCatalogId;
}

export interface ServerAxisTrackView {
  id: ServerAxisId;
  label: string;
  level: number;
  /** Effective stat (cap for memory; P/V/S value for combat axes) */
  value: number;
  /** Next upgrade list price (null when first server not bought and axis ≠ memory) */
  nextCost: number | null;
  nextCostNow: number | null;
  /** Short EN blurb */
  blurb: string;
}

export interface ServerHubStatusResponse {
  hasServer: boolean;
  money: number;
  memory: MemoryStatus;
  levels: ServerAxesLevels;
  stats: ServerAxesStats;
  axes: ServerAxisTrackView[];
  firstServerCost: number;
  firstServerCostNow: number;
  backupCost: number;
  backupCostNow: number;
  accountantDiscount: boolean;
  /** Approx Steal hours vs peer Sec (= own security) */
  approxEasyHackHours: number;
  lastBackupAt: string | null;
  backupCount: number;
  gameDayUtc: string;
}

export type HackType = "steal_data" | "scam" | "disinfo";
export type TargetKind = "npc" | "player" | "company" | "state";

/** BigBlackMarket listing lifetime (clock-global) */
export const MARKET_LISTING_TTL_DAYS = 7;

export type MarketListingStatus = "active" | "sold" | "expired" | "cancelled";

export interface MarketListing {
  id: string;
  sellerAccountId: string;
  sellerNick: string;
  packetId: string;
  subjectKind: TargetKind;
  subjectId: string;
  subjectLabel: string;
  dataQty: number;
  price: number;
  status: MarketListingStatus;
  createdAt: string;
  expiresAt: string;
  /** True when the viewer owns this listing */
  mine: boolean;
}

/** @deprecated Prefer MarketListing */
export type MarketListingStub = MarketListing;

export interface MarketPacketOption {
  id: string;
  subjectLabel: string;
  subjectKind: TargetKind;
  qty: number;
  usableForScamSale: boolean;
  /** Already listed on an active BM announcement */
  listed: boolean;
}

export interface MarketStatusResponse {
  installed: boolean;
  listings: MarketListing[];
  /** Packets the viewer can list (still in memory; not already listed) */
  listablePackets: MarketPacketOption[];
  money: number;
  memory: MemoryStatus;
  gameDayUtc: string;
  listingTtlDays: number;
  /** Buyer + seller fee rate (e.g. 0.02 = 2% each side) */
  feeRate: number;
  note: string;
}

export interface CreateMarketListingRequest {
  packetId: string;
  /** Free seller price in in-game money (integer ≥ 0) */
  price: number;
}

export interface CancelMarketListingRequest {
  listingId: string;
}

export interface StealDataHookRequest {
  targetId?: string;
}

export interface BuyDataHookRequest {
  listingId: string;
}

/** H4CK economy constants */
export const NPC_DATA_SALE_PRICE_PER_UNIT = 100;
/** Inclusive steal yield range — independent of target difficulty/band */
export const STEAL_QTY_MIN = 10;
export const STEAL_QTY_MAX = 20;
/**
 * @deprecated Scam v2: no floor payout. Kept so old clients reading
 * `constants.scamMinTake` still parse; server ignores it for take math.
 */
export const SCAM_MIN_TAKE = 0;
/**
 * @deprecated Removed in scam v2 — contradicted the 25% packet curve
 * (e.g. 25% of a rich nation would exceed 5k). Always 0 / unused.
 */
export const SCAM_SOFTCAP = 0;
/**
 * Scam v2 logarithmic take on available victim money:
 * `pct = SCAM_PCT_MIN + (SCAM_PCT_CAP - SCAM_PCT_MIN) × ln(n) / ln(SCAM_PACKETS_FOR_CAP)`
 * with n clamped to 1..SCAM_PACKETS_FOR_CAP.
 * → 1 packet = 1%, 1000 packets = 25%. N=0 → scam forbidden (not 0%).
 */
export const SCAM_PCT_MIN = 0.01;
export const SCAM_PCT_CAP = 0.25;
export const SCAM_PACKETS_FOR_CAP = 1000;
/** @deprecated Linear 0.5%/pkt curve removed; scam uses {@link scamPctFromPackets}. */
export const SCAM_PCT_PER_PACKET = SCAM_PCT_MIN;
/**
 * @deprecated Nation/state legacy flat % removed — nations use packet formula.
 */
export const SCAM_PCT_NO_SERVER = 0.05;
/** @deprecated Nation/state legacy flat % removed */
export const SCAM_PCT_FIRST_SERVER = 0.1;

/**
 * Nation daily recharge: floor(23% × Σ daily production of companies seated there).
 * The 23% is **not** deducted from company cash.
 */
export const NATION_DAILY_FROM_COMPANY_PROD_FRAC = 0.23;
export const NETWORK_TECH_SUCCESS_BONUS = 0.02;
export const SOFTWARE_ENGINEER_TIME_FACTOR = 0.97;
/** Newbie PvP: protected while total data &lt; this, until play-day cap */
export const NEWBIE_DATA_THRESHOLD = 50;
export const NEWBIE_PROTECTION_DAYS = 30;

export type HackJobStatus =
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled_by_police";

export interface HackTargetEstimate {
  successChance: number;
  /** Planned job length from attacker Speed / target Sec (ms) */
  durationMs: number;
  /** Scam preview: usable packet qty held on this target */
  packetsHeld?: number;
  /** Scam preview: expected take fraction (0–SCAM_PCT_CAP) */
  scamPct?: number;
  /** Scam preview: estimated payout from current known balance */
  estimatedPayout?: number;
}

export interface HackTarget {
  id: string;
  kind: TargetKind;
  label: string;
  /** Present for seeded world targets */
  difficulty?: number;
  /**
   * Geopolitics temp power for nation/state targets
   * (`alleati×5 + amici + aziende`). Used for nation list sort / UI meta.
   */
  power?: number;
  /** Player-facing newbie shield */
  protected?: boolean;
  protectionReason?: string | null;
  /** Whether attacker already holds a usable packet on this subject */
  hasUsableIntel?: boolean;
  /** Preview odds + duration for Steal / Scam / Disinfo (attacker stats applied) */
  estimates?: {
    steal_data: HackTargetEstimate;
    scam: HackTargetEstimate;
    disinfo?: HackTargetEstimate;
  };
}

/** UI / search category for H4CK target picker (maps onto TargetKind). */
export type HackTargetCategory = "person" | "company" | "nation";

export interface H4ckTargetSearchResponse {
  category: HackTargetCategory;
  query: string;
  results: HackTarget[];
}

export interface DataPacketView {
  id: string;
  subjectKind: TargetKind;
  subjectId: string;
  subjectLabel: string;
  qty: number;
  source: string;
  usableForScamSale: boolean;
  stillOccupiesMemory: boolean;
  /** Protected from police confiscation by a Backup snapshot */
  backedUp: boolean;
  obtainedAt: string;
  /** NPC sale quote = 100 × qty when usable */
  npcSaleQuote: number;
}

export interface HackJobView {
  id: string;
  hackType: HackType;
  targetKind: TargetKind;
  targetId: string;
  targetLabel: string;
  status: HackJobStatus;
  startedAt: string;
  endsAt: string;
  completedAt: string | null;
  successChance: number;
  result: Record<string, unknown> | null;
  missionId: string | null;
  /** Set when the job belongs to an AI agent (null = manual) */
  agentId?: string | null;
  /** Heat multiplier on fail (default 1; agents use AI_AGENT_HEAT_SCALE = 1) */
  heatScale?: number;
  /** Disinfo product sector (hackType=disinfo) */
  disinfoSectorId?: string | null;
  /** Disinfo push direction (hackType=disinfo) */
  disinfoDirection?: "up" | "down" | null;
}

export interface AiAgentView {
  id: string;
  slotIndex: number;
  status: AiAgentStatus;
  action: AiAgentAction | null;
  riskBand: AiAgentRiskBand | null;
  durationDays: number | null;
  prepaidCost: number | null;
  runStartedAt: string | null;
  runEndsAt: string | null;
  stopReason: string | null;
  /** Current running job for this agent, if any */
  activeJob: HackJobView | null;
  /** Scam follow-up after steal-easy when no intel existed */
  pendingScamTargetLabel: string | null;
  /**
   * Successful loot events (data packets or scam money) during the current run.
   * Drives per-agent working-viz density. Zero when idle.
   * Disinfo successes also count (preference shifts).
   */
  runLootEvents: number;
  /**
   * Recent settled objectives for this agent (newest first), capped at
   * AI_AGENT_HISTORY_CAP. Derived from completed hack_jobs.
   */
  history: AiAgentHistoryEntry[];
  /** Fixed disinfo target nation (action=disinfo) */
  disinfoNationId?: string | null;
  /** Fixed disinfo product sector (action=disinfo) */
  disinfoSectorId?: string | null;
  /** Fixed disinfo direction (action=disinfo) */
  disinfoDirection?: "up" | "down" | null;
}

export interface AiAgentsStatusResponse {
  installed: boolean;
  money: number;
  memory: MemoryStatus;
  agents: AiAgentView[];
  ownedCount: number;
  /**
   * Soft numeric ceiling for purchase cost safety (no gameplay roster cap).
   * null = treat as unlimited in UI.
   */
  maxAgents: number | null;
  /** Cost to buy the next agent; null when next slot overflows safe int */
  nextAgentCost: number | null;
  constants: {
    /** Same as maxAgents — overflow soft cap, not a gameplay max of 10 */
    maxAgents: number | null;
    heatScale: number;
    runDaysMin: number;
    runDaysMax: number;
    runCostDay1: number;
    runCostDay30: number;
    costRadix: number;
    /** Preview costs for slots 1..safeMax (slot 1 = 0) */
    purchaseCosts: number[];
  };
  gameDayUtc: string;
  policeLocked: boolean;
}

export interface BuyAiAgentRequest {
  /** Ignored — server assigns next slot */
  confirm?: boolean;
}

export interface ActivateAiAgentRequest {
  agentId: string;
  action: AiAgentAction;
  /** Required for steal/scam; ignored for disinfo (stored as mid). */
  riskBand?: AiAgentRiskBand;
  durationDays: number;
  /** Required when action=disinfo — nation id from world seed. */
  nationId?: string;
  /** Required when action=disinfo — industry sector id. */
  sectorId?: string;
  /** Required when action=disinfo — preference push. */
  direction?: "up" | "down";
}

export interface StopAiAgentRequest {
  agentId: string;
}

/** Daily holder snapshot for the B.I.T.C.H. stacked-area chart */
export interface BitchHolderSnapshot {
  dayUtc: string;
  people: number;
  companies: number;
  nations: number;
}

export interface BitchHolderCounts {
  people: number;
  companies: number;
  nations: number;
}

export interface BitchStatusResponse {
  installed: boolean;
  money: number;
  scanEnabled: boolean;
  continuousDeleteEnabled: boolean;
  /** ISO when continuous delete was last turned ON (billing anchor) */
  continuousDeleteOnAt: string | null;
  /** ISO of last continuous-delete fee charge */
  lastBilledAt: string | null;
  holders: BitchHolderCounts;
  history: BitchHolderSnapshot[];
  constants: {
    unlockPrice: number;
    continuousDeleteFee: number;
    changeAllCost: number;
    deletePerHourMin: number;
    deletePerHourMax: number;
  };
  gameDayUtc: string;
  policeLocked: boolean;
}

export interface H4ckStatusResponse {
  installed: boolean;
  money: number;
  memory: MemoryStatus;
  /** Heat / tracking bar 0–1 (decay applied) */
  tracking: number;
  /** ISO lock end when police raid is active */
  policeLockUntil: string | null;
  hasServer: boolean;
  levels: ServerAxesLevels;
  stats: ServerAxesStats;
  /** Approx Steal hours vs peer Sec (= own security) */
  approxEasyHackHours: number;
  activeJob: HackJobView | null;
  packets: DataPacketView[];
  targets: HackTarget[];
  constants: {
    npcSalePerUnit: number;
    /** @deprecated Always 0 — scam v2 has no floor */
    scamMinTake: number;
    /** @deprecated Always 0 — softcap removed (contradicted 25% curve) */
    scamSoftcap: number;
    /** @deprecated Use scamPctMin / scamPctCap */
    scamPct: number;
    /** @deprecated Linear per-packet; prefer scamPctMin + log curve */
    scamPctPerPacket: number;
    scamPctMin: number;
    scamPctCap: number;
    scamPacketsForCap: number;
    newbieDataThreshold: number;
    newbieProtectionDays: number;
    /** @deprecated Equal-peer / NPC baseline; prefer heatFailRanges */
    trackingFailBump: number;
    /** Continuous fail-heat ranges by target kind (fraction of bar) */
    heatFailRanges: {
      player: { min: number; equal: number; max: number };
      company: { min: number; equal: number; max: number };
      state: { min: number; equal: number; max: number };
      npc: number;
    };
    trackingDecayMs: number;
    policeLockBaseMs: number;
    policeLockCapMs: number;
  };
  /** Filled by Gambero slice — mission-only assigned target */
  gamberoMissionTargetId: string | null;
  /** Active post-onboarding daily job target (NPC), if any */
  gamberoDailyTargetId: string | null;
  gamberoDailyTargetLabel: string | null;
  /** EN objective text for the active daily, e.g. "Steal data" */
  gamberoDailyObjectiveLabel: string | null;
  gameDayUtc: string;
  playDays: number;
  /**
   * Present only when server DEV cheats are active
   * (NODE_ENV=development or DEV_CHEATS=1; never in production).
   * Enables force-complete / force-fail controls in the H4CK UI.
   */
  devCheats?: boolean;
}

/** Shell chrome — heat bar + police lock (no salary side effects) */
export interface OsStatusResponse {
  tracking: number;
  policeLockUntil: string | null;
  policeLocked: boolean;
  gameDayUtc: string;
  nowUtc: string;
}

export interface StartHackRequest {
  hackType: HackType;
  targetId: string;
  targetKind: TargetKind;
  /** Required for scam — which usable packet to leverage (not consumed) */
  packetId?: string;
  /** Required for disinfo — industry product sector */
  sectorId?: string;
  /** Required for disinfo — push preference up or down */
  direction?: "up" | "down";
}

export interface SellNpcRequest {
  packetId: string;
}

export interface StartAiHookRequest {
  /** Optional agent id (legacy hook; prefer /api/ai-agents) */
  agentId?: string;
}

/**
 * Scam take fraction from packets held on the target (log curve).
 * n=0 → 0 (scam must not start). n clamped to 1..1000:
 * `1% + 24% × ln(n) / ln(1000)` → 1% at n=1, 25% at n=1000.
 */
export function scamPctFromPackets(packetQty: number): number {
  const raw = Math.max(0, Math.floor(packetQty));
  if (raw <= 0) return 0;
  const n = Math.min(SCAM_PACKETS_FOR_CAP, raw);
  if (n <= 1) return SCAM_PCT_MIN;
  const span = SCAM_PCT_CAP - SCAM_PCT_MIN;
  const t = Math.log(n) / Math.log(SCAM_PACKETS_FOR_CAP);
  return SCAM_PCT_MIN + span * t;
}

/**
 * How many packets a successful scam consumes: min(held, SCAM_PACKETS_FOR_CAP).
 * All packets that counted toward the % are removed on success.
 */
export function scamPacketsConsumed(packetQty: number): number {
  return Math.min(
    SCAM_PACKETS_FOR_CAP,
    Math.max(0, Math.floor(packetQty)),
  );
}

/**
 * Scam take from victim **available** money (wallet / company cash /
 * world_targets.money — not invested positions outside that balance):
 * `floor(balance × scamPctFromPackets(N))`, no floor, no softcap.
 * N=0 → 0 (caller must refuse start).
 */
export function computeScamTake(
  victimBalance: number,
  packetQty: number,
): number {
  if (victimBalance <= 0) return 0;
  if (packetQty <= 0) return 0;
  const pct = scamPctFromPackets(packetQty);
  if (pct <= 0) return 0;
  return Math.min(victimBalance, Math.floor(victimBalance * pct));
}

/**
 * @deprecated Nations use {@link computeScamTake} + packets. Kept for smoke
 * compatibility; identical to packet formula with N=0 → 0.
 */
export function computeScamTakeLegacy(
  victimBalance: number,
  _hasServer: boolean,
): number {
  void _hasServer;
  return computeScamTake(victimBalance, 0);
}

/** Nation money added from seated company daily production (not deducted). */
export function nationDailyRechargeFromCompanyProd(
  companyDailyProductionSum: number,
): number {
  const sum = Math.max(0, Math.floor(companyDailyProductionSum));
  if (sum <= 0) return 0;
  return Math.floor(sum * NATION_DAILY_FROM_COMPANY_PROD_FRAC);
}

export function npcSalePrice(qty: number): number {
  return NPC_DATA_SALE_PRICE_PER_UNIT * qty;
}

/**
 * Authoritative steal packet yield: uniform integer in
 * [{@link STEAL_QTY_MIN}, {@link STEAL_QTY_MAX}] inclusive.
 * Independent of target difficulty / seed `data_stock`.
 */
export function rollStealPacketQty(random: () => number = Math.random): number {
  const span = STEAL_QTY_MAX - STEAL_QTY_MIN + 1;
  return STEAL_QTY_MIN + Math.floor(random() * span);
}

/** UserFaces nick rules (alpha) */
export const USERFACES_NICK_MIN = 3;
export const USERFACES_NICK_MAX = 24;
export const USERFACES_NICK_PATTERN = /^[A-Za-z0-9_]+$/;
export const USERFACES_BIO_MAX = 160;
export const CHAT_MESSAGE_MAX = 500;
/** Soft client/server rate: one outbound chat message per second */
export const CHAT_SEND_MIN_INTERVAL_MS = 1000;

export const REPORT_REASONS = [
  "spam",
  "harassment",
  "scam",
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface UserFacesProfile {
  accountId: string;
  nick: string;
  bio: string;
  fame: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserFacesMeResponse {
  profile: UserFacesProfile | null;
  mutedNicks: string[];
  blockedNicks: string[];
  /** Feed posts deferred until post-alpha */
  feedAvailable: false;
}

export interface UpsertProfileRequest {
  nick: string;
  bio?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderNick: string;
  body: string;
  createdAt: string;
}

export interface ChatConversationSummary {
  id: string;
  peerNick: string;
  peerAccountId: string;
  lastMessage: ChatMessage | null;
  muted: boolean;
  blocked: boolean;
  updatedAt: string;
}

export interface ConversationsResponse {
  conversations: ChatConversationSummary[];
}

export interface OpenConversationRequest {
  nick: string;
}

export interface SendChatMessageRequest {
  body: string;
}

export interface MessagesResponse {
  messages: ChatMessage[];
}

export interface MuteBlockRequest {
  nick: string;
}

export interface ReportRequest {
  nick: string;
  reason: ReportReason;
  note?: string;
  messageId?: string;
}

export interface SearchProfilesResponse {
  results: Array<Pick<UserFacesProfile, "nick" | "bio" | "fame">>;
}

/** OS shell notification kinds (idle events + chat) */
export const OS_NOTIFICATION_KINDS = [
  "hack_complete",
  "salary",
  "chat_message",
  "police_lock",
  "system",
] as const;

export type OsNotificationKind = (typeof OS_NOTIFICATION_KINDS)[number];

/** Deep-link payload — chat opens UserFaces on a conversation */
export interface OsNotificationHref {
  app: OsAppId;
  conversationId?: string;
  peerNick?: string;
}

export interface OsNotification {
  id: string;
  kind: OsNotificationKind;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  href: OsNotificationHref | null;
  meta: Record<string, unknown> | null;
}

export interface NotificationsListResponse {
  notifications: OsNotification[];
  unreadCount: number;
}

/**
 * Equal-peer / NPC baseline fail bump (~10% of bar).
 * Prefer {@link heatFailBumpForTarget} for Steal/Scam fails.
 */
export const TRACKING_FAIL_BUMP = 0.1;
/** Full → empty heat decay window (global clock) */
export const TRACKING_DECAY_MS = 7 * 24 * 60 * 60 * 1000;
/** Heat after a police raid (then continues decaying) */
export const TRACKING_AFTER_POLICE = 0.5;

/** Player fail heat: weaker ~5%, equal ~10%, much stronger → 30% */
export const HEAT_PLAYER_MIN = 0.05;
export const HEAT_PLAYER_EQUAL = 0.1;
export const HEAT_PLAYER_MAX = 0.3;
/** Company fail heat range (level = avg employee level) */
export const HEAT_COMPANY_MIN = 0.2;
export const HEAT_COMPANY_EQUAL = 0.26;
export const HEAT_COMPANY_MAX = 0.5;
/** State fail heat range (temp power formula) */
export const HEAT_STATE_MIN = 0.5;
export const HEAT_STATE_EQUAL = 0.6;
export const HEAT_STATE_MAX = 1.0;
/**
 * Target/attacker level ratio at which heat reaches the kind max.
 * Continuous piecewise-linear gradient (no discrete tiers).
 */
export const HEAT_MUCH_STRONGER_RATIO = 3;
/**
 * Alpha proxy: company “avg employee level” ≈ data_stock × this
 * until real employment exists.
 */
export const COMPANY_LEVEL_PER_DATA_STOCK = 5;

export interface HeatFailRange {
  min: number;
  equal: number;
  max: number;
}

export const HEAT_FAIL_RANGES = {
  player: {
    min: HEAT_PLAYER_MIN,
    equal: HEAT_PLAYER_EQUAL,
    max: HEAT_PLAYER_MAX,
  },
  company: {
    min: HEAT_COMPANY_MIN,
    equal: HEAT_COMPANY_EQUAL,
    max: HEAT_COMPANY_MAX,
  },
  state: {
    min: HEAT_STATE_MIN,
    equal: HEAT_STATE_EQUAL,
    max: HEAT_STATE_MAX,
  },
  npc: TRACKING_FAIL_BUMP,
} as const satisfies {
  player: HeatFailRange;
  company: HeatFailRange;
  state: HeatFailRange;
  npc: number;
};

/** Police lock: 30 min base */
export const POLICE_LOCK_BASE_MS = 30 * 60 * 1000;
/** +1 min per 10 confiscated data units */
export const POLICE_LOCK_PER_10_DATA_MS = 60 * 1000;
/** Cap 3 hours */
export const POLICE_LOCK_CAP_MS = 3 * 60 * 60 * 1000;

/**
 * Lock duration from confiscated data qty.
 * 30 min + 1 min per 10 units, capped at 3h.
 */
export function policeLockDurationMs(confiscatedQty: number): number {
  const qty = Math.max(0, Math.floor(confiscatedQty));
  const extra = Math.floor(qty / 10) * POLICE_LOCK_PER_10_DATA_MS;
  return Math.min(POLICE_LOCK_CAP_MS, POLICE_LOCK_BASE_MS + extra);
}

/**
 * Apply linear heat decay from a stored value + timestamp.
 * Full bar cools to 0 across TRACKING_DECAY_MS with no new fails.
 */
export function decayTracking(
  tracking: number,
  updatedAtMs: number,
  nowMs: number,
  decayWindowMs: number = TRACKING_DECAY_MS,
): number {
  if (tracking <= 0) return 0;
  if (decayWindowMs <= 0) return Math.min(1, Math.max(0, tracking));
  const elapsed = Math.max(0, nowMs - updatedAtMs);
  const next = tracking - elapsed / decayWindowMs;
  return Math.min(1, Math.max(0, next));
}

/**
 * Player “level” for heat + Gambero peer matching = total data in memory.
 */
export function playerLevelFromData(memoryUsed: number): number {
  return Math.max(0, Math.floor(memoryUsed));
}

/**
 * targetLevel / attackerLevel (attacker floor 1 so 0-data newbies still compare).
 */
export function relativeLevelRatio(
  attackerLevel: number,
  targetLevel: number,
): number {
  const atk = Math.max(1, attackerLevel);
  const tgt = Math.max(0, targetLevel);
  return tgt / atk;
}

/**
 * Continuous fail-heat bump from relative strength within a kind range.
 * Anchors: weaker → min, equal (ratio 1) → equal, much stronger → max.
 */
export function heatFailBumpFromRelative(
  attackerLevel: number,
  targetLevel: number,
  range: HeatFailRange,
  muchStrongerRatio: number = HEAT_MUCH_STRONGER_RATIO,
): number {
  const ratio = relativeLevelRatio(attackerLevel, targetLevel);
  const strong = Math.max(1.0001, muchStrongerRatio);
  let bump: number;
  if (ratio <= 1) {
    bump = range.min + (range.equal - range.min) * ratio;
  } else if (ratio >= strong) {
    bump = range.max;
  } else {
    const t = (ratio - 1) / (strong - 1);
    bump = range.equal + (range.max - range.equal) * t;
  }
  return Math.min(range.max, Math.max(range.min, bump));
}

/**
 * Temp state power until live geopolitics:
 * `power = (alleati × 5) + stati_amici + aziende_nel_territorio`.
 * Alpha callers pass precomputed power (or a documented proxy).
 */
export function stateTempPower(parts: {
  allies: number;
  friendlyStates: number;
  companiesInTerritory: number;
}): number {
  const allies = Math.max(0, Math.floor(parts.allies));
  const friends = Math.max(0, Math.floor(parts.friendlyStates));
  const companies = Math.max(0, Math.floor(parts.companiesInTerritory));
  return allies * 5 + friends + companies;
}

/** State power from shared geopolitics seed (ally cliques + friends + NPC company). */
export function statePowerFromSeed(nationId: WorldNationId): number {
  return stateTempPower(statePowerPartsFromSeed(nationId));
}

/**
 * Alpha company level proxy when no employee rows exist yet.
 * Real rule: average of employee player levels (memory_used).
 */
export function companyLevelFromDataStock(
  dataStock: number,
  perStock: number = COMPANY_LEVEL_PER_DATA_STOCK,
): number {
  return Math.max(1, Math.floor(Math.max(0, dataStock) * perStock));
}

/**
 * Fail heat bump by target kind. NPC stays at equal-peer baseline.
 * Server security level is **not** blended into heat yet (future).
 */
export function heatFailBumpForTarget(
  kind: TargetKind,
  attackerLevel: number,
  targetLevel: number,
): number {
  if (kind === "npc") return HEAT_FAIL_RANGES.npc;
  return heatFailBumpFromRelative(
    attackerLevel,
    targetLevel,
    HEAT_FAIL_RANGES[kind],
  );
}

/** WebSocket client → server envelopes */
export type WsClientMessage =
  | { type: "ping" }
  | { type: "chat.send"; conversationId: string; body: string };

/** WebSocket server → client envelopes */
export type WsServerMessage =
  | { type: "pong"; nowUtc: string }
  | { type: "ready"; accountId: string }
  | { type: "error"; error: string }
  | { type: "chat.message"; message: ChatMessage }
  | { type: "chat.sent"; message: ChatMessage }
  | { type: "notification"; notification: OsNotification }
  | { type: "notifications.unread"; unreadCount: number }
  /** Missed notifications while offline / disconnected (newest first). */
  | {
      type: "notifications.catchup";
      notifications: OsNotification[];
      unreadCount: number;
    };

/** Gambero system NPC (UserFaces nick — same EN/IT) */
export const GAMBERO_NICK = "Gambero";
/** Stable system account id for Gambero (seeded by migration 007) */
export const GAMBERO_ACCOUNT_ID = "a0000000-0000-4000-8000-000000000001";

/** Early onboarding Steal/Scam target — soft NPC (Sec 2, ~4 h Steal without server) */
export const GAMBERO_STEAL_TARGET_ID = "npc-cafe-wifi";
export const GAMBERO_STEAL_TARGET_LABEL = "CafeWiFi_NPC";
export const GAMBERO_STEAL_TARGET_KIND = "npc" as const;

/**
 * Onboarding mission after first server — ambitious company.
 * CivicNet Domo (Sec 100) is intentionally hard without upgrades; not a "soft" bite.
 */
export const GAMBERO_MISSION_TARGET_ID = "company-civicnet-domo";
export const GAMBERO_MISSION_TARGET_LABEL = "CivicNet Domo";
export const GAMBERO_MISSION_TARGET_KIND = "company" as const;

export const GAMBERO_ONBOARDING_STEPS = [
  "work",
  "hack_app",
  "steal",
  "scam",
  "server",
  "mission",
  "backup",
  "police",
  "done",
] as const;

export type GamberoOnboardingStep = (typeof GAMBERO_ONBOARDING_STEPS)[number];

/** Message keys from docs/gambero-copy.md (EN day-1) */
export const GAMBERO_MESSAGE_KEYS = [
  "onb.work.01",
  "onb.work.02",
  "onb.hack_app.01",
  "onb.hack_app.02",
  "onb.steal.01",
  "onb.steal.02",
  "onb.scam.01",
  "onb.scam.02",
  "onb.mission.01",
  "onb.mission.02",
  "onb.server.01",
  "onb.server.02",
  "onb.backup.01",
  "onb.backup.02",
  "onb.police.01",
  "onb.police.02",
] as const;

export type GamberoMessageKey = (typeof GAMBERO_MESSAGE_KEYS)[number];

export interface GamberoOnboardingStatus {
  step: GamberoOnboardingStep;
  messagesSent: GamberoMessageKey[];
  missionTargetId: string | null;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
}

/** Post-onboarding daily job objectives (NPC-only; no peer matching). */
export const GAMBERO_DAILY_OBJECTIVES = ["steal", "steal_then_scam"] as const;
export type GamberoDailyObjective = (typeof GAMBERO_DAILY_OBJECTIVES)[number];

export interface GamberoDailyTemplate {
  id: string;
  targetId: string;
  targetLabel: string;
  objective: GamberoDailyObjective;
  rewardMoney: number;
  /** Short EN brief (chat flavor; envelope uses objective + target) */
  brief: string;
}

/**
 * Rotating NPC daily jobs from docs/gambero-copy.md.
 * Fame rewards intentionally omitted (fame on hold).
 * daily.04 uses the Hillcroft NPC fallback — no peer 80–120% matching.
 */
export const GAMBERO_DAILY_TEMPLATES: readonly GamberoDailyTemplate[] = [
  {
    id: "daily.01",
    targetId: "company-civicnet-domo",
    targetLabel: "CivicNet Domo",
    objective: "steal",
    rewardMoney: 400,
    brief:
      "Domo's civic portals leave the cookies on the counter. Nibble the packets before lunch.",
  },
  {
    id: "daily.02",
    targetId: "company-heliora-ethica",
    targetLabel: "Heliora Ethica Labs",
    objective: "steal_then_scam",
    rewardMoney: 600,
    brief:
      "Amaran's polite labs keep polite books. Be impolite. Steal, then Scam the same desk.",
  },
  {
    id: "daily.03",
    targetId: "company-coralreach",
    targetLabel: "Coralreach Fisheries",
    objective: "steal",
    rewardMoney: 350,
    brief:
      "Island fisheries, walls made of hope and wet rope. Scoop the data; don't drown in heat.",
  },
  {
    id: "daily.04",
    targetId: "company-hillcroft-foods",
    targetLabel: "Hillcroft Niche Foods",
    objective: "steal",
    rewardMoney: 500,
    brief:
      "A soft desk roughly your height in the data pool. Borrow their packets. They won't like you. I might.",
  },
  {
    id: "daily.05",
    targetId: "company-frontier-korr",
    targetLabel: "Frontier Korr Security",
    objective: "steal",
    rewardMoney: 550,
    brief:
      "Border contractor, loud boots, soft firewall. Steal first. Scam if their wallet looks lonely.",
  },
] as const;

export function gamberoDailyObjectiveLabel(
  objective: GamberoDailyObjective,
): string {
  if (objective === "steal_then_scam") return "Steal data, then Scam";
  return "Steal data";
}

export interface GamberoDailyJobView {
  id: string;
  gameDay: string;
  templateId: string;
  targetId: string;
  targetLabel: string;
  objective: GamberoDailyObjective;
  objectiveLabel: string;
  rewardMoney: number;
  status: "offered" | "completed";
  stealDone: boolean;
  scamDone: boolean;
  offeredAt: string;
  completedAt: string | null;
}

export * from "./sectors.js";
export * from "./world.js";
export * from "./entrepeniour.js";
export * from "./globalnews23.js";
export * from "./disinfo.js";
