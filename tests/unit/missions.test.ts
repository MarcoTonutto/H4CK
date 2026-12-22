import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  missionsDailyRewardMoney,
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
