import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STEAL_LOOT_BASE_COST,
  STEAL_LOOT_COST_MULT,
  STEAL_LOOT_MAX_LEVEL,
  STEAL_LOOT_QTY_GROWTH,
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

/** Marco lock 2026-12-14: floor(10000 × 1.69^(k−1)) via 169/100 (not Math.pow). */
const DATA_YIELD_PRICES: readonly number[] = [
  10_000, 16_900, 28_561, 48_268, 81_573, 137_858, 232_980, 393_737, 665_416,
  1_124_554, 1_900_496, 3_211_838, 5_428_007, 9_173_333, 15_502_932, 26_199_956,
  44_277_926, 74_829_695, 126_462_185, 213_721_093,
];

describe("ServerHub Data Yield (steal loot)", () => {
  it("costi: 10000 poi ×1.69 con floor razionale (tabella Marco)", () => {
    assert.equal(STEAL_LOOT_COST_MULT, 1.69);
    assert.equal(stealLootUpgradeCost(0), 10_000);
    assert.equal(stealLootUpgradeCost(1), 16_900);
    assert.equal(stealLootUpgradeCost(2), 28_561);
    assert.equal(stealLootUpgradeCost(19), 213_721_093);
    let cumulative = 0;
    for (let lv = 0; lv < STEAL_LOOT_MAX_LEVEL; lv++) {
      const cost = stealLootUpgradeCost(lv);
      assert.equal(cost, DATA_YIELD_PRICES[lv], `from ${lv} → ${lv + 1}`);
      cumulative += cost!;
    }
    assert.equal(cumulative, 523_447_308);
    assert.equal(stealLootUpgradeCost(STEAL_LOOT_MAX_LEVEL), null);
    assert.equal(STEAL_LOOT_BASE_COST, 10_000);
  });

  it("range qty: ceil(10×1.32^k) … ceil(20×1.32^k) (stesso moltiplicatore)", () => {
    assert.equal(STEAL_LOOT_QTY_GROWTH, 1.32);
    assert.equal(stealQtyMinForLevel(0), STEAL_QTY_MIN);
    assert.equal(stealQtyMaxForLevel(0), STEAL_QTY_MAX);
    assert.equal(stealQtyMinForLevel(1), 14);
    assert.equal(stealQtyMaxForLevel(1), 27);
    assert.equal(stealQtyMinForLevel(10), 161);
    assert.equal(stealQtyMaxForLevel(10), 322);
    assert.equal(stealQtyMinForLevel(15), 644);
    assert.equal(stealQtyMaxForLevel(15), 1_288);
    assert.equal(stealQtyMinForLevel(20), 2_580);
    assert.equal(stealQtyMaxForLevel(20), 5_159);
  });

  it("roll uniforme intero nel range del livello", () => {
    assert.equal(rollStealPacketQty(0, () => 0), 10);
    assert.equal(rollStealPacketQty(0, () => 0.999999), 20);
    assert.equal(rollStealPacketQty(20, () => 0), 2_580);
    assert.equal(rollStealPacketQty(20, () => 0.999999), 5_159);
    // Legacy call form: random as first arg → level 0
    assert.equal(rollStealPacketQty(() => 0), 10);
  });
});
