import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isMissionsSlightlyAboveChance,
  isMissionsStrongChance,
  missionsDailyRewardMoney,
  missionsFeasibleHackTypes,
  missionsWeekStartUtc,
  missionsWeeklyRewardMoney,
  mostExpensiveServerHubUpgradePrice,
  secretPackForDifficulty,
} from "@h4ck/shared";

describe("Missions rewards", () => {
  it("picks the most expensive next ServerHub upgrade", () => {
    const price = mostExpensiveServerHubUpgradePrice({
      memoryLevel: 1,
      powerLevel: 0,
      speedLevel: 0,
      securityLevel: 0,
      lootLevel: 0,
    });
    // Disk 1→2 = 1000×11 = 11000; Data Yield first = 10000; CPU first = 2200
    assert.equal(price, 11_000);
  });

  it("pays a quarter daily and a rounded half weekly", () => {
    assert.equal(missionsDailyRewardMoney(11_000), 2_750);
    assert.equal(missionsWeeklyRewardMoney(11_000), 5_500);
    assert.equal(missionsWeeklyRewardMoney(2_201), 1_101);
  });

  it("uses Monday UTC as the week start", () => {
    assert.equal(missionsWeekStartUtc("2026-12-22"), "2026-12-21");
    assert.equal(missionsWeekStartUtc("2026-12-21"), "2026-12-21");
    assert.equal(missionsWeekStartUtc("2026-12-20"), "2026-12-14");
  });

  it("maps harder secret jobs to a Premium pack", () => {
    assert.equal(secretPackForDifficulty(1), "standard");
    assert.equal(secretPackForDifficulty(2), "standard");
    assert.equal(secretPackForDifficulty(3), "premium");
  });
});

describe("Missions target bands", () => {
  it("keeps slightly above targets between 50% and 80% steal success", () => {
    assert.equal(isMissionsSlightlyAboveChance(0.5), true);
    assert.equal(isMissionsSlightlyAboveChance(0.8), true);
    assert.equal(isMissionsSlightlyAboveChance(0.49), false);
    assert.equal(isMissionsSlightlyAboveChance(0.81), false);
  });

  it("keeps strong weekly targets between 30% and 50% steal success", () => {
    assert.equal(isMissionsStrongChance(0.3), true);
    assert.equal(isMissionsStrongChance(0.5), true);
    assert.equal(isMissionsStrongChance(0.29), false);
    assert.equal(isMissionsStrongChance(0.51), false);
  });
});

describe("Missions mixed hack types", () => {
  it("always allows Steal, and adds other jobs only when they make sense", () => {
    assert.deepEqual(
      missionsFeasibleHackTypes({
        targetKind: "npc",
        money: 0,
        heldData: 0,
      }),
      ["steal_data", "spy"],
    );
    assert.deepEqual(
      missionsFeasibleHackTypes({
        targetKind: "company",
        money: 10_000,
        heldData: 100,
      }),
      ["steal_data", "scam", "hidden_port", "sabotage"],
    );
    assert.ok(
      missionsFeasibleHackTypes({
        targetKind: "state",
        money: 100_000,
        heldData: 1,
      }).includes("disinfo"),
    );
    assert.equal(
      missionsFeasibleHackTypes({
        targetKind: "player",
        money: 0,
        heldData: 0,
      }).includes("counter_hack"),
      false,
    );
  });
});
