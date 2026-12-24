import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
  BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE,
  BITCH_DELETE_UPGRADE_BASE_COST,
  BITCH_DELETE_UPGRADE_COST_MULT,
  bitchContinuousDeleteHourlyFee,
  bitchContinuousDeletePrepaidCost,
  bitchDeleteNextUpgradeCost,
  bitchDeletePerHourRange,
  bitchDeleteUpgradeCost,
} from "@h4ck/shared";

describe("B.I.T.C.H. continuous delete formulas", () => {
  it("locks base hourly fee and duration bounds", () => {
    assert.equal(BITCH_CONTINUOUS_DELETE_HOURLY_FEE, 1_000);
    assert.equal(BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS, 1);
    assert.equal(BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS, 168);
    assert.equal(BITCH_DELETE_UPGRADE_BASE_COST, 100_000);
    assert.equal(BITCH_DELETE_UPGRADE_COST_MULT, 5);
  });

  it("doubles hourly fee each upgrade level", () => {
    assert.equal(bitchContinuousDeleteHourlyFee(0), 1_000);
    assert.equal(bitchContinuousDeleteHourlyFee(1), 2_000);
    assert.equal(bitchContinuousDeleteHourlyFee(2), 4_000);
    assert.equal(bitchContinuousDeleteHourlyFee(3), 8_000);
  });

  it("raises delete range by +5 min and +15 max per level", () => {
    assert.deepEqual(bitchDeletePerHourRange(0), { min: 0, max: 5 });
    assert.deepEqual(bitchDeletePerHourRange(1), { min: 5, max: 20 });
    assert.deepEqual(bitchDeletePerHourRange(2), { min: 10, max: 35 });
    assert.deepEqual(bitchDeletePerHourRange(3), { min: 15, max: 50 });
  });

  it("prices upgrades as 100k then ×5 each time", () => {
    assert.equal(bitchDeleteUpgradeCost(1), 100_000);
    assert.equal(bitchDeleteUpgradeCost(2), 500_000);
    assert.equal(bitchDeleteUpgradeCost(3), 2_500_000);
    assert.equal(bitchDeleteUpgradeCost(6), 313_000_000);
    assert.equal(bitchDeleteNextUpgradeCost(0), 100_000);
    assert.equal(bitchDeleteNextUpgradeCost(1), 500_000);
    assert.equal(bitchDeleteNextUpgradeCost(2), 2_500_000);
  });

  it("prepaids duration times current hourly fee", () => {
    assert.equal(bitchContinuousDeletePrepaidCost(1, 0), 1_000);
    assert.equal(bitchContinuousDeletePrepaidCost(168, 0), 168_000);
    assert.equal(bitchContinuousDeletePrepaidCost(10, 2), 40_000);
  });
});
