import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CASYNO_JACKPOT_BET_VOLUME,
  CASYNO_LOSING_REEL_COUNT,
  CASYNO_MAX_BET,
  CASYNO_MIN_BET,
  CASYNO_WINS,
  CASYNO_WIN_TABLE_SPINS,
  STORE_CATALOG,
  casynoJackpotContributionUnits,
  casynoJackpotOneIn,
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

  it("pays back 90 of 100 and sends 7.5 to the jackpot", () => {
    assert.deepEqual(
      CASYNO_WINS.map((w) => [w.multiplier, w.spins]),
      [
        [5, 300],
        [20, 75],
        [100, 10],
        [500, 1],
      ],
    );
    assert.equal(CASYNO_WIN_TABLE_SPINS, 5_000);
    assert.equal(casynoNormalReturn(), 0.9);
    assert.equal(casynoJackpotContributionUnits(100), 7_500);
    assert.equal(casynoJackpotContributionUnits(101), 7_575);
  });

  it("scales the jackpot chance with the bet", () => {
    assert.equal(
      casynoJackpotOneIn(10_000, CASYNO_JACKPOT_BET_VOLUME),
      100_000,
    );
    assert.equal(
      casynoJackpotOneIn(1_000_000, CASYNO_JACKPOT_BET_VOLUME),
      1_000,
    );
    assert.equal(casynoOutcomeForRoll(10_000, 9_999).kind, "jackpot");
    assert.equal(casynoOutcomeForRoll(10_000, 10_000).kind, "loss");
  });

  it("keeps normal win frequencies at every bet", () => {
    const step = CASYNO_JACKPOT_BET_VOLUME / CASYNO_WIN_TABLE_SPINS;
    for (const bet of [CASYNO_MIN_BET, CASYNO_MAX_BET]) {
      const counts = new Map<number, number>();
      for (let i = 0; i < CASYNO_WIN_TABLE_SPINS; i += 1) {
        const outcome = casynoOutcomeForRoll(bet, i * step);
        if (outcome.kind === "win") {
          const m = outcome.win.multiplier;
          counts.set(m, (counts.get(m) ?? 0) + 1);
        }
      }
      for (const win of CASYNO_WINS) {
        assert.equal(counts.get(win.multiplier), win.spins);
      }
    }
  });

  it("never shows three matching symbols on a loss", () => {
    for (let i = 0; i < CASYNO_LOSING_REEL_COUNT; i += 1) {
      const [a, b, c] = casynoReelsFor({ kind: "loss" }, i);
      assert.ok(!(a === b && b === c));
    }
  });
});
