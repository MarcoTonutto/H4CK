/**
 * Temporary buffs/debuffs on attackable subjects (H4CK infrastructure).
 * Inserts must use {@link TEMPORARY_EFFECT_TYPES}; payloads are sanitized
 * per type so free-form JSON cannot invent combat modifiers.
 */

import type { TargetKind } from "./hack-types.js";
import {
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  COUNTER_HACK_DURATION_ADD,
  COUNTER_HACK_MAX_ACTIVE,
  COUNTER_HACK_SUCCESS_DELTA_PP,
  COUNTER_HACK_SUCCESS_FLOOR,
  ELECTORAL_DISINFO_SHIFT_MULT,
  HIDDEN_PORT_DURATION_MULT,
  HIDDEN_PORT_SUCCESS_CHANCE_CAP,
  HIDDEN_PORT_SUCCESS_DELTA_PP,
  SABOTAGE_INCOME_REDUCTION_PCT,
} from "./hack.js";

/** Lifecycle of a temporary_effects row. */
export type TemporaryEffectStatus = "active" | "expired" | "cancelled";

/**
 * Known production effect types.
 * DB stores free TEXT; server validates against this set when inserting.
 */
export const TEMPORARY_EFFECT_TYPES = [
  "hidden_port",
  "sabotage",
  "block_services",
  "electoral_interference",
  "counter_hack",
] as const;

export type TemporaryEffectType = (typeof TEMPORARY_EFFECT_TYPES)[number];

const TEMPORARY_EFFECT_TYPE_SET = new Set<string>(TEMPORARY_EFFECT_TYPES);

export function isTemporaryEffectType(
  value: string,
): value is TemporaryEffectType {
  return TEMPORARY_EFFECT_TYPE_SET.has(value);
}

/**
 * Type-specific JSON payload after sanitization.
 * Callers must not rely on arbitrary keys: only fields listed per type.
 */
export interface TemporaryEffectPayload {
  /** Additive success chance in percentage points (10 = +10pp). */
  successChanceDeltaPp?: number;
  /** Multiplier on duration (0.5 = half time). Must be &gt; 0 when set. */
  durationMult?: number;
  /**
   * When true, only the source account (and later their AI Agents via the
   * same account id on the job) benefits from this effect.
   */
  attackerScoped?: boolean;
  /** Optional upper clamp on success chance after this effect's delta. */
  successChanceCap?: number;
  /** Optional lower clamp on success chance after this effect's delta. */
  successChanceFloor?: number;
  /**
   * Sabotage / Block Services: each active effect multiplies current income
   * by (1 − pct/100). Stacked effects compound (no sum of points, no cap).
   * Example: 5 then another 5 → ×0.95 × 0.95 = ×0.9025.
   */
  incomeReductionPct?: number;
  /**
   * Electoral Interference: multiplier on Disinfo preference shift
   * (2 = ×2). Attacker-scoped.
   */
  disinfoShiftMult?: number;
  /**
   * Counter-hack: bump on the duration multiplier
   * (0.25 → final duration × 1.25 while one shield is active).
   */
  durationAdd?: number;
}

/**
 * Build the only legal payload for a known effect type.
 * Design numbers come from shared constants; raw input cannot override them.
 */
export function sanitizeTemporaryEffectPayload(
  effectType: TemporaryEffectType,
  _raw?: TemporaryEffectPayload | Record<string, unknown> | null,
): TemporaryEffectPayload {
  switch (effectType) {
    case "hidden_port":
      return {
        successChanceDeltaPp: HIDDEN_PORT_SUCCESS_DELTA_PP,
        durationMult: HIDDEN_PORT_DURATION_MULT,
        attackerScoped: true,
        successChanceCap: HIDDEN_PORT_SUCCESS_CHANCE_CAP,
      };
    case "sabotage":
      return {
        incomeReductionPct: SABOTAGE_INCOME_REDUCTION_PCT,
      };
    case "block_services":
      return {
        incomeReductionPct: BLOCK_SERVICES_INCOME_REDUCTION_PCT,
      };
    case "electoral_interference":
      return {
        disinfoShiftMult: ELECTORAL_DISINFO_SHIFT_MULT,
        attackerScoped: true,
      };
    case "counter_hack":
      return {
        successChanceDeltaPp: COUNTER_HACK_SUCCESS_DELTA_PP,
        successChanceFloor: COUNTER_HACK_SUCCESS_FLOOR,
        durationAdd: COUNTER_HACK_DURATION_ADD,
      };
    default: {
      const _exhaustive: never = effectType;
      throw new Error(`Unknown temporary effect type: ${String(_exhaustive)}`);
    }
  }
}

/**
 * Validate effect type allowlist and return a sanitized payload.
 * Throws with statusCode 400 when the type is not declared.
 */
export function assertTemporaryEffectInsert(opts: {
  effectType: string;
  payload?: TemporaryEffectPayload | Record<string, unknown> | null;
}): {
  effectType: TemporaryEffectType;
  payload: TemporaryEffectPayload;
} {
  if (!isTemporaryEffectType(opts.effectType)) {
    throw Object.assign(
      new Error(
        `Unknown temporary effect type "${opts.effectType}". Allowed: ${TEMPORARY_EFFECT_TYPES.join(", ") || "(none)"}`,
      ),
      { statusCode: 400, code: "TEMP_EFFECT_TYPE_UNKNOWN" },
    );
  }
  return {
    effectType: opts.effectType,
    payload: sanitizeTemporaryEffectPayload(opts.effectType, opts.payload),
  };
}

/**
 * Compound income reduction for stacked effects of one type.
 * Each active effect multiplies by (1 − pct/100); no sum of percentage
 * points and no stack cap. Floored at 0.
 */
export function stackedIncomeReductionMultiplier(
  effects: ReadonlyArray<{
    effectType: string;
    payload: TemporaryEffectPayload;
  }>,
  effectType: TemporaryEffectType,
  reductionPctPerEffect: number,
): number {
  let mult = 1;
  for (const effect of effects) {
    if (effect.effectType !== effectType) continue;
    const pct =
      typeof effect.payload.incomeReductionPct === "number"
        ? effect.payload.incomeReductionPct
        : reductionPctPerEffect;
    if (!Number.isFinite(pct) || pct <= 0) continue;
    mult *= Math.max(0, 1 - pct / 100);
  }
  return Math.max(0, mult);
}

export function sabotageIncomeMultiplier(
  effects: ReadonlyArray<{
    effectType: string;
    payload: TemporaryEffectPayload;
  }>,
  reductionPctPerEffect = SABOTAGE_INCOME_REDUCTION_PCT,
): number {
  return stackedIncomeReductionMultiplier(
    effects,
    "sabotage",
    reductionPctPerEffect,
  );
}

export function blockServicesIncomeMultiplier(
  effects: ReadonlyArray<{
    effectType: string;
    payload: TemporaryEffectPayload;
  }>,
  reductionPctPerEffect = BLOCK_SERVICES_INCOME_REDUCTION_PCT,
): number {
  return stackedIncomeReductionMultiplier(
    effects,
    "block_services",
    reductionPctPerEffect,
  );
}

/**
 * Disinfo shift multiplier from Electoral Interference.
 * Attacker-scoped: only the planter (and their AI Agents via the same
 * account id) get the ×2. Refresh keeps at most one active buff per source.
 */
export function electoralDisinfoShiftMultiplier(
  effects: ReadonlyArray<{
    effectType: string;
    sourceAccountId: string | null;
    payload: TemporaryEffectPayload;
  }>,
  attackerAccountId: string | null,
  defaultMult = ELECTORAL_DISINFO_SHIFT_MULT,
): number {
  if (!attackerAccountId) return 1;
  for (const effect of effects) {
    if (effect.effectType !== "electoral_interference") continue;
    const payload = sanitizeTemporaryEffectPayload(
      "electoral_interference",
      effect.payload,
    );
    if (payload.attackerScoped) {
      if (effect.sourceAccountId !== attackerAccountId) continue;
    }
    const mult =
      typeof payload.disinfoShiftMult === "number" &&
      Number.isFinite(payload.disinfoShiftMult) &&
      payload.disinfoShiftMult > 0
        ? payload.disinfoShiftMult
        : defaultMult;
    return mult;
  }
  return 1;
}

export interface TemporaryEffectView {
  id: string;
  subjectKind: TargetKind;
  subjectId: string;
  effectType: string;
  sourceAccountId: string | null;
  payload: TemporaryEffectPayload;
  status: TemporaryEffectStatus;
  createdAt: string;
  expiresAt: string;
}

export type TemporaryEffectModifierInput = {
  effectType: string;
  sourceAccountId: string | null;
  payload: TemporaryEffectPayload;
};

/**
 * Apply active temporary effects to a H4CK success chance and duration.
 * Only allowlisted combat types contribute; unknown rows are ignored.
 * Chance deltas stack additively; duration multipliers multiply.
 * Attacker-scoped effects skip when the viewer is not the source.
 * Counter-hack: at most {@link COUNTER_HACK_MAX_ACTIVE} shield applies.
 */
export function applyTemporaryEffectsToEstimate(opts: {
  successChance: number;
  durationMs: number;
  effects: ReadonlyArray<TemporaryEffectModifierInput>;
  attackerAccountId: string | null;
}): { successChance: number; durationMs: number } {
  let chance = opts.successChance;
  let durationMult = 1;
  let durationAdd = 0;
  let floor: number | null = null;
  let cap: number | null = null;
  let counterHackApplied = 0;

  for (const effect of opts.effects) {
    if (!isTemporaryEffectType(effect.effectType)) continue;
    // Non-combat types never touch hack estimates.
    if (
      effect.effectType === "sabotage" ||
      effect.effectType === "block_services" ||
      effect.effectType === "electoral_interference"
    ) {
      continue;
    }
    if (
      effect.effectType === "counter_hack" &&
      counterHackApplied >= COUNTER_HACK_MAX_ACTIVE
    ) {
      continue;
    }

    const payload = sanitizeTemporaryEffectPayload(
      effect.effectType,
      effect.payload,
    );
    if (payload.attackerScoped) {
      if (
        !opts.attackerAccountId ||
        !effect.sourceAccountId ||
        opts.attackerAccountId !== effect.sourceAccountId
      ) {
        continue;
      }
    }

    if (typeof payload.successChanceDeltaPp === "number") {
      chance += payload.successChanceDeltaPp / 100;
    }
    if (effect.effectType === "counter_hack") {
      counterHackApplied += 1;
      if (
        typeof payload.durationAdd === "number" &&
        Number.isFinite(payload.durationAdd)
      ) {
        durationAdd += payload.durationAdd;
      }
    } else if (
      typeof payload.durationMult === "number" &&
      Number.isFinite(payload.durationMult) &&
      payload.durationMult > 0
    ) {
      durationMult *= payload.durationMult;
    }
    if (typeof payload.successChanceCap === "number") {
      cap =
        cap == null
          ? payload.successChanceCap
          : Math.min(cap, payload.successChanceCap);
    }
    if (typeof payload.successChanceFloor === "number") {
      floor =
        floor == null
          ? payload.successChanceFloor
          : Math.max(floor, payload.successChanceFloor);
    }
  }

  if (durationAdd !== 0) {
    durationMult *= Math.max(0, 1 + durationAdd);
  }

  if (cap != null) chance = Math.min(chance, cap);
  if (floor != null) chance = Math.max(chance, floor);
  chance = Math.min(1, Math.max(0, chance));

  const durationMs = Math.max(
    1_000,
    Math.round(opts.durationMs * durationMult),
  );

  return {
    successChance: Math.round(chance * 1000) / 1000,
    durationMs,
  };
}
