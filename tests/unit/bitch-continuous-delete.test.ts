import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
  BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
  BITCH_DELETE_UPGRADE_MAX_LEVEL,
  bitchContinuousDeleteHourlyFee,
  bitchContinuousDeletePrepaidCost,
  bitchDeleteCanUpgrade,
  bitchDeleteNextUpgradeCost,
  bitchDeletePerHourRange,
  bitchDeleteUpgradeCost,
} from "@h4ck/shared";

const LEVELS = Array.from({ length: 11 }, (_, level) => level);

describe("B.I.T.C.H. continuous delete table", () => {
  it("locks the data range of every level", () => {
    assert.deepEqual(
      LEVELS.map((level) => bitchDeletePerHourRange(level)),
      [
        { min: 0, max: 5 },
        { min: 2, max: 9 },
        { min: 4, max: 15 },
        { min: 6, max: 25 },
        { min: 10, max: 41 },
        { min: 17, max: 69 },
        { min: 28, max: 117 },
        { min: 47, max: 197 },
        { min: 79, max: 333 },
        { min: 134, max: 563 },
        { min: 225, max: 951 },
      ],
    );
  });

  it("locks the hourly price of every level", () => {
    assert.deepEqual(
      LEVELS.map((level) => bitchContinuousDeleteHourlyFee(level)),
      [
        1_000, 3_000, 9_000, 27_000, 81_000, 243_000, 729_000, 2_187_000,
        6_561_000, 19_683_000, 59_049_000,
      ],
    );
  });

  it("locks the exact upgrade prices, without list rounding", () => {
    assert.deepEqual(
      LEVELS.slice(1).map((level) => bitchDeleteUpgradeCost(level)),
      [
        100_000, 300_000, 900_000, 2_700_000, 8_100_000, 24_300_000,
        72_900_000, 218_700_000, 656_100_000, 1_968_300_000,
      ],
    );
  });

  it("stops upgrades at level 10", () => {
    assert.equal(BITCH_DELETE_UPGRADE_MAX_LEVEL, 10);
    assert.equal(bitchDeleteNextUpgradeCost(0), 100_000);
    assert.equal(bitchDeleteNextUpgradeCost(3), 2_700_000);
    assert.equal(bitchDeleteNextUpgradeCost(9), 1_968_300_000);
    assert.equal(bitchDeleteNextUpgradeCost(10), null);
    assert.equal(bitchDeleteCanUpgrade(9), true);
    assert.equal(bitchDeleteCanUpgrade(10), false);
    assert.throws(() => bitchDeleteUpgradeCost(11));
  });

  it("uses the level 10 row for a level already stored above 10", () => {
    assert.deepEqual(bitchDeletePerHourRange(12), { min: 225, max: 951 });
    assert.equal(bitchContinuousDeleteHourlyFee(12), 59_049_000);
    assert.equal(bitchDeleteNextUpgradeCost(12), null);
  });

  it("prepays duration times the hourly price of the level", () => {
    assert.equal(BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS, 1);
    assert.equal(BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS, 168);
    assert.equal(bitchContinuousDeletePrepaidCost(1, 0), 1_000);
    assert.equal(bitchContinuousDeletePrepaidCost(168, 0), 168_000);
    assert.equal(bitchContinuousDeletePrepaidCost(10, 2), 90_000);
    assert.equal(bitchContinuousDeletePrepaidCost(168, 10), 9_920_232_000);
  });
});
