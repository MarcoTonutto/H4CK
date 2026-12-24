/**
 * Listini upgrade: formula esistente, poi arrotondamento del prezzo.
 * Tabella Marco 2026-12-24.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aiAgentPurchaseCost,
  axisUpgradeCost,
  bitchDeleteUpgradeCost,
  deadDropDonutUpgradeCost,
  memoryUpgradeCost,
  nextSeatOpenCost,
  parallelThreadsUpgradeCost,
  roundUpgradeListPrice,
  stealLootUpgradeCost,
  syndicateUpgradeNextCost,
} from "@h4ck/shared";

describe("roundUpgradeListPrice", () => {
  it("sotto 100000 arrotonda al migliaio, metà verso l'alto", () => {
    assert.equal(roundUpgradeListPrice(18_400), 18_000);
    assert.equal(roundUpgradeListPrice(23_600), 24_000);
    assert.equal(roundUpgradeListPrice(2_200), 2_000);
    assert.equal(roundUpgradeListPrice(10_000), 10_000);
  });

  it("da 100000 tiene tre cifre significative, metà verso l'alto", () => {
    assert.equal(roundUpgradeListPrice(123_456_789), 123_000_000);
    assert.equal(roundUpgradeListPrice(114_622), 115_000);
    assert.equal(roundUpgradeListPrice(100_000), 100_000);
  });

  it("lascia 0 e non porta un prezzo positivo a 0", () => {
    assert.equal(roundUpgradeListPrice(0), 0);
    assert.throws(() => roundUpgradeListPrice(400));
  });
});

describe("listini upgrade tondi", () => {
  it("Disk", () => {
    const expected = [
      1_000, 11_000, 121_000, 1_330_000, 14_600_000, 161_000_000,
      1_770_000_000, 19_500_000_000, 214_000_000_000, 2_360_000_000_000,
      25_900_000_000_000, 285_000_000_000_000, 3_140_000_000_000_000,
    ];
    expected.forEach((price, level) => {
      assert.equal(memoryUpgradeCost(level), price, `Disk from ${level}`);
    });
  });

  it("CPU e Firewall", () => {
    const expected = [
      2_000, 4_000, 7_000, 13_000, 24_000, 44_000, 80_000, 146_000, 265_000,
      482_000, 877_000, 1_600_000, 2_910_000, 5_290_000, 9_630_000, 17_500_000,
      31_900_000, 58_000_000, 106_000_000, 192_000_000, 350_000_000,
      637_000_000, 1_160_000_000, 2_110_000_000, 3_840_000_000, 6_990_000_000,
      12_700_000_000, 23_100_000_000, 42_100_000_000, 76_600_000_000,
      139_000_000_000, 254_000_000_000, 462_000_000_000, 841_000_000_000,
      1_530_000_000_000, 2_790_000_000_000, 5_070_000_000_000,
      9_230_000_000_000, 16_800_000_000_000, 30_600_000_000_000,
      55_600_000_000_000, 101_000_000_000_000, 184_000_000_000_000,
      335_000_000_000_000, 610_000_000_000_000, 1_110_000_000_000_000,
      2_020_000_000_000_000, 3_680_000_000_000_000, 6_700_000_000_000_000,
    ];
    expected.forEach((price, level) => {
      assert.equal(axisUpgradeCost(level, "power"), price, `CPU from ${level}`);
      assert.equal(
        axisUpgradeCost(level, "security"),
        price,
        `Firewall from ${level}`,
      );
    });
  });

  it("Bandwidth", () => {
    const expected = [
      2_000, 3_000, 5_000, 7_000, 11_000, 17_000, 25_000, 38_000, 56_000,
      85_000, 127_000, 190_000, 285_000, 428_000, 642_000, 963_000, 1_450_000,
      2_170_000, 3_250_000, 4_880_000, 7_320_000, 11_000_000, 16_500_000,
      24_700_000, 37_000_000, 55_600_000, 83_300_000, 125_000_000, 187_000_000,
      281_000_000, 422_000_000, 633_000_000, 949_000_000, 1_420_000_000,
      2_140_000_000, 3_200_000_000, 4_810_000_000, 7_210_000_000,
      10_800_000_000, 16_200_000_000, 24_300_000_000, 36_500_000_000,
      54_700_000_000, 82_100_000_000, 123_000_000_000, 185_000_000_000,
      277_000_000_000, 416_000_000_000, 623_000_000_000, 935_000_000_000,
      1_400_000_000_000, 2_100_000_000_000, 3_160_000_000_000,
      4_730_000_000_000, 7_100_000_000_000, 10_700_000_000_000,
      16_000_000_000_000, 24_000_000_000_000, 36_000_000_000_000,
      53_900_000_000_000, 80_900_000_000_000, 121_000_000_000_000,
      182_000_000_000_000, 273_000_000_000_000, 410_000_000_000_000,
      614_000_000_000_000, 921_000_000_000_000, 1_380_000_000_000_000,
      2_070_000_000_000_000, 3_110_000_000_000_000, 4_660_000_000_000_000,
      7_000_000_000_000_000,
    ];
    expected.forEach((price, level) => {
      assert.equal(
        axisUpgradeCost(level, "speed"),
        price,
        `Bandwidth from ${level}`,
      );
    });
  });

  it("Data Yield 1.84 poi arrotondato", () => {
    const expected = [
      10_000, 18_000, 34_000, 62_000, 115_000, 211_000, 388_000, 714_000,
      1_310_000, 2_420_000, 4_450_000, 8_180_000, 15_100_000, 27_700_000,
      51_000_000, 93_800_000, 173_000_000, 318_000_000, 584_000_000,
      1_080_000_000,
    ];
    expected.forEach((price, level) => {
      assert.equal(stealLootUpgradeCost(level), price, `Data Yield from ${level}`);
    });
  });

  it("Parallel Threads, Dead Drop Donut, B.I.T.C.H., Syndicate, agenti, sedi", () => {
    assert.equal(parallelThreadsUpgradeCost(5), 3_130_000);
    assert.equal(parallelThreadsUpgradeCost(18), 3_810_000_000_000_000);
    assert.equal(deadDropDonutUpgradeCost(5), 12_500_000);
    assert.equal(bitchDeleteUpgradeCost(6), 313_000_000);
    assert.equal(bitchDeleteUpgradeCost(15), 610_000_000_000_000);
    assert.equal(syndicateUpgradeNextCost("combined_odds", 4), 313_000_000);
    assert.equal(syndicateUpgradeNextCost("quiet_channel", 4), 31_300_000);
    assert.equal(aiAgentPurchaseCost(9), 219_000_000);
    assert.equal(aiAgentPurchaseCost(10), 656_000_000);
    assert.equal(nextSeatOpenCost(8), 21_900_000_000);
    assert.equal(nextSeatOpenCost(19), 3_870_000_000_000_000);
  });
});
