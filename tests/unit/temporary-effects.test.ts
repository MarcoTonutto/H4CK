import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  HIDDEN_PORT_DURATION_MULT,
  HIDDEN_PORT_SUCCESS_CHANCE_CAP,
  HIDDEN_PORT_SUCCESS_DELTA_PP,
  SABOTAGE_INCOME_REDUCTION_PCT,
} from "../../packages/shared/src/hack.ts";
import {
  applyTemporaryEffectsToEstimate,
  assertTemporaryEffectInsert,
  blockServicesIncomeMultiplier,
  isTemporaryEffectType,
  sabotageIncomeMultiplier,
  sanitizeTemporaryEffectPayload,
} from "../../packages/shared/src/temporary-effects.ts";

describe("temporary effect allowlist", () => {
  it("accepts declared types only", () => {
    assert.equal(isTemporaryEffectType("hidden_port"), true);
    assert.equal(isTemporaryEffectType("sabotage"), true);
    assert.equal(isTemporaryEffectType("infra_probe"), false);
  });

  it("rejects unknown types on insert assert", () => {
    assert.throws(
      () => assertTemporaryEffectInsert({ effectType: "infra_probe" }),
      (err: unknown) =>
        err instanceof Error &&
        (err as { code?: string }).code === "TEMP_EFFECT_TYPE_UNKNOWN",
    );
  });

  it("forces hidden_port payload to shared constants", () => {
    const payload = sanitizeTemporaryEffectPayload("hidden_port", {
      successChanceDeltaPp: 80,
      durationMult: 0.1,
      attackerScoped: false,
      successChanceCap: 1,
      incomeReductionPct: 99,
    });
    assert.deepEqual(payload, {
      successChanceDeltaPp: HIDDEN_PORT_SUCCESS_DELTA_PP,
      durationMult: HIDDEN_PORT_DURATION_MULT,
      attackerScoped: true,
      successChanceCap: HIDDEN_PORT_SUCCESS_CHANCE_CAP,
    });
  });

  it("forces sabotage payload to income reduction only", () => {
    const payload = sanitizeTemporaryEffectPayload("sabotage", {
      successChanceDeltaPp: 50,
      durationMult: 0.5,
      incomeReductionPct: 99,
    });
    assert.deepEqual(payload, {
      incomeReductionPct: SABOTAGE_INCOME_REDUCTION_PCT,
    });
  });
});

describe("applyTemporaryEffectsToEstimate", () => {
  it("leaves estimates unchanged with no effects", () => {
    const out = applyTemporaryEffectsToEstimate({
      successChance: 0.5,
      durationMs: 60_000,
      effects: [],
      attackerAccountId: "a1",
    });
    assert.equal(out.successChance, 0.5);
    assert.equal(out.durationMs, 60_000);
  });

  it("applies hidden_port constants and ignores forged payload numbers", () => {
    const out = applyTemporaryEffectsToEstimate({
      successChance: 0.5,
      durationMs: 100_000,
      attackerAccountId: "a1",
      effects: [
        {
          effectType: "hidden_port",
          sourceAccountId: "a1",
          payload: {
            successChanceDeltaPp: 80,
            durationMult: 0.1,
            attackerScoped: true,
            successChanceCap: 1,
          },
        },
      ],
    });
    assert.equal(
      out.successChance,
      Math.round((0.5 + HIDDEN_PORT_SUCCESS_DELTA_PP / 100) * 1000) / 1000,
    );
    assert.equal(
      out.durationMs,
      Math.max(1_000, Math.round(100_000 * HIDDEN_PORT_DURATION_MULT)),
    );
  });

  it("ignores unknown effect types even with combat payload", () => {
    const out = applyTemporaryEffectsToEstimate({
      successChance: 0.5,
      durationMs: 100_000,
      attackerAccountId: "a1",
      effects: [
        {
          effectType: "infra_probe",
          sourceAccountId: "a1",
          payload: {
            successChanceDeltaPp: 80,
            durationMult: 0.5,
            attackerScoped: true,
          },
        },
      ],
    });
    assert.equal(out.successChance, 0.5);
    assert.equal(out.durationMs, 100_000);
  });

  it("does not let sabotage change combat estimates", () => {
    const out = applyTemporaryEffectsToEstimate({
      successChance: 0.5,
      durationMs: 100_000,
      attackerAccountId: "a1",
      effects: [
        {
          effectType: "sabotage",
          sourceAccountId: "a1",
          payload: {
            successChanceDeltaPp: 40,
            durationMult: 0.5,
            incomeReductionPct: 5,
          },
        },
      ],
    });
    assert.equal(out.successChance, 0.5);
    assert.equal(out.durationMs, 100_000);
  });

  it("skips attacker-scoped hidden_port for other attackers", () => {
    const out = applyTemporaryEffectsToEstimate({
      successChance: 0.5,
      durationMs: 100_000,
      attackerAccountId: "other",
      effects: [
        {
          effectType: "hidden_port",
          sourceAccountId: "a1",
          payload: sanitizeTemporaryEffectPayload("hidden_port"),
        },
      ],
    });
    assert.equal(out.successChance, 0.5);
    assert.equal(out.durationMs, 100_000);
  });
});

describe("sabotageIncomeMultiplier", () => {
  it("compounds per-effect reductions without a cap", () => {
    const mult = sabotageIncomeMultiplier([
      {
        effectType: "sabotage",
        payload: { incomeReductionPct: SABOTAGE_INCOME_REDUCTION_PCT },
      },
      {
        effectType: "sabotage",
        payload: { incomeReductionPct: SABOTAGE_INCOME_REDUCTION_PCT },
      },
    ]);
    // 100_000 × 0.95 × 0.95 = 90_250 → mult 0.9025 (not additive 0.90)
    assert.equal(mult, 0.95 * 0.95);
    assert.equal(Math.floor(100_000 * mult), 90_250);
  });
});

describe("blockServicesIncomeMultiplier", () => {
  it("compounds per-effect reductions without a cap", () => {
    const one = blockServicesIncomeMultiplier([
      {
        effectType: "block_services",
        payload: {
          incomeReductionPct: BLOCK_SERVICES_INCOME_REDUCTION_PCT,
        },
      },
    ]);
    assert.equal(one, 0.9);
    const two = blockServicesIncomeMultiplier([
      {
        effectType: "block_services",
        payload: {
          incomeReductionPct: BLOCK_SERVICES_INCOME_REDUCTION_PCT,
        },
      },
      {
        effectType: "block_services",
        payload: {
          incomeReductionPct: BLOCK_SERVICES_INCOME_REDUCTION_PCT,
        },
      },
    ]);
    assert.equal(two, 0.9 * 0.9);
    assert.equal(Math.floor(100_000 * two), 81_000);
  });
});
