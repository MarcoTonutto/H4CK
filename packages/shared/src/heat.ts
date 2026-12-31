/**
 * Interception (API / DB field: tracking): fail bumps, police lock, decay.
 * Nation power helpers used by H4CK / GlobalNews23 also live here.
 *
 * Fail bump is dynamic: blend min..max by raw hack fail chance
 * (same formula as {@link hackSuccessChance}, no job perks).
 */

import type { TargetKind } from "./hack-types.js";
import { hackSuccessChance } from "./hack.js";
import {
  applyDeadDropDonutBumpReduction,
  deadDropDonutKeepFactor,
  type DeadDropDonutLevels,
  DEAD_DROP_DONUT_ZERO_LEVELS,
} from "./dead-drop-donut.js";
import { statePowerPartsFromSeed } from "./nation-relations.js";
import type { WorldNationId } from "./world.js";

/** Failed hack Interception bump floor: people (players + NPCs) */
export const INTERCEPTION_FAIL_PERSON_MIN = 0.05;
/** Failed hack Interception bump ceiling: people (players + NPCs) */
export const INTERCEPTION_FAIL_PERSON_MAX = 0.2;
/** Failed hack Interception bump floor: companies */
export const INTERCEPTION_FAIL_COMPANY_MIN = 0.15;
/** Failed hack Interception bump ceiling: companies */
export const INTERCEPTION_FAIL_COMPANY_MAX = 0.5;
/** Failed hack Interception bump floor: nations */
export const INTERCEPTION_FAIL_NATION_MIN = 0.5;
/** Failed hack Interception bump ceiling: nations */
export const INTERCEPTION_FAIL_NATION_MAX = 0.8;

/**
 * @deprecated Fixed mid-band placeholder. Prefer
 * {@link interceptionFailBump} / {@link INTERCEPTION_FAIL_PERSON_MIN}.
 */
export const INTERCEPTION_FAIL_PERSON = INTERCEPTION_FAIL_PERSON_MIN;
/**
 * @deprecated Prefer {@link interceptionFailBump} /
 * {@link INTERCEPTION_FAIL_COMPANY_MIN}.
 */
export const INTERCEPTION_FAIL_COMPANY = INTERCEPTION_FAIL_COMPANY_MIN;
/**
 * @deprecated Prefer {@link interceptionFailBump} /
 * {@link INTERCEPTION_FAIL_NATION_MIN}.
 */
export const INTERCEPTION_FAIL_NATION = INTERCEPTION_FAIL_NATION_MIN;

/** @deprecated Prefer {@link INTERCEPTION_FAIL_PERSON_MIN} */
export const TRACKING_FAIL_BUMP = INTERCEPTION_FAIL_PERSON_MIN;

/** Full → empty Interception decay window (global clock), no Lay Low. */
export const TRACKING_DECAY_MS = 7 * 24 * 60 * 60 * 1000;
/** Interception after a police raid with Burner Identity level 0. */
export const TRACKING_AFTER_POLICE = 0.5;

/**
 * Alpha proxy: company “avg employee level” ≈ data_stock × this
 * until real employment exists (used for company Sec, not Interception).
 */
export const COMPANY_LEVEL_PER_DATA_STOCK = 5;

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
 * Apply linear Interception decay from a stored value + timestamp.
 * Full bar cools to 0 across `decayWindowMs` with no new fails.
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

/** Decay window after Lay Low upgrades (never below 50% of base). */
export function trackingDecayWindowMs(quickCoolLevel: number): number {
  return TRACKING_DECAY_MS * deadDropDonutKeepFactor(quickCoolLevel);
}

/** Interception after a police raid after Burner Identity upgrades. */
export function trackingAfterPolice(softRestartLevel: number): number {
  return TRACKING_AFTER_POLICE * deadDropDonutKeepFactor(softRestartLevel);
}

/**
 * Min/max Interception bump band for a target kind.
 */
export function interceptionFailBumpRange(kind: TargetKind): {
  min: number;
  max: number;
} {
  switch (kind) {
    case "player":
    case "npc":
      return {
        min: INTERCEPTION_FAIL_PERSON_MIN,
        max: INTERCEPTION_FAIL_PERSON_MAX,
      };
    case "company":
      return {
        min: INTERCEPTION_FAIL_COMPANY_MIN,
        max: INTERCEPTION_FAIL_COMPANY_MAX,
      };
    case "state":
      return {
        min: INTERCEPTION_FAIL_NATION_MIN,
        max: INTERCEPTION_FAIL_NATION_MAX,
      };
  }
}

/**
 * Raw Interception bump on fail (no Dead Drop Donut reduction).
 * Uses simple success chance: security vs power only
 * ({@link hackSuccessChance}), then
 * `min + (max − min) × (1 − p)`.
 */
export function interceptionFailBump(opts: {
  kind: TargetKind;
  power: number;
  secTarget: number;
}): number {
  const { min, max } = interceptionFailBumpRange(opts.kind);
  const p = hackSuccessChance(opts.power, opts.secTarget);
  const fail = 1 - p;
  return min + (max - min) * fail;
}

/**
 * Full Interception bump after Dead Drop Donut Log Wipe / Zombie Proxies.
 * `fromAgent` selects Zombie Proxies; manual uses Log Wipe.
 * Counter-hack callers must not call this (stay at zero).
 */
export function interceptionFailBumpForAttacker(opts: {
  kind: TargetKind;
  power: number;
  secTarget: number;
  fromAgent?: boolean;
  levels?: DeadDropDonutLevels;
  /** Legacy multiplier (AI Agents stay at 1 before upgrades). */
  heatScale?: number;
}): number {
  const raw = interceptionFailBump(opts);
  const levels = opts.levels ?? DEAD_DROP_DONUT_ZERO_LEVELS;
  const lineLevel = opts.fromAgent ? levels.botBlanket : levels.quietKeys;
  const reduced = applyDeadDropDonutBumpReduction(raw, lineLevel);
  const scale = opts.heatScale ?? 1;
  return Math.min(1, Math.max(0, reduced * scale));
}

/**
 * @deprecated Prefer {@link interceptionFailBump}. Without power/security
 * this returns the band minimum (weak-target floor).
 */
export function heatFailBumpForTarget(kind: TargetKind): number {
  return interceptionFailBumpRange(kind).min;
}

/**
 * State power:
 * `power = (alleati × 5) + stati_amici + aziende_nel_territorio`.
 * Allies and friends come from product-taste similarity. Enemies do not enter.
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

/** State power from seed tastes (allies + friends + NPC company). */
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
 * Used for company Sec, not for Interception bumps.
 */
export function companyLevelFromDataStock(
  dataStock: number,
  perStock: number = COMPANY_LEVEL_PER_DATA_STOCK,
): number {
  return Math.max(1, Math.floor(Math.max(0, dataStock) * perStock));
}
