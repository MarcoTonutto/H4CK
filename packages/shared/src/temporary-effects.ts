/**
 * Temporary buffs/debuffs on attackable subjects (H4CK infrastructure).
 * Production effect types and game numbers land in later PRs; this module
 * owns the shared shapes and the estimate-modifier pipeline.
 */

import type { TargetKind } from "./hack-types.js";

/** Lifecycle of a temporary_effects row. */
export type TemporaryEffectStatus = "active" | "expired" | "cancelled";

/**
 * Known production effect types.
 * Empty until the first concrete hack (hidden port, sabotage, …) ships.
 * DB stores free TEXT; server validates against this set when inserting.
 */
export const TEMPORARY_EFFECT_TYPES = [] as const;

export type TemporaryEffectType = (typeof TEMPORARY_EFFECT_TYPES)[number];

/**
 * Type-specific JSON payload. Infrastructure reads the optional estimate
 * fields below so smoke / future hacks can drive chance and duration
 * without a per-type code path on day one.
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
  /** Free-form fields for later effect types. */
  [key: string]: unknown;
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
 * Chance deltas stack additively; duration multipliers multiply.
 * Attacker-scoped effects skip when the viewer is not the source.
 * Technical clamp is [0, 1]; per-effect floor/cap from payload are design.
 */
export function applyTemporaryEffectsToEstimate(opts: {
  successChance: number;
  durationMs: number;
  effects: ReadonlyArray<TemporaryEffectModifierInput>;
  attackerAccountId: string | null;
}): { successChance: number; durationMs: number } {
  let chance = opts.successChance;
  let durationMult = 1;
  let floor: number | null = null;
  let cap: number | null = null;

  for (const effect of opts.effects) {
    const payload = effect.payload ?? {};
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
    if (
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
