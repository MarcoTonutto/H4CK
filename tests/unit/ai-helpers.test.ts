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
  aiHelperHackFitsTarget,
  aiHelperPurchaseCost,
  aiHelperRunCost,
  crawlerDataYieldUpgradeCost,
  helperDataYieldUpgradeCost,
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
    assert.equal(aiHelperPurchaseCost(2), 100_000);
    assert.equal(aiHelperPurchaseCost(3), 300_000);
    assert.equal(AI_HELPER_MAX_OWNED, 10);
    assert.equal(isAiHelperHackType("hidden_port"), false);
    assert.equal(
      (AI_HELPER_HACK_TYPES as readonly string[]).includes("hidden_port"),
      false,
    );
    assert.equal(isAiHelperHackType("steal_data"), true);
    assert.equal(isAiHelperHackType("disinfo"), true);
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
    assert.equal(
      helperPauseUpgradeCost(0),
      helperDataYieldUpgradeCost(HELPER_DATA_YIELD_START_LEVEL),
    );
    assert.equal(
      helperPauseUpgradeCost(0),
      crawlerDataYieldUpgradeCost(1),
    );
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
