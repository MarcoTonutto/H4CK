/**
 * ServerHub Data Yield: personal steal qty bounds and upgrade costs.
 * DataCrawlers use the same qty curve at the crawler level, not this server level.
 * Syndicate group steal uses its own range and does not read these levels.
 *
 * Costs and qty use rational powers (184/100, 132/100) so floor/ceil match the
 * design table exactly; Math.pow drifts. The list price is then rounded.
 */

import { roundUpgradeListPrice } from "./upgrade-price.js";

/** Inclusive steal yield range at Data Yield level 0. */
export const STEAL_QTY_MIN = 10;
export const STEAL_QTY_MAX = 20;

/**
 * Compound growth on steal min and max bounds per Data Yield level (same factor).
 * Qty at level k: ceil(10 × 1.32^k) … ceil(20 × 1.32^k).
 */
export const STEAL_LOOT_QTY_GROWTH = 1.32;
/** Alias of {@link STEAL_LOOT_QTY_GROWTH} (min bound). */
export const STEAL_LOOT_MIN_GROWTH = STEAL_LOOT_QTY_GROWTH;
/** Alias of {@link STEAL_LOOT_QTY_GROWTH} (max bound). */
export const STEAL_LOOT_MAX_GROWTH = STEAL_LOOT_QTY_GROWTH;
/** Hard cap for ServerHub Data Yield levels (axis id `loot`). */
export const STEAL_LOOT_MAX_LEVEL = 20;
/** First Data Yield upgrade list price; then × {@link STEAL_LOOT_COST_MULT}. */
export const STEAL_LOOT_BASE_COST = 10_000;
/** Data Yield upgrade cost growth per further level. */
export const STEAL_LOOT_COST_MULT = 1.84;

/** 1.84 as 184/100 for exact floor(base × 1.84^exp). */
const COST_GROWTH_NUM = 184n;
const COST_GROWTH_DEN = 100n;
/** 1.32 as 132/100 for exact ceil(base × 1.32^exp). */
const QTY_GROWTH_NUM = 132n;
const QTY_GROWTH_DEN = 100n;

/**
 * `floor(base × (num/den)^exp)` via bigint (no IEEE drift).
 */
function floorBaseTimesRationalGrowth(
  base: number,
  num: bigint,
  den: bigint,
  exp: number,
): number {
  let n = BigInt(base);
  let d = 1n;
  for (let i = 0; i < exp; i++) {
    n *= num;
    d *= den;
  }
  return Number(n / d);
}

/**
 * `ceil(base × (num/den)^exp)` via bigint (no IEEE drift).
 */
function ceilBaseTimesRationalGrowth(
  base: number,
  num: bigint,
  den: bigint,
  exp: number,
): number {
  let n = BigInt(base);
  let d = 1n;
  for (let i = 0; i < exp; i++) {
    n *= num;
    d *= den;
  }
  return Number((n + d - 1n) / d);
}

/** Clamp ServerHub Data Yield level to 0…{@link STEAL_LOOT_MAX_LEVEL}. */
export function clampStealLootLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(STEAL_LOOT_MAX_LEVEL, Math.floor(level)));
}

/**
 * List price to raise Data Yield from `currentLevel` → currentLevel+1.
 * Level 0→1 = {@link STEAL_LOOT_BASE_COST}; then × {@link STEAL_LOOT_COST_MULT}.
 * Formula: `floor(10_000 × 1.84^currentLevel)`, then {@link roundUpgradeListPrice}.
 * Returns null at the hard max.
 */
export function stealLootUpgradeCost(currentLevel: number): number | null {
  const lv = clampStealLootLevel(currentLevel);
  if (lv >= STEAL_LOOT_MAX_LEVEL) return null;
  return roundUpgradeListPrice(
    floorBaseTimesRationalGrowth(
      STEAL_LOOT_BASE_COST,
      COST_GROWTH_NUM,
      COST_GROWTH_DEN,
      lv,
    ),
  );
}

/**
 * Steal qty minimum at Data Yield level k: `ceil(10 × 1.32^k)`.
 * Level 0 → {@link STEAL_QTY_MIN}.
 */
export function stealQtyMinForLevel(level: number): number {
  const k = clampStealLootLevel(level);
  return ceilBaseTimesRationalGrowth(
    STEAL_QTY_MIN,
    QTY_GROWTH_NUM,
    QTY_GROWTH_DEN,
    k,
  );
}

/**
 * Steal qty maximum at Data Yield level k: `ceil(20 × 1.32^k)`.
 * Level 0 → {@link STEAL_QTY_MAX}.
 */
export function stealQtyMaxForLevel(level: number): number {
  const k = clampStealLootLevel(level);
  return ceilBaseTimesRationalGrowth(
    STEAL_QTY_MAX,
    QTY_GROWTH_NUM,
    QTY_GROWTH_DEN,
    k,
  );
}

/**
 * Authoritative steal packet yield: uniform integer in
 * [min, max] for a Data Yield level. Personal steal uses ServerHub.
 * A crawler steal uses that crawler's Data Yield level.
 * Independent of target difficulty / seed `data_stock`.
 * Syndicate group steal does not use this (own 50…250 roll).
 *
 * Call forms:
 * - `rollStealPacketQty()` / `rollStealPacketQty(randomFn)` → level 0
 * - `rollStealPacketQty(level)` / `rollStealPacketQty(level, randomFn)`
 */
export function rollStealPacketQty(
  levelOrRandom: number | (() => number) = 0,
  maybeRandom?: () => number,
): number {
  let level = 0;
  let random: () => number = Math.random;
  if (typeof levelOrRandom === "function") {
    random = levelOrRandom;
  } else {
    level = levelOrRandom;
    if (typeof maybeRandom === "function") random = maybeRandom;
  }
  const min = stealQtyMinForLevel(level);
  const max = stealQtyMaxForLevel(level);
  const span = max - min + 1;
  return min + Math.floor(random() * span);
}
