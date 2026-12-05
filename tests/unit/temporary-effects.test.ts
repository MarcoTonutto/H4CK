import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyTemporaryEffectsToEstimate } from "../../packages/shared/src/temporary-effects.ts";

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

  it("adds chance deltas and multiplies duration", () => {
    const out = applyTemporaryEffectsToEstimate({
      successChance: 0.5,
      durationMs: 100_000,
      attackerAccountId: "a1",
      effects: [
        {
          effectType: "infra_probe",
          sourceAccountId: "a1",
          payload: {
            successChanceDeltaPp: 10,
            durationMult: 0.5,
            attackerScoped: true,
            successChanceCap: 0.95,
          },
        },
      ],
    });
    assert.equal(out.successChance, 0.6);
    assert.equal(out.durationMs, 50_000);
  });

  it("skips attacker-scoped effects for other attackers", () => {
    const out = applyTemporaryEffectsToEstimate({
      successChance: 0.5,
      durationMs: 100_000,
      attackerAccountId: "other",
      effects: [
        {
          effectType: "infra_probe",
          sourceAccountId: "a1",
          payload: {
            successChanceDeltaPp: 10,
            durationMult: 0.5,
            attackerScoped: true,
          },
        },
      ],
    });
    assert.equal(out.successChance, 0.5);
    assert.equal(out.durationMs, 100_000);
  });

  it("stacks chance deltas and duration mults", () => {
    const out = applyTemporaryEffectsToEstimate({
      successChance: 0.5,
      durationMs: 100_000,
      attackerAccountId: "a1",
      effects: [
        {
          effectType: "a",
          sourceAccountId: null,
          payload: { successChanceDeltaPp: -15, durationMult: 1.25 },
        },
        {
          effectType: "b",
          sourceAccountId: null,
          payload: { successChanceDeltaPp: -15, durationMult: 1.25 },
        },
      ],
    });
    assert.equal(out.successChance, 0.2);
    assert.equal(out.durationMs, 156_250);
  });
});
