/**
 * B.I.T.C.H. holder snapshots, continuous-delete formulas, and status API types.
 *
 * Continuous delete is prepaid at turn-on (hours × hourly fee for the current
 * upgrade level), like AI Agents runs. Early stop does not refund. Upgrade
 * level is permanent per account. Cost and delete-per-hour range for an active
 * session are snapshotted at turn-on; an upgrade bought mid-session applies to
 * the next turn-on for both cost and removal interval. Ranges count data, not
 * packets. B.I.T.C.H. prices are exact: they skip the upgrade list rounding.
 */

import {
  BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
  BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE,
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE_MULT,
  BITCH_DELETE_DATA_PER_HOUR,
  BITCH_DELETE_UPGRADE_BASE_COST,
  BITCH_DELETE_UPGRADE_COST_MULT,
  BITCH_DELETE_UPGRADE_MAX_LEVEL,
  BITCH_PRICE,
} from "./store.js";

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
    /** Cost to buy the next upgrade, or null at the highest level */
    nextUpgradeCost: number | null;
    /** Hourly fee after the next upgrade, or null at the highest level */
    nextHourlyFee: number | null;
    /** Data removed each hour after the next upgrade, or null at the highest level */
    nextDeletePerHourMin: number | null;
    nextDeletePerHourMax: number | null;
    upgradeMaxLevel: number;
    /** Data removed each hour, minimum at current permanent level (preview) */
    deletePerHourMin: number;
    /** Data removed each hour, maximum at current permanent level (preview) */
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
 * Level whose price and range apply. Accounts stored above the highest level
 * keep their level and use the highest row of the table.
 */
function bitchDeleteTableLevel(level: number): number {
  return Math.min(
    BITCH_DELETE_UPGRADE_MAX_LEVEL,
    Math.max(0, Math.floor(level)),
  );
}

/** Hourly fee at a permanent upgrade level. */
export function bitchContinuousDeleteHourlyFee(level: number): number {
  return (
    BITCH_CONTINUOUS_DELETE_HOURLY_FEE *
    BITCH_CONTINUOUS_DELETE_HOURLY_FEE_MULT ** bitchDeleteTableLevel(level)
  );
}

/** Inclusive range of data removed each hour at an upgrade level. */
export function bitchDeletePerHourRange(level: number): {
  min: number;
  max: number;
} {
  const { min, max } = BITCH_DELETE_DATA_PER_HOUR[bitchDeleteTableLevel(level)]!;
  return { min, max };
}

/** Wallet cost of the nth continuous-delete upgrade (1-indexed). */
export function bitchDeleteUpgradeCost(nth: number): number {
  const n = Math.floor(nth);
  if (n < 1 || n > BITCH_DELETE_UPGRADE_MAX_LEVEL) {
    throw new Error(
      `B.I.T.C.H. delete upgrade index must be 1 to ${BITCH_DELETE_UPGRADE_MAX_LEVEL}`,
    );
  }
  return (
    BITCH_DELETE_UPGRADE_BASE_COST *
    BITCH_DELETE_UPGRADE_COST_MULT ** (n - 1)
  );
}

/**
 * Cost to buy the next upgrade given the current stored level
 * (0 → first upgrade). Null at the highest level.
 */
export function bitchDeleteNextUpgradeCost(
  currentLevel: number,
): number | null {
  const level = Math.max(0, Math.floor(currentLevel));
  if (level >= BITCH_DELETE_UPGRADE_MAX_LEVEL) return null;
  return bitchDeleteUpgradeCost(level + 1);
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
