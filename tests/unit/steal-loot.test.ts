import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STEAL_LOOT_BASE_COST,
  STEAL_LOOT_COST_MULT,
  STEAL_LOOT_MAX_LEVEL,
  STEAL_QTY_MAX,
  STEAL_QTY_MIN,
  aiAgentPurchaseCost,
  aiAgentNextPurchaseCost,
  AI_AGENT_COST_RADIX,
  AI_AGENT_MAX_OWNED,
  rollStealPacketQty,
  stealLootUpgradeCost,
  stealQtyMaxForLevel,
  stealQtyMinForLevel,
} from "@h4ck/shared";

describe("prezzi agenti ×3", () => {
  it("1° gratis, 2° = 100000, poi ×3 fino allo slot 10", () => {
    assert.equal(AI_AGENT_COST_RADIX, 3);
    assert.equal(aiAgentPurchaseCost(1), 0);
    assert.equal(aiAgentPurchaseCost(2), 100_000);
    assert.equal(aiAgentPurchaseCost(3), 300_000);
    assert.equal(aiAgentPurchaseCost(4), 900_000);
    assert.equal(aiAgentPurchaseCost(5), 2_700_000);
    for (let n = 2; n <= AI_AGENT_MAX_OWNED; n++) {
      const expected = Math.floor(100_000 * 3 ** (n - 2));
      assert.equal(aiAgentPurchaseCost(n), expected, `slot ${n}`);
    }
    assert.equal(aiAgentPurchaseCost(10), 656_100_000);
    assert.equal(Number.isSafeInteger(aiAgentPurchaseCost(10)), true);
    assert.equal(aiAgentNextPurchaseCost(0), 0);
    assert.equal(aiAgentNextPurchaseCost(1), 100_000);
    assert.equal(aiAgentNextPurchaseCost(9), 656_100_000);
    assert.equal(aiAgentNextPurchaseCost(10), null);
    assert.throws(() => aiAgentPurchaseCost(11));
  });
});

describe("ServerHub Data Yield (steal loot)", () => {
  it("costi: 10000 poi ×1.8 con floor", () => {
    assert.equal(stealLootUpgradeCost(0), 10_000);
    assert.equal(stealLootUpgradeCost(1), 18_000);
    assert.equal(stealLootUpgradeCost(2), 32_400);
    for (let lv = 0; lv < STEAL_LOOT_MAX_LEVEL; lv++) {
      const expected = Math.floor(
        STEAL_LOOT_BASE_COST * Math.pow(STEAL_LOOT_COST_MULT, lv),
      );
      assert.equal(stealLootUpgradeCost(lv), expected, `from ${lv}`);
    }
    assert.equal(stealLootUpgradeCost(STEAL_LOOT_MAX_LEVEL), null);
  });

  it("range qty: ceil(10×1.1^k) … ceil(20×1.2^k)", () => {
    assert.equal(stealQtyMinForLevel(0), STEAL_QTY_MIN);
    assert.equal(stealQtyMaxForLevel(0), STEAL_QTY_MAX);
    assert.equal(stealQtyMinForLevel(15), 42);
    assert.equal(stealQtyMaxForLevel(15), 309);
    assert.equal(stealQtyMinForLevel(20), 68);
    assert.equal(stealQtyMaxForLevel(20), 767);
    assert.equal(stealQtyMinForLevel(1), Math.ceil(10 * 1.1));
    assert.equal(stealQtyMaxForLevel(1), Math.ceil(20 * 1.2));
  });

  it("roll uniforme intero nel range del livello", () => {
    assert.equal(rollStealPacketQty(0, () => 0), 10);
    assert.equal(rollStealPacketQty(0, () => 0.999999), 20);
    assert.equal(rollStealPacketQty(20, () => 0), 68);
    assert.equal(rollStealPacketQty(20, () => 0.999999), 767);
    // Legacy call form: random as first arg → level 0
    assert.equal(rollStealPacketQty(() => 0), 10);
  });
});
