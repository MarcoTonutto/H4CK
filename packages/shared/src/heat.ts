/**
 * Interception (API / DB field: tracking): fail bumps, police lock, decay.
 * Nation power helpers used by H4CK / GlobalNews23 also live here.
 */

import type { TargetKind } from "./hack-types.js";
import {
  statePowerPartsFromSeed,
  type WorldNationId,
} from "./world.js";

/** Failed hack Interception bump: people (players + NPCs) */
export const INTERCEPTION_FAIL_PERSON = 0.1;
/** Failed hack Interception bump: companies */
export const INTERCEPTION_FAIL_COMPANY = 0.2;
/** Failed hack Interception bump: nations */
export const INTERCEPTION_FAIL_NATION = 0.5;

/** @deprecated Prefer {@link INTERCEPTION_FAIL_PERSON} */
export const TRACKING_FAIL_BUMP = INTERCEPTION_FAIL_PERSON;

/** Full → empty Interception decay window (global clock) */
export const TRACKING_DECAY_MS = 7 * 24 * 60 * 60 * 1000;
/** Interception after a police raid (then continues decaying) */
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
 * Used for company Sec, not for Interception bumps.
 */
export function companyLevelFromDataStock(
  dataStock: number,
  perStock: number = COMPANY_LEVEL_PER_DATA_STOCK,
): number {
  return Math.max(1, Math.floor(Math.max(0, dataStock) * perStock));
}

/**
 * Fixed fail Interception bump by target kind.
 * People (player + NPC) 10%, companies 20%, nations 50%.
 * Server security level is not blended into Interception yet (future).
 */
export function heatFailBumpForTarget(kind: TargetKind): number {
  switch (kind) {
    case "player":
    case "npc":
      return INTERCEPTION_FAIL_PERSON;
    case "company":
      return INTERCEPTION_FAIL_COMPANY;
    case "state":
      return INTERCEPTION_FAIL_NATION;
  }
}
