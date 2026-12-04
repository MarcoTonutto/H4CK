/**
 * Pure unit tests for hack / steal success chance.
 * Expected values from docs/sistemi-gioco.md (not mirrored from implementation constants).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  hackSuccessChance,
  stealSuccessChance,
  actionSuccessChance,
} from "@h4ck/shared";

/** Doc formula: p = 1 / (1 + (sec / (2.3 × power))^1.3) */
function expectedSuccessChance(power: number, secTarget: number): number {
  const p = Math.max(1, power);
  const sec = Math.max(0, secTarget);
  const ratio = sec / (2.3 * p);
  const chance = 1 / (1 + Math.pow(ratio, 1.3));
  return Math.min(1, Math.max(0, chance));
}

describe("probabilità di successo hack e furto", () => {
  it("segue la formula grezza documentata (peer e asimmetrie)", () => {
    const cases: Array<[number, number]> = [
      [10, 10],
      [10, 100],
      [1, 1],
      [100, 250],
      [10, 0],
    ];
    for (const [power, sec] of cases) {
      const expected = expectedSuccessChance(power, sec);
      assert.ok(
        Math.abs(hackSuccessChance(power, sec) - expected) < 1e-12,
        `hackSuccessChance(${power}, ${sec})`,
      );
      assert.equal(
        stealSuccessChance(power, sec),
        hackSuccessChance(power, sec),
        "furto = formula grezza",
      );
      assert.equal(
        actionSuccessChance(power, sec, "steal"),
        hackSuccessChance(power, sec),
      );
      assert.equal(
        actionSuccessChance(power, sec, "scam"),
        hackSuccessChance(power, sec),
      );
    }
  });

  it("non applica un minimo del 50% sul furto", () => {
    // Bersaglio molto più forte: la grezza è ben sotto 0.5
    const low = expectedSuccessChance(1, 100);
    assert.ok(low < 0.5, "precondizione: grezza < 50%");
    assert.equal(stealSuccessChance(1, 100), low);
    assert.ok(stealSuccessChance(1, 100) < 0.5);
    assert.equal(hackSuccessChance(1, 100), stealSuccessChance(1, 100));
  });

  it("peer tipico (Sec ≈ potenza) resta intorno all'80%", () => {
    const peer = hackSuccessChance(10, 10);
    // Doc: peer tipico ~80% (≈74–80% in commenti codice; formula → ~80%)
    assert.ok(peer > 0.74 && peer < 0.82, `peer=${peer}`);
  });
});
