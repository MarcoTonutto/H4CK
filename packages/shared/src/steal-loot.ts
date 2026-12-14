/**
 * ServerHub Data Yield: personal / AI Agents steal qty bounds and upgrade costs.
 * Syndicate group steal uses its own range and does not read these levels.
 */

/** Inclusive steal yield range at Data Yield level 0. */
export const STEAL_QTY_MIN = 10;
export const STEAL_QTY_MAX = 20;

/** Compound growth on the steal min bound per Data Yield level. */
export const STEAL_LOOT_MIN_GROWTH = 1.1;
/** Compound growth on the steal max bound per Data Yield level. */
export const STEAL_LOOT_MAX_GROWTH = 1.2;
/** Hard cap for ServerHub Data Yield levels (axis id `loot`). */
export const STEAL_LOOT_MAX_LEVEL = 20;
/** First Data Yield upgrade list price; then × {@link STEAL_LOOT_COST_MULT}. */
export const STEAL_LOOT_BASE_COST = 10_000;
/** Data Yield upgrade cost growth per further level. */
export const STEAL_LOOT_COST_MULT = 1.8;

/** Clamp ServerHub Data Yield level to 0…{@link STEAL_LOOT_MAX_LEVEL}. */
export function clampStealLootLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(STEAL_LOOT_MAX_LEVEL, Math.floor(level)));
}

/**
 * List price to raise Data Yield from `currentLevel` → currentLevel+1.
 * Level 0→1 = {@link STEAL_LOOT_BASE_COST}; then × {@link STEAL_LOOT_COST_MULT}.
 * Returns null at the hard max.
 */
export function stealLootUpgradeCost(currentLevel: number): number | null {
  const lv = clampStealLootLevel(currentLevel);
  if (lv >= STEAL_LOOT_MAX_LEVEL) return null;
  return Math.floor(
    STEAL_LOOT_BASE_COST * Math.pow(STEAL_LOOT_COST_MULT, lv),
  );
}

/**
 * Steal qty minimum at Data Yield level k: `ceil(10 × 1.1^k)`.
 * Level 0 → {@link STEAL_QTY_MIN}.
 */
export function stealQtyMinForLevel(level: number): number {
  const k = clampStealLootLevel(level);
  return Math.ceil(STEAL_QTY_MIN * Math.pow(STEAL_LOOT_MIN_GROWTH, k));
}

/**
 * Steal qty maximum at Data Yield level k: `ceil(20 × 1.2^k)`.
 * Level 0 → {@link STEAL_QTY_MAX}.
 */
export function stealQtyMaxForLevel(level: number): number {
  const k = clampStealLootLevel(level);
  return Math.ceil(STEAL_QTY_MAX * Math.pow(STEAL_LOOT_MAX_GROWTH, k));
}

/**
 * Authoritative personal / AI Agents steal packet yield: uniform integer in
 * [min, max] for the attacker's Data Yield level.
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
