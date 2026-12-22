/**
 * Costi ServerHub, sicurezza giocatore, saldi NPC lineari, sblocchi Store.
 * Attesi da docs/sistemi-gioco.md e economia-e-progressione.md.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  axisUpgradeCost,
  axisStat,
  playerTargetSecurity,
  worldNpcAvailableMoney,
  worldCompanyAvailableMoney,
  worldNpcTargetAvailableMoney,
  HARDENED_RACK_NPC_ID,
  HARDENED_RACK_NPC_MONEY,
  HARDENED_RACK_NPC_SEC,
  SERVERHUB_PRICE,
  WORKWORKWORK_PRICE,
  H4CK_PRICE,
  GLOBALNEWS23_PRICE,
  AI_AGENTS_PRICE,
  BITCH_PRICE,
  BIG_BLACK_MARKET_PRICE,
  ENTREPENIOUR_PRICE,
  OS_APPS,
  STORE_CATALOG,
  memoryCapForLevel,
  memoryUpgradeCost,
  MEMORY_CAP_PER_LEVEL,
  MEMORY_COST_MULT,
  serverHubNextUpgradeCost,
  serverHubVizMaxLevel,
  SERVERHUB_VIZ_COST_CAP,
  type ServerAxisId,
} from "@h4ck/shared";

describe("Disk capacità e costo", () => {
  it("cap ×5 per livello; costo ×11; viz Disk tetto derivato = 6", () => {
    assert.equal(MEMORY_CAP_PER_LEVEL, 5);
    assert.equal(MEMORY_COST_MULT, 11);
    assert.equal(memoryCapForLevel(0), 100);
    assert.equal(memoryCapForLevel(1), 1000);
    assert.equal(memoryCapForLevel(2), 5000);
    assert.equal(memoryCapForLevel(3), 25_000);
    assert.equal(memoryUpgradeCost(0), 1000);
    assert.equal(memoryUpgradeCost(1), 11_000);
    assert.equal(serverHubVizMaxLevel("memory"), 6);
  });
});

describe("costo upgrade ServerHub", () => {
  it("base 2200; Bandwidth ×1.50; CPU e Firewall ×1.82", () => {
    const base = 2200;
    assert.equal(axisUpgradeCost(0, "power"), base);
    assert.equal(axisUpgradeCost(0, "speed"), base);
    assert.equal(axisUpgradeCost(0, "security"), base);

    assert.equal(
      axisUpgradeCost(1, "speed"),
      Math.floor(base * Math.pow(1.5, 1)),
    );
    assert.equal(
      axisUpgradeCost(2, "speed"),
      Math.floor(base * Math.pow(1.5, 2)),
    );
    assert.equal(
      axisUpgradeCost(1, "power"),
      Math.floor(base * Math.pow(1.82, 1)),
    );
    assert.equal(
      axisUpgradeCost(1, "security"),
      Math.floor(base * Math.pow(1.82, 1)),
    );
    assert.equal(
      axisUpgradeCost(3, "power"),
      Math.floor(base * Math.pow(1.82, 3)),
    );
    assert.equal(
      axisUpgradeCost(3, "security"),
      Math.floor(base * Math.pow(1.82, 3)),
    );
  });
});

describe("tetto visuale ServerHub a 1 miliardo", () => {
  it("deriva il livello tetto dalle funzioni di costo reali (niente livelli fissi)", () => {
    const axes: ServerAxisId[] = [
      "memory",
      "power",
      "speed",
      "security",
      "loot",
    ];

    for (const axis of axes) {
      const maxLevel = serverHubVizMaxLevel(axis);
      assert.ok(Number.isInteger(maxLevel) && maxLevel >= 0, axis);

      if (axis === "loot") {
        // Data Yield has a hard max of 20; viz ceiling matches that cap.
        assert.equal(maxLevel, 20, "loot viz max = STEAL_LOOT_MAX_LEVEL");
        assert.equal(
          serverHubNextUpgradeCost(axis, maxLevel),
          Number.POSITIVE_INFINITY,
        );
        continue;
      }

      // Independent scan of the same cost functions: first level at/above the cap.
      let derived = -1;
      for (let level = 0; level < 256; level++) {
        const cost =
          axis === "memory"
            ? memoryUpgradeCost(level)
            : axisUpgradeCost(level, axis);
        if (cost >= SERVERHUB_VIZ_COST_CAP) {
          derived = level;
          break;
        }
      }
      assert.equal(maxLevel, derived, axis);

      const atCap = serverHubNextUpgradeCost(axis, maxLevel);
      assert.ok(
        atCap >= SERVERHUB_VIZ_COST_CAP,
        `${axis} cost at max level must reach cap`,
      );
      if (maxLevel > 0) {
        const before = serverHubNextUpgradeCost(axis, maxLevel - 1);
        assert.ok(
          before < SERVERHUB_VIZ_COST_CAP,
          `${axis} previous level must stay under cap`,
        );
      }

      // Next-upgrade helper must match the axis-specific cost function.
      assert.equal(
        serverHubNextUpgradeCost(axis, maxLevel),
        axis === "memory"
          ? memoryUpgradeCost(maxLevel)
          : axisUpgradeCost(maxLevel, axis),
        axis,
      );
    }
  });
});

describe("sicurezza giocatore (Firewall)", () => {
  it("senza server = 1; con server = 10 × 1.2^livello", () => {
    assert.equal(playerTargetSecurity(false, 0), 1);
    assert.equal(playerTargetSecurity(false, 99), 1);
    for (const level of [0, 1, 5, 10]) {
      const expected = 10 * Math.pow(1.2, level);
      assert.equal(axisStat(true, level), expected);
      assert.equal(playerTargetSecurity(true, level), expected);
    }
  });
});

describe("saldi NPC lineari", () => {
  it("persone 1000–100000 su livello di sicurezza 1…40", () => {
    assert.equal(worldNpcAvailableMoney(1), 1_000);
    assert.equal(worldNpcAvailableMoney(40), 100_000);
    // Interpolazione lineare documentata
    const midSec = 20;
    const t = (midSec - 1) / (40 - 1);
    const expectedMid = Math.round(1_000 + t * (100_000 - 1_000));
    assert.equal(worldNpcAvailableMoney(midSec), expectedMid);
    // Monotona
    assert.ok(worldNpcAvailableMoney(10) < worldNpcAvailableMoney(30));
  });

  it("HardenedRack_NPC fisso 500000 a livello di sicurezza 62", () => {
    assert.equal(HARDENED_RACK_NPC_SEC, 62);
    assert.equal(HARDENED_RACK_NPC_MONEY, 500_000);
    assert.equal(
      worldNpcTargetAvailableMoney(HARDENED_RACK_NPC_ID, 62),
      500_000,
    );
  });

  it("DunaTheDog saldo fisso 10 a livello di sicurezza 1", () => {
    assert.equal(
      worldNpcTargetAvailableMoney("npc-duna-the-dog", 1),
      10,
    );
  });

  it("aziende 5000000–100000000 su livello di sicurezza 100…320", () => {
    assert.equal(worldCompanyAvailableMoney(100), 5_000_000);
    assert.equal(worldCompanyAvailableMoney(320), 100_000_000);
    const midSec = 210;
    const t = (midSec - 100) / (320 - 100);
    const expectedMid = Math.round(5_000_000 + t * (100_000_000 - 5_000_000));
    assert.equal(worldCompanyAvailableMoney(midSec), expectedMid);
  });
});

describe("costi di sblocco app", () => {
  it("prezzi Store allineati ai documenti", () => {
    assert.equal(WORKWORKWORK_PRICE, 50);
    assert.equal(H4CK_PRICE, 200);
    assert.equal(SERVERHUB_PRICE, 100);
    assert.equal(GLOBALNEWS23_PRICE, 0);
    assert.equal(AI_AGENTS_PRICE, 10_000);
    assert.equal(BITCH_PRICE, 50_000);
    assert.equal(BIG_BLACK_MARKET_PRICE, 800);
    assert.equal(ENTREPENIOUR_PRICE, 100_000);

    assert.equal(STORE_CATALOG.moneybank.price, 0);
    assert.equal(STORE_CATALOG.moneybank.free, true);
    assert.equal(STORE_CATALOG.workworkwork.price, 50);
    assert.equal(STORE_CATALOG.workworkwork.free, false);
    assert.equal(STORE_CATALOG.h4ck.price, 200);
    assert.equal(STORE_CATALOG.h4ck.free, false);
    assert.equal(STORE_CATALOG.serverhub.price, 100);
    assert.equal(STORE_CATALOG.globalnews23.price, 0);
    assert.equal(STORE_CATALOG.globalnews23.free, true);
    assert.equal(OS_APPS.globalnews23.preinstalled, false);
    assert.equal(OS_APPS.moneybank.preinstalled, false);
    assert.equal(OS_APPS.userfaces.preinstalled, true);
    assert.equal(STORE_CATALOG.aiagents.price, 10_000);
    assert.equal(STORE_CATALOG.bitch.price, 50_000);
    assert.equal(STORE_CATALOG.bigblackmarket.price, 800);
    assert.equal(STORE_CATALOG.entrepeniour.price, 100_000);
    assert.equal(STORE_CATALOG.deaddropdonut.price, 80_000);
    assert.equal(STORE_CATALOG.deaddropdonut.free, false);
    assert.equal(OS_APPS.deaddropdonut.preinstalled, false);
    assert.equal(STORE_CATALOG.mail.price, 0);
    assert.equal(STORE_CATALOG.mail.free, true);
    assert.equal(STORE_CATALOG.virus.price, 420_000);
    assert.equal(STORE_CATALOG.antivirus.price, 123_000);
  });
});
