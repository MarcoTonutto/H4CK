/**
 * Virus, Mail, Antivirus shared numbers confirmed by Marco.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANTIVIRUS_PRICE,
  MAIL_PRICE,
  VIRUS_CAMOUFLAGE_COST,
  VIRUS_CAMOUFLAGE_MS,
  VIRUS_CREATE_DATA_COST,
  VIRUS_CREATE_MS,
  VIRUS_PRICE,
  VIRUS_SIPHON_INTERVAL_MS,
  VIRUS_TYPE_BLURBS,
  VIRUS_TYPE_COLORS,
  VIRUS_TYPE_IDS,
  antivirusRemoveCost,
  antivirusScanCost,
  antivirusScanDurationMs,
  virusSiphonSlotUtc,
  cheapestAvailableServerHubUpgrade,
  memoryUpgradeCost,
  purchasePrice,
  applyVirusHackMods,
  applyVirusStealLootQty,
  virusHackModsFromCounts,
  virusMoneyStealAmount,
} from "@h4ck/shared";

describe("virus mail antivirus", () => {
  it("keeps confirmed Store and craft numbers", () => {
    assert.equal(MAIL_PRICE, 0);
    assert.equal(VIRUS_PRICE, 420_000);
    assert.equal(ANTIVIRUS_PRICE, 123_000);
    assert.equal(VIRUS_CREATE_DATA_COST, 5_000);
    assert.equal(VIRUS_CAMOUFLAGE_COST, 100_000);
    assert.equal(VIRUS_CAMOUFLAGE_MS, 4 * 60 * 60 * 1000);
    assert.equal(VIRUS_SIPHON_INTERVAL_MS, 3 * 60 * 60 * 1000);
    assert.equal(VIRUS_CREATE_MS.cash_siphon, 15 * 86_400_000);
    assert.equal(VIRUS_CREATE_MS.data_siphon, 3 * 86_400_000);
    assert.equal(VIRUS_CREATE_MS.slow_hack, 9 * 86_400_000);
    assert.equal(VIRUS_CREATE_MS.dull_hack, 12 * 86_400_000);
    assert.equal(VIRUS_CREATE_MS.thin_loot, 6 * 86_400_000);
    assert.equal(
      VIRUS_TYPE_BLURBS.cash_siphon,
      "Every 3 hours steals 5% of the infected player's money.",
    );
    assert.equal(
      VIRUS_TYPE_BLURBS.data_siphon,
      "Every 3 hours copies data from the infected player, like a steal. Their packets stay.",
    );
    assert.equal(
      VIRUS_TYPE_BLURBS.slow_hack,
      "Hacks launched by the infected player take 10% longer.",
    );
    assert.equal(
      VIRUS_TYPE_BLURBS.dull_hack,
      "Hacks launched by the infected player lose 5 percentage points of success.",
    );
    assert.equal(VIRUS_TYPE_COLORS.cash_siphon, "#d4af37");
    assert.equal(VIRUS_TYPE_COLORS.data_siphon, "#3cbf6a");
    assert.equal(VIRUS_TYPE_COLORS.slow_hack, "#3d8fd6");
    assert.equal(VIRUS_TYPE_COLORS.dull_hack, "#9aa3ad");
    assert.equal(VIRUS_TYPE_COLORS.thin_loot, "#e08a3c");
    assert.equal(Object.keys(VIRUS_TYPE_COLORS).length, VIRUS_TYPE_IDS.length);
  });

  it("stacks hack and loot effects", () => {
    const mods = virusHackModsFromCounts({ slowHack: 2, dullHack: 1 });
    assert.equal(mods.durationMult, 1.1 * 1.1);
    assert.equal(mods.successDelta, -0.05);
    const applied = applyVirusHackMods(
      { successChance: 0.5, durationMs: 10_000 },
      mods,
    );
    assert.equal(applied.successChance, 0.45);
    assert.equal(applied.durationMs, 12_100);
    assert.equal(applyVirusStealLootQty(100, 1), 95);
    assert.equal(applyVirusStealLootQty(100, 2), 90);
    assert.equal(virusMoneyStealAmount(1000), 50);
  });

  it("prices scan at half the cheapest available ServerHub upgrade", () => {
    const noServerLevels = {
      memoryLevel: 0,
      powerLevel: 0,
      speedLevel: 0,
      securityLevel: 0,
      lootLevel: 0,
    };
    const cheapestNoServer = cheapestAvailableServerHubUpgrade(
      false,
      noServerLevels,
    );
    assert.equal(cheapestNoServer, memoryUpgradeCost(0));
    assert.equal(
      antivirusScanCost(false, noServerLevels),
      Math.floor((cheapestNoServer ?? 0) / 2),
    );
    assert.equal(antivirusScanCost(false, noServerLevels), 500);
    assert.equal(
      antivirusRemoveCost(false, noServerLevels),
      antivirusScanCost(false, noServerLevels),
    );
    assert.equal(
      purchasePrice(antivirusScanCost(false, noServerLevels) ?? 0, true),
      485,
    );

    const afterFirstServer = {
      memoryLevel: 1,
      powerLevel: 0,
      speedLevel: 0,
      securityLevel: 0,
      lootLevel: 0,
    };
    const cheapestAfterFirst = cheapestAvailableServerHubUpgrade(
      true,
      afterFirstServer,
    );
    assert.equal(cheapestAfterFirst, 2_000);
    assert.equal(antivirusScanCost(true, afterFirstServer), 1_000);
    assert.equal(
      antivirusRemoveCost(true, afterFirstServer),
      antivirusScanCost(true, afterFirstServer),
    );
    assert.equal(
      purchasePrice(antivirusScanCost(true, afterFirstServer) ?? 0, true),
      970,
    );

    assert.equal(antivirusScanDurationMs(0), 24 * 60 * 60 * 1000);
    assert.equal(antivirusScanDurationMs(2), 48 * 60 * 60 * 1000);
  });

  it("places siphon windows on the 3 hour game clock", () => {
    assert.equal(
      virusSiphonSlotUtc(new Date("2026-12-26T00:00:00.000Z")),
      "2026-12-26T00:00:00.000Z",
    );
    assert.equal(
      virusSiphonSlotUtc(new Date("2026-12-26T02:59:59.000Z")),
      "2026-12-26T00:00:00.000Z",
    );
    assert.equal(
      virusSiphonSlotUtc(new Date("2026-12-26T03:00:00.000Z")),
      "2026-12-26T03:00:00.000Z",
    );
    assert.equal(
      virusSiphonSlotUtc(new Date("2026-12-26T16:10:00.000Z")),
      "2026-12-26T15:00:00.000Z",
    );
  });
});
