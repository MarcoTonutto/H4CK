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
    assert.equal(aiAgentPurchaseCost(6), 8_100_000);
    assert.equal(aiAgentPurchaseCost(7), 24_300_000);
    assert.equal(aiAgentPurchaseCost(8), 72_900_000);
    assert.equal(aiAgentPurchaseCost(9), 219_000_000);
    assert.equal(aiAgentPurchaseCost(10), 656_000_000);
    assert.equal(Number.isSafeInteger(aiAgentPurchaseCost(10)), true);
    assert.equal(aiAgentNextPurchaseCost(0), 0);
    assert.equal(aiAgentNextPurchaseCost(1), 100_000);
    assert.equal(aiAgentNextPurchaseCost(9), 656_000_000);
    assert.equal(aiAgentNextPurchaseCost(10), null);
    assert.throws(() => aiAgentPurchaseCost(11));
  });
});

/** floor(10000 × 1.84^(k−1)) via 184/100, then list-price rounding. */
const DATA_YIELD_PRICES: readonly number[] = [
  10_000, 18_000, 34_000, 62_000, 115_000, 211_000, 388_000, 714_000, 1_310_000,
  2_420_000, 4_450_000, 8_180_000, 15_100_000, 27_700_000, 51_000_000,
  93_800_000, 173_000_000, 318_000_000, 584_000_000, 1_080_000_000,
];

describe("ServerHub Data Yield (steal loot)", () => {
  it("costi: 10000 poi ×1.84 con floor razionale, poi listino tondo", () => {
    assert.equal(STEAL_LOOT_COST_MULT, 1.84);
    assert.equal(stealLootUpgradeCost(0), 10_000);
    assert.equal(stealLootUpgradeCost(1), 18_000);
    assert.equal(stealLootUpgradeCost(2), 34_000);
    assert.equal(stealLootUpgradeCost(19), 1_080_000_000);
    let cumulative = 0;
    for (let lv = 0; lv < STEAL_LOOT_MAX_LEVEL; lv++) {
      const cost = stealLootUpgradeCost(lv);
      assert.equal(cost, DATA_YIELD_PRICES[lv], `from ${lv} → ${lv + 1}`);
      cumulative += cost!;
    }
    assert.equal(cumulative, 2_360_512_000);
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
