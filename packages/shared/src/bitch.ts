/**
 * B.I.T.C.H. holder snapshots, continuous-delete formulas, and status API types.
 *
 * Continuous delete is prepaid at turn-on (hours × hourly fee for the current
 * upgrade level), like AI Agents runs. Early stop does not refund. Upgrade
 * level is permanent per account. Cost and delete-per-hour range for an active
 * session are snapshotted at turn-on; an upgrade bought mid-session applies to
 * the next turn-on for both cost and removal interval.
 */

import {
  BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
  BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE,
  BITCH_DELETE_PER_HOUR_MAX,
  BITCH_DELETE_PER_HOUR_MIN,
  BITCH_DELETE_UPGRADE_BASE_COST,
  BITCH_DELETE_UPGRADE_COST_MULT,
  BITCH_DELETE_UPGRADE_MAX_BONUS,
  BITCH_DELETE_UPGRADE_MIN_BONUS,
  BITCH_PRICE,
} from "./store.js";
import { roundUpgradeListPrice } from "./upgrade-price.js";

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

/**
 * One foreign holder of the caller's data copies.
 * Alpha: only `person` (other players). Companies / nations reserved for beta.
 */
export type BitchHolderKind = "person" | "company" | "nation";

export interface BitchHolderEntry {
  kind: BitchHolderKind;
  /** Account / company / nation id of the holder */
  id: string;
  /** Visible name (UserFaces nick, company name, or nation name) */
  name: string;
  /** Units of your data this holder still has on Disk (includes listed) */
  qty: number;
  /**
   * Units currently listed on BigBlackMarket. Soft escrow: still held by the
   * seller until sold; counted inside `qty`.
   */
  listedQty: number;
}

/** Authenticated list of who holds the caller's data, ordered by qty desc. */
export interface BitchHoldersResponse {
  holders: BitchHolderEntry[];
  /** Sum of `qty` across all holders */
  totalQty: number;
}

export interface BitchStatusResponse {
  installed: boolean;
  money: number;
  scanEnabled: boolean;
  continuousDeleteEnabled: boolean;
  /** ISO when continuous delete was last turned ON (session start) */
  continuousDeleteOnAt: string | null;
  /** ISO when the prepaid session ends (auto-off) */
  continuousDeleteEndsAt: string | null;
  /** Hours chosen for the active prepaid session (null when off) */
  continuousDeleteDurationHours: number | null;
  /** Money charged at turn-on for the active session (null when off) */
  continuousDeletePrepaidCost: number | null;
  /**
   * Upgrade level snapshotted at turn-on for this session's delete range.
   * Null when off. Permanent account level may already be higher.
   */
  continuousDeleteSessionUpgradeLevel: number | null;
  /** Permanent continuous-delete upgrade level for this account */
  deleteUpgradeLevel: number;
  holders: BitchHolderCounts;
  /** Named holders of your data (same payload as GET /api/bitch/holders) */
  holderList: BitchHolderEntry[];
  /** Sum of quantities across holderList */
  holderTotalQty: number;
  history: BitchHolderSnapshot[];
  constants: {
    unlockPrice: number;
    /** Hourly fee at the account's current permanent upgrade level */
    hourlyFee: number;
    /** Cost to buy the next upgrade, or null when overflow-capped */
    nextUpgradeCost: number | null;
    /** Delete-per-hour min at current permanent level (preview) */
    deletePerHourMin: number;
    /** Delete-per-hour max at current permanent level (preview) */
    deletePerHourMax: number;
    /**
     * Delete-per-hour min locked for the active session (same as preview when
     * off).
     */
    sessionDeletePerHourMin: number;
    sessionDeletePerHourMax: number;
    durationMinHours: number;
    durationMaxHours: number;
    upgradeBaseCost: number;
    upgradeCostMultiplier: number;
  };
  gameDayUtc: string;
  policeLocked: boolean;
}

/**
 * Highest upgrade level whose next-purchase cost still fits in a safe
 * JavaScript integer (and thus in applyMoneyDelta). Level 0 = no upgrades.
 * Buying level 16 would overflow MAX_SAFE_INTEGER (base × 5^15).
 */
export const BITCH_DELETE_UPGRADE_MAX_LEVEL_SAFE = 15;

/** Hourly fee at a permanent upgrade level (doubles each level). */
export function bitchContinuousDeleteHourlyFee(level: number): number {
  const lv = Math.max(0, Math.floor(level));
  const fee =
    BigInt(BITCH_CONTINUOUS_DELETE_HOURLY_FEE) * 2n ** BigInt(lv);
  if (fee > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(
      `B.I.T.C.H. hourly fee at level ${lv} exceeds safe integer money`,
    );
  }
  return Number(fee);
}

/** Inclusive delete-per-hour range at an upgrade level. */
export function bitchDeletePerHourRange(level: number): {
  min: number;
  max: number;
} {
  const lv = Math.max(0, Math.floor(level));
  return {
    min: BITCH_DELETE_PER_HOUR_MIN + BITCH_DELETE_UPGRADE_MIN_BONUS * lv,
    max: BITCH_DELETE_PER_HOUR_MAX + BITCH_DELETE_UPGRADE_MAX_BONUS * lv,
  };
}

/**
 * Wallet cost of the nth continuous-delete upgrade (1-indexed:
 * first = 100000, second = 500000, …).
 */
export function bitchDeleteUpgradeCost(nth: number): number {
  const n = Math.floor(nth);
  if (n < 1) {
    throw new Error("B.I.T.C.H. delete upgrade index must be ≥ 1");
  }
  const cost =
    BigInt(BITCH_DELETE_UPGRADE_BASE_COST) *
    BigInt(BITCH_DELETE_UPGRADE_COST_MULT) ** BigInt(n - 1);
  if (cost > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(
      `B.I.T.C.H. delete upgrade ${n} exceeds safe integer money`,
    );
  }
  return roundUpgradeListPrice(Number(cost));
}

/**
 * Cost to buy the next upgrade given the current stored level
 * (0 → first upgrade). Null when the next price would overflow safe integer.
 */
export function bitchDeleteNextUpgradeCost(
  currentLevel: number,
): number | null {
  const level = Math.max(0, Math.floor(currentLevel));
  const next = level + 1;
  if (next > BITCH_DELETE_UPGRADE_MAX_LEVEL_SAFE) return null;
  try {
    return bitchDeleteUpgradeCost(next);
  } catch {
    return null;
  }
}

/** Prepaid turn-on cost for a chosen duration at a given upgrade level. */
export function bitchContinuousDeletePrepaidCost(
  durationHours: number,
  level: number,
): number {
  const hours = Math.floor(durationHours);
  if (
    hours < BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS ||
    hours > BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS
  ) {
    throw new Error(
      `B.I.T.C.H. continuous delete duration must be ${BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS} to ${BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS} hours`,
    );
  }
  const hourly = bitchContinuousDeleteHourlyFee(level);
  const total = BigInt(hours) * BigInt(hourly);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(
      "B.I.T.C.H. continuous delete prepaid cost exceeds safe integer money",
    );
  }
  return Number(total);
}

/** True when the player can still buy another continuous-delete upgrade. */
export function bitchDeleteCanUpgrade(currentLevel: number): boolean {
  return bitchDeleteNextUpgradeCost(currentLevel) != null;
}

/** Re-export unlock price for callers that import from bitch types. */
export { BITCH_PRICE };
