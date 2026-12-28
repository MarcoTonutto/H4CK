import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AI_HELPER_HACK_TYPES,
  AI_HELPER_MAX_OWNED,
  AI_HELPER_RUN_COST_PER_DAY,
  AI_HELPERS_PRICE,
  HELPER_DATA_YIELD_MAX_LEVEL,
  HELPER_DATA_YIELD_START_LEVEL,
  HELPER_PAUSE_MAX_LEVEL,
  HELPER_PAUSE_MIN_MS,
  HELPER_PAUSE_START_LEVEL,
  HELPER_PAUSE_START_MS,
  STORE_CATALOG,
  aiAgentPurchaseCost,
  aiHelperHackFitsTarget,
  aiHelperNextPurchaseCost,
  aiHelperPurchaseCost,
  aiHelperRunCost,
  crawlerDataYieldUpgradeCost,
  helperDataYieldUpgradeCost,
  HELPER_PAUSE_FIRST_UPGRADE_COST,
  HELPER_PAUSE_UPGRADE_MULTIPLIER,
  helperPauseMs,
  helperPauseUpgradeCost,
  isAiHelperHackType,
} from "@h4ck/shared";

describe("AIHelpers", () => {
  it("keeps Store unlock, purchase curve, and Hidden Port off the list", () => {
    assert.equal(AI_HELPERS_PRICE, 1_000_000);
    assert.equal(STORE_CATALOG.aihelpers.price, 1_000_000);
    assert.equal(STORE_CATALOG.aihelpers.free, false);
    assert.equal(aiHelperPurchaseCost(1), 0);
    assert.equal(aiHelperPurchaseCost(2), 1_000_000);
    assert.equal(aiHelperPurchaseCost(3), 5_000_000);
    assert.equal(AI_HELPER_MAX_OWNED, 10);
    assert.equal(isAiHelperHackType("hidden_port"), false);
    assert.equal(
      (AI_HELPER_HACK_TYPES as readonly string[]).includes("hidden_port"),
      false,
    );
    assert.equal(isAiHelperHackType("steal_data"), true);
    assert.equal(isAiHelperHackType("disinfo"), true);
  });

  it("uses the exact helper purchase prices and keeps DataCrawlers prices", () => {
    const helpers = [
      0, 1_000_000, 5_000_000, 25_000_000, 125_000_000, 625_000_000,
      3_125_000_000, 15_625_000_000, 78_125_000_000, 390_625_000_000,
    ];
    const crawlers = [
      0, 100_000, 300_000, 900_000, 2_700_000, 8_100_000, 24_300_000,
      72_900_000, 219_000_000, 656_000_000,
    ];
    helpers.forEach((price, owned) => {
      assert.equal(aiHelperPurchaseCost(owned + 1), price);
      assert.equal(aiHelperNextPurchaseCost(owned), price);
      assert.equal(aiAgentPurchaseCost(owned + 1), crawlers[owned]);
    });
    assert.equal(aiHelperNextPurchaseCost(10), null);
    assert.throws(() => aiHelperPurchaseCost(0));
    assert.throws(() => aiHelperPurchaseCost(11));
  });

  it("starts pause at 4 hours and takes six passages to 1 hour", () => {
    assert.equal(HELPER_PAUSE_START_LEVEL, 0);
    assert.equal(HELPER_PAUSE_MAX_LEVEL, 6);
    assert.equal(helperPauseMs(0), HELPER_PAUSE_START_MS);
    assert.equal(helperPauseMs(0), 4 * 60 * 60 * 1000);
    assert.equal(helperPauseMs(1), 3.5 * 60 * 60 * 1000);
    assert.equal(helperPauseMs(6), HELPER_PAUSE_MIN_MS);
    assert.equal(helperPauseMs(6), 60 * 60 * 1000);
    assert.equal(helperPauseUpgradeCost(6), null);
    assert.equal(HELPER_PAUSE_FIRST_UPGRADE_COST, 3_000_000);
    assert.equal(HELPER_PAUSE_UPGRADE_MULTIPLIER, 3);
    const pausePrices = [
      3_000_000, 9_000_000, 27_000_000, 81_000_000, 243_000_000, 729_000_000,
    ];
    pausePrices.forEach((price, level) => {
      assert.equal(helperPauseUpgradeCost(level), price);
    });
  });

  it("reuses crawler Data Yield prices and run cost per day", () => {
    assert.equal(HELPER_DATA_YIELD_START_LEVEL, 1);
    assert.equal(HELPER_DATA_YIELD_MAX_LEVEL, 20);
    assert.equal(
      helperDataYieldUpgradeCost(1),
      crawlerDataYieldUpgradeCost(1),
    );
    assert.equal(AI_HELPER_RUN_COST_PER_DAY, 100_000);
    assert.equal(aiHelperRunCost(1), 100_000);
    assert.equal(aiHelperRunCost(3), 300_000);
  });

  it("fits hacks to target kinds and leaves Hidden Port out", () => {
    assert.equal(aiHelperHackFitsTarget("steal_data", "npc"), true);
    assert.equal(aiHelperHackFitsTarget("spy", "state"), false);
    assert.equal(aiHelperHackFitsTarget("sabotage", "company"), true);
    assert.equal(aiHelperHackFitsTarget("disinfo", "state"), true);
    assert.equal(aiHelperHackFitsTarget("disinfo", "npc"), false);
    assert.equal(
      aiHelperHackFitsTarget("counter_hack", "player"),
      true,
    );
  });
});
