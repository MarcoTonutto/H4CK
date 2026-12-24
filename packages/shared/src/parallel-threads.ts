/**
 * H4CK Parallel Threads: paid upgrades that raise the concurrent manual
 * hack cap. Without upgrades the player may run 1 manual hack at a time.
 * Each upgrade adds one more simultaneous manual hack (same targets allowed).
 * AI Agents jobs are unaffected.
 *
 * Cost of upgrade n (1-indexed): base × multiplier^(n−1).
 * No design max level from product; next cost returns null when the price
 * would exceed Number.MAX_SAFE_INTEGER (safe integer / ledger limit).
 */

import { roundUpgradeListPrice } from "./upgrade-price.js";

/** First Parallel Threads upgrade price (locked). */
export const PARALLEL_THREADS_BASE_COST = 5_000;
/** Each further upgrade costs this × the previous (locked). */
export const PARALLEL_THREADS_COST_MULTIPLIER = 5;
/** Manual concurrent slots with zero upgrades. */
export const PARALLEL_THREADS_BASE_SLOTS = 1;

/**
 * Highest upgrade level whose next-purchase cost still fits in a safe
 * JavaScript integer (and thus in applyMoneyDelta). Level 0 = no upgrades.
 * Buying level 18 costs base×5^17; level 19 would overflow MAX_SAFE_INTEGER.
 */
export const PARALLEL_THREADS_MAX_LEVEL_SAFE = 18;

/** Concurrent manual hack slots for a stored upgrade level. */
export function parallelThreadsManualSlotCap(level: number): number {
  const lv = Math.max(0, Math.floor(level));
  return PARALLEL_THREADS_BASE_SLOTS + lv;
}

/**
 * Wallet cost of the nth upgrade (1-indexed: first = 5000, second = 25000, …).
 * Throws when n &lt; 1 or when the cost exceeds Number.MAX_SAFE_INTEGER.
 */
export function parallelThreadsUpgradeCost(nth: number): number {
  const n = Math.floor(nth);
  if (n < 1) {
    throw new Error("Parallel Threads upgrade index must be ≥ 1");
  }
  const cost =
    BigInt(PARALLEL_THREADS_BASE_COST) *
    BigInt(PARALLEL_THREADS_COST_MULTIPLIER) ** BigInt(n - 1);
  if (cost > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(
      `Parallel Threads upgrade ${n} exceeds safe integer money`,
    );
  }
  return roundUpgradeListPrice(Number(cost));
}

/**
 * Cost to buy the next upgrade given the current stored level
 * (0 → first upgrade). Null when the next price would overflow safe integer.
 */
export function parallelThreadsNextCost(currentLevel: number): number | null {
  const level = Math.max(0, Math.floor(currentLevel));
  const next = level + 1;
  if (next > PARALLEL_THREADS_MAX_LEVEL_SAFE) return null;
  try {
    return parallelThreadsUpgradeCost(next);
  } catch {
    return null;
  }
}

/** True when the player can still buy another Parallel Threads upgrade. */
export function parallelThreadsCanUpgrade(currentLevel: number): boolean {
  return parallelThreadsNextCost(currentLevel) != null;
}
