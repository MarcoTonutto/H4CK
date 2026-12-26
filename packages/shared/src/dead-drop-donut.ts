/**
 * Dead Drop Donut: permanent Interception mitigations.
 * Unlock from Store; upgrade purchases require the app installed.
 * Bought levels stay on the account even if the app is uninstalled,
 * and their effects stay active.
 */

import { roundUpgradeListPrice } from "./upgrade-price.js";

/** Store unlock price (not preinstalled). */
export const DEAD_DROP_DONUT_PRICE = 80_000;

/** Max upgrade level per line (linear 10% reduction each; never to zero). */
export const DEAD_DROP_DONUT_MAX_LEVEL = 5;

/** Fraction removed from the effect per upgrade level (linear). */
export const DEAD_DROP_DONUT_REDUCTION_PER_LEVEL = 0.1;

/**
 * Wallet cost of each upgrade level (1-indexed), identical for all four lines.
 * Level n costs base × 5^(n−1): 20k, 100k, 500k, 2.5M, 12.5M.
 */
export const DEAD_DROP_DONUT_LEVEL_COSTS = [
  20_000, 100_000, 500_000, 2_500_000, 12_500_000,
] as const;

/** Upgrade line ids (API + DB column suffixes). */
export const DEAD_DROP_DONUT_UPGRADE_IDS = [
  "quiet_keys",
  "bot_blanket",
  "quick_cool",
  "soft_restart",
] as const;

export type DeadDropDonutUpgradeId =
  (typeof DEAD_DROP_DONUT_UPGRADE_IDS)[number];

/**
 * Player-facing English names (Marco 2026-12-11).
 * Wire ids stay quiet_keys / bot_blanket / quick_cool / soft_restart
 * so saved levels on player_state keep working.
 */
export const DEAD_DROP_DONUT_UPGRADE_NAMES: Record<
  DeadDropDonutUpgradeId,
  string
> = {
  quiet_keys: "Log Wipe",
  bot_blanket: "Zombie Proxies",
  quick_cool: "Lay Low",
  soft_restart: "Burner Identity",
};

/** One-line English blurbs for the app UI. */
export const DEAD_DROP_DONUT_UPGRADE_BLURBS: Record<
  DeadDropDonutUpgradeId,
  string
> = {
  quiet_keys: "Cuts Interception gain when your own hacks fail.",
  bot_blanket: "Cuts Interception gain when your DataCrawlers fail.",
  quick_cool: "Shortens the Interception cool-down window.",
  soft_restart: "Lowers Interception after a police raid.",
};

export interface DeadDropDonutLevels {
  quietKeys: number;
  botBlanket: number;
  quickCool: number;
  softRestart: number;
}

export const DEAD_DROP_DONUT_ZERO_LEVELS: DeadDropDonutLevels = {
  quietKeys: 0,
  botBlanket: 0,
  quickCool: 0,
  softRestart: 0,
};

export function clampDeadDropDonutLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(
    0,
    Math.min(DEAD_DROP_DONUT_MAX_LEVEL, Math.floor(level)),
  );
}

/**
 * Linear keep-factor for an upgrade level.
 * Level 0 → 1; level 5 → 0.5. Never reaches zero.
 */
export function deadDropDonutKeepFactor(level: number): number {
  const lv = clampDeadDropDonutLevel(level);
  return 1 - DEAD_DROP_DONUT_REDUCTION_PER_LEVEL * lv;
}

/** Wallet cost of the next level (current → current+1), or null at max. */
export function deadDropDonutNextCost(currentLevel: number): number | null {
  const lv = clampDeadDropDonutLevel(currentLevel);
  if (lv >= DEAD_DROP_DONUT_MAX_LEVEL) return null;
  return roundUpgradeListPrice(DEAD_DROP_DONUT_LEVEL_COSTS[lv]!);
}

export function deadDropDonutCanUpgrade(currentLevel: number): boolean {
  return deadDropDonutNextCost(currentLevel) != null;
}

/** Cost of buying level `nth` (1-indexed). */
export function deadDropDonutUpgradeCost(nth: number): number {
  const n = Math.floor(nth);
  if (n < 1 || n > DEAD_DROP_DONUT_MAX_LEVEL) {
    throw new Error(`Dead Drop Donut upgrade index must be 1..${DEAD_DROP_DONUT_MAX_LEVEL}`);
  }
  return roundUpgradeListPrice(DEAD_DROP_DONUT_LEVEL_COSTS[n - 1]!);
}

export function isDeadDropDonutUpgradeId(
  value: string,
): value is DeadDropDonutUpgradeId {
  return (DEAD_DROP_DONUT_UPGRADE_IDS as readonly string[]).includes(value);
}

export function deadDropDonutLevelForId(
  levels: DeadDropDonutLevels,
  id: DeadDropDonutUpgradeId,
): number {
  switch (id) {
    case "quiet_keys":
      return levels.quietKeys;
    case "bot_blanket":
      return levels.botBlanket;
    case "quick_cool":
      return levels.quickCool;
    case "soft_restart":
      return levels.softRestart;
  }
}

/** Apply Log Wipe / Zombie Proxies to a raw Interception bump. */
export function applyDeadDropDonutBumpReduction(
  rawBump: number,
  level: number,
): number {
  const bump = Math.min(1, Math.max(0, rawBump));
  return bump * deadDropDonutKeepFactor(level);
}

export interface DeadDropDonutUpgradeView {
  id: DeadDropDonutUpgradeId;
  name: string;
  blurb: string;
  level: number;
  maxLevel: number;
  /** Current keep-factor (1 = no upgrade). */
  keepFactor: number;
  /** Keep-factor after the next purchase, or null at max. */
  nextKeepFactor: number | null;
  nextCost: number | null;
  canUpgrade: boolean;
}

export function buildDeadDropDonutUpgradeViews(
  levels: DeadDropDonutLevels,
): DeadDropDonutUpgradeView[] {
  return DEAD_DROP_DONUT_UPGRADE_IDS.map((id) => {
    const level = deadDropDonutLevelForId(levels, id);
    const nextCost = deadDropDonutNextCost(level);
    const nextLevel = level + 1;
    return {
      id,
      name: DEAD_DROP_DONUT_UPGRADE_NAMES[id],
      blurb: DEAD_DROP_DONUT_UPGRADE_BLURBS[id],
      level,
      maxLevel: DEAD_DROP_DONUT_MAX_LEVEL,
      keepFactor: deadDropDonutKeepFactor(level),
      nextKeepFactor:
        nextCost == null ? null : deadDropDonutKeepFactor(nextLevel),
      nextCost,
      canUpgrade: nextCost != null,
    };
  });
}

export interface DeadDropDonutStatusResponse {
  installed: boolean;
  money: number;
  tracking: number;
  levels: DeadDropDonutLevels;
  upgrades: DeadDropDonutUpgradeView[];
  /** English note shown in the app. */
  permanenceNote: string;
  constants: {
    price: number;
    maxLevel: number;
    reductionPerLevel: number;
    levelCosts: readonly number[];
    decayBaseMs: number;
    trackingAfterPoliceBase: number;
  };
}

export const DEAD_DROP_DONUT_PERMANENCE_NOTE =
  "Upgrades stay yours even if you uninstall Dead Drop Donut. Buying more levels needs the app installed.";
