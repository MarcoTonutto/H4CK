import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isMissionsSlightlyAboveChance,
  isMissionsStrongChance,
  missionsDailyRewardMoney,
  missionsFeasibleHackTypes,
  missionsWeekStartUtc,
  missionsWeeklyRewardMoney,
  cheapestServerHubUpgradePrice,
  missionsBonusPack,
  missionsCount,
  missionsPackCards,
} from "@h4ck/shared";

describe("Missions rewards", () => {
  it("picks the cheapest next ServerHub upgrade", () => {
    const price = cheapestServerHubUpgradePrice({
      memoryLevel: 1,
      powerLevel: 0,
      speedLevel: 0,
      securityLevel: 0,
      lootLevel: 0,
    });
    // Disk 1→2 = 11000; Data Yield first = 10000; CPU first list price = 2000
    assert.equal(price, 2_000);
  });

  it("skips Data Yield at max level when picking the cheapest upgrade", () => {
    const price = cheapestServerHubUpgradePrice({
      memoryLevel: 2,
      powerLevel: 2,
      speedLevel: 3,
      securityLevel: 2,
      lootLevel: 20,
    });
    // CPU 2→3 and Firewall 2→3 list price after rounding = 7000
    assert.equal(price, 7_000);
  });

  it("pays a quarter daily and two thirds weekly, rounded", () => {
    assert.equal(missionsDailyRewardMoney(2_200), 550);
    assert.equal(missionsWeeklyRewardMoney(2_200), 1_467);
    assert.equal(missionsWeeklyRewardMoney(3_300), 2_200);
    assert.equal(missionsDailyRewardMoney(1_000), 250);
    assert.equal(missionsWeeklyRewardMoney(1_000), 667);
  });

  it("uses Monday UTC as the week start", () => {
    assert.equal(missionsWeekStartUtc("2026-12-22"), "2026-12-21");
    assert.equal(missionsWeekStartUtc("2026-12-21"), "2026-12-21");
    assert.equal(missionsWeekStartUtc("2026-12-20"), "2026-12-14");
  });

  it("offers three jobs per period and a pack for finishing them all", () => {
    assert.equal(missionsCount("daily"), 3);
    assert.equal(missionsCount("weekly"), 3);
    assert.equal(missionsBonusPack("daily"), "standard");
    assert.equal(missionsBonusPack("weekly"), "premium");
    assert.equal(missionsPackCards("standard"), 3);
    assert.equal(missionsPackCards("premium"), 5);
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
    assert.equal(
      missionsFeasibleHackTypes({
        targetKind: "state",
        money: 100_000,
        heldData: 1,
      }).includes("disinfo"),
      false,
    );
    assert.equal(
      missionsFeasibleHackTypes({
        targetKind: "state",
        money: 100_000,
        heldData: 1,
        fakeNewserInstalled: false,
      }).includes("block_services"),
      false,
    );
    assert.ok(
      missionsFeasibleHackTypes({
        targetKind: "state",
        money: 100_000,
        heldData: 1,
        fakeNewserInstalled: true,
      }).includes("disinfo"),
    );
    assert.ok(
      missionsFeasibleHackTypes({
        targetKind: "state",
        money: 100_000,
        heldData: 1,
        fakeNewserInstalled: true,
      }).includes("block_services"),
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
