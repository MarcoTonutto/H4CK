import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CASYNO_JACKPOT_ONE_IN,
  CASYNO_JACKPOT_UNITS_PER_MONEY,
  CASYNO_LOSING_REEL_COUNT,
  CASYNO_ROLL_RANGE,
  CASYNO_WINS,
  STORE_CATALOG,
  casynoJackpotContributionUnits,
  casynoNormalReturn,
  casynoOutcomeForRoll,
  casynoReelsFor,
  isValidCasynoBet,
} from "@h4ck/shared";

describe("Casyno", () => {
  it("is free and accepts whole bets from 100 to 1 000 000", () => {
    assert.equal(STORE_CATALOG.casyno.price, 0);
    assert.equal(STORE_CATALOG.casyno.free, true);
    for (const ok of [100, 101, 1_000_000]) assert.ok(isValidCasynoBet(ok));
    for (const bad of [99, 1_000_001, 150.5, "100", NaN, null]) {
      assert.equal(isValidCasynoBet(bad), false);
    }
  });

  it("pays back 99 of 100 and sends 75 percent of the bet to the jackpot", () => {
    assert.deepEqual(
      CASYNO_WINS.map((w) => [w.multiplier, w.oneIn]),
      [
        [2, 5],
        [5, 20],
        [20, 125],
        [100, 1_250],
        [500, 5_000],
      ],
    );
    assert.equal(casynoNormalReturn(), 0.99);
    assert.equal(CASYNO_JACKPOT_UNITS_PER_MONEY, 10_000);
    for (const [bet, jackpot] of [
      [100, 75],
      [101, 75.75],
      [1_000, 750],
      [1_000_000, 750_000],
    ] as const) {
      assert.equal(
        casynoJackpotContributionUnits(bet),
        jackpot * CASYNO_JACKPOT_UNITS_PER_MONEY,
      );
    }
  });

  it("draws every win and the jackpot at the stated frequency", () => {
    assert.equal(CASYNO_JACKPOT_ONE_IN, 100_000);
    const counts = new Map<number, number>();
    let jackpots = 0;
    let paid = 0;
    for (let roll = 0; roll < CASYNO_ROLL_RANGE; roll += 1) {
      const outcome = casynoOutcomeForRoll(roll);
      if (outcome.kind === "jackpot") jackpots += 1;
      if (outcome.kind === "win") {
        const m = outcome.win.multiplier;
        counts.set(m, (counts.get(m) ?? 0) + 1);
        paid += m;
      }
    }
    assert.equal(jackpots * CASYNO_JACKPOT_ONE_IN, CASYNO_ROLL_RANGE);
    for (const win of CASYNO_WINS) {
      assert.equal(counts.get(win.multiplier)! * win.oneIn, CASYNO_ROLL_RANGE);
    }
    assert.equal(paid / CASYNO_ROLL_RANGE, 0.99);
  });

  it("never shows three matching symbols on a loss", () => {
    for (let i = 0; i < CASYNO_LOSING_REEL_COUNT; i += 1) {
      const [a, b, c] = casynoReelsFor({ kind: "loss" }, i);
      assert.ok(!(a === b && b === c));
    }
  });
});
