/**
 * Tracking/heat fail bumps, police lock duration, and relative-level helpers.
 */

import type { TargetKind } from "./hack-types.js";
import {
  statePowerPartsFromSeed,
  type WorldNationId,
} from "./world.js";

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

/** Player-facing nation ranking label in H4CK (never the short form "power N"). */
export function formatNationPowerLabel(power: number): string {
  return `Nation power ${Math.max(0, Math.floor(power))}`;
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
