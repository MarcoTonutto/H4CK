/**
 * ServerHub axes (Disk/CPU/Bandwidth/Firewall): caps, upgrade costs, upkeep, target Sec helpers, and status API.
 */

import { roundUpgradeListPrice } from "./upgrade-price.js";
import {
  STEAL_LOOT_MAX_LEVEL,
  stealLootUpgradeCost,
  stealQtyMaxForLevel,
  stealQtyMinForLevel,
} from "./steal-loot.js";

/**
 * ServerHub economy — five axes.
 * API/DB ids: memory | power | speed | security | loot.
 * EN UI labels: Disk | CPU | Bandwidth | Firewall | Data Yield.
 */
export const MEMORY_CAP_NO_SERVER = 100;
export const MEMORY_CAP_FIRST_SERVER = 1000;
export const MEMORY_CAP_PER_LEVEL = 5;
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

export type ServerAxisId =
  | "memory"
  | "power"
  | "speed"
  | "security"
  | "loot";

/** EN display names for ServerHub tracks. */
export const SERVER_AXIS_LABELS = {
  memory: "Disk",
  power: "CPU",
  speed: "Bandwidth",
  security: "Firewall",
  loot: "Data Yield",
} as const satisfies Record<ServerAxisId, string>;

export interface ServerAxesLevels {
  memoryLevel: number;
  powerLevel: number;
  speedLevel: number;
  securityLevel: number;
  /** Data Yield: widens personal steal qty (not crawlers, not syndicate group). */
  lootLevel: number;
}

export interface ServerAxesStats {
  power: number;
  speed: number;
  security: number;
  memoryCap: number;
}

export function isMemoryFull(used: number, cap: number): boolean {
  return used >= cap;
}

/**
 * Memory cap from level: 0 → 100; 1 → 1000; each further level ×5.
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
  return roundUpgradeListPrice(
    Math.floor(FIRST_SERVER_COST * Math.pow(MEMORY_COST_MULT, level)),
  );
}

export type CombatAxisId = "power" | "speed" | "security";

/**
 * Cost to raise Power/Speed/Security from `currentLevel` → +1.
 * First upgrade 2200 before list rounding; then ×1.82 for CPU/Firewall, ×1.50 for Bandwidth.
 * The list price is then rounded.
 */
export function axisUpgradeCost(
  currentLevel: number,
  axis: CombatAxisId = "power",
): number {
  const level = Math.max(0, Math.floor(currentLevel));
  const mult =
    axis === "speed" ? SPEED_UPGRADE_COST_MULT : AXIS_UPGRADE_COST_MULT;
  return roundUpgradeListPrice(
    Math.floor(AXIS_UPGRADE_BASE_COST * Math.pow(mult, level)),
  );
}

/**
 * Cost of the next upgrade on any ServerHub axis (Disk uses memory curve;
 * Data Yield uses {@link stealLootUpgradeCost} and may be null at max).
 * Presentation helpers (upgrade viz) use this; it does not change balance.
 */
export function serverHubNextUpgradeCost(
  axis: ServerAxisId,
  currentLevel: number,
): number {
  if (axis === "memory") return memoryUpgradeCost(currentLevel);
  if (axis === "loot") {
    return stealLootUpgradeCost(currentLevel) ?? Number.POSITIVE_INFINITY;
  }
  return axisUpgradeCost(currentLevel, axis);
}

/**
 * Upgrade list price at which ServerHub axis animations stop gaining detail.
 * Not a game balance cap: presentation only.
 */
export const SERVERHUB_VIZ_COST_CAP = 1_000_000_000;

/**
 * First axis level whose next upgrade costs at least {@link SERVERHUB_VIZ_COST_CAP}.
 * Beyond this level the compact upgrade viz keeps the same detail.
 */
export function serverHubVizMaxLevel(axis: ServerAxisId): number {
  if (axis === "loot") return STEAL_LOOT_MAX_LEVEL;
  for (let level = 0; level < 256; level++) {
    if (serverHubNextUpgradeCost(axis, level) >= SERVERHUB_VIZ_COST_CAP) {
      return level;
    }
  }
  return 255;
}

/** Short EN blurb for each ServerHub track. */
export const SERVER_AXIS_BLURBS: Record<ServerAxisId, string> = {
  memory: "Hold more data.",
  power: "Higher chance to succeed on hacks.",
  speed: "Hacks finish faster.",
  security: "Defend against attacks on you.",
  loot: "Steal more data per successful hack.",
};

/** Display value for Data Yield axis (current steal qty range as text helper). */
export function lootAxisDisplayValue(lootLevel: number): string {
  const min = stealQtyMinForLevel(lootLevel);
  const max = stealQtyMaxForLevel(lootLevel);
  return `${min}-${max}`;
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

export interface MemoryStatus {
  used: number;
  cap: number;
  full: boolean;
  /** Actions blocked when memory is full */
  blocks: {
    stealData: boolean;
    newBackup: boolean;
    buyData: boolean;
    /** DataCrawlers: blocked when Disk is full */
    startAi: boolean;
  };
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
  /** Component needed for the next upgrade, or null below level 10. */
  nextComponentKind?: string | null;
  nextComponentLevel?: number | null;
  nextComponentName?: string | null;
  nextComponentOwned?: number;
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
