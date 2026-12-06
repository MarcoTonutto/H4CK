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
  STORE_CATALOG,
  memoryUpgradeCost,
  serverHubNextUpgradeCost,
  serverHubVizMaxLevel,
  SERVERHUB_VIZ_COST_CAP,
  type ServerAxisId,
} from "@h4ck/shared";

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
  it("livello in cui il prossimo upgrade costa almeno 1 000 000 000", () => {
    const expected: Record<ServerAxisId, number> = {
      memory: 6,
      power: 22,
      speed: 33,
      security: 22,
    };

    for (const axis of Object.keys(expected) as ServerAxisId[]) {
      const maxLevel = serverHubVizMaxLevel(axis);
      assert.equal(maxLevel, expected[axis], axis);

      const atCap = serverHubNextUpgradeCost(axis, maxLevel);
      const before =
        maxLevel > 0 ? serverHubNextUpgradeCost(axis, maxLevel - 1) : 0;
      assert.ok(
        atCap >= SERVERHUB_VIZ_COST_CAP,
        `${axis} cost at max level must reach cap`,
      );
      if (maxLevel > 0) {
        assert.ok(
          before < SERVERHUB_VIZ_COST_CAP,
          `${axis} previous level must stay under cap`,
        );
      }
    }

    // Sanity: shared helpers match the known Disk / combat cost functions.
    assert.equal(serverHubNextUpgradeCost("memory", 6), memoryUpgradeCost(6));
    assert.equal(serverHubNextUpgradeCost("power", 22), axisUpgradeCost(22, "power"));
    assert.equal(serverHubNextUpgradeCost("speed", 33), axisUpgradeCost(33, "speed"));
    assert.equal(
      serverHubNextUpgradeCost("security", 22),
      axisUpgradeCost(22, "security"),
    );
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

  it("aziende 100000–1000000 su livello di sicurezza 100…320", () => {
    assert.equal(worldCompanyAvailableMoney(100), 100_000);
    assert.equal(worldCompanyAvailableMoney(320), 1_000_000);
    const midSec = 210;
    const t = (midSec - 100) / (320 - 100);
    const expectedMid = Math.round(100_000 + t * (1_000_000 - 100_000));
    assert.equal(worldCompanyAvailableMoney(midSec), expectedMid);
  });
});

describe("costi di sblocco app", () => {
  it("prezzi Store allineati ai documenti", () => {
    assert.equal(WORKWORKWORK_PRICE, 50);
    assert.equal(H4CK_PRICE, 200);
    assert.equal(SERVERHUB_PRICE, 100);
    assert.equal(GLOBALNEWS23_PRICE, 1_000);
    assert.equal(AI_AGENTS_PRICE, 15_000);
    assert.equal(BITCH_PRICE, 50_000);
    assert.equal(BIG_BLACK_MARKET_PRICE, 800);
    assert.equal(ENTREPENIOUR_PRICE, 2_000_000);

    assert.equal(STORE_CATALOG.moneybank.price, 0);
    assert.equal(STORE_CATALOG.moneybank.free, true);
    assert.equal(STORE_CATALOG.workworkwork.price, 50);
    assert.equal(STORE_CATALOG.workworkwork.free, false);
    assert.equal(STORE_CATALOG.h4ck.price, 200);
    assert.equal(STORE_CATALOG.h4ck.free, false);
    assert.equal(STORE_CATALOG.serverhub.price, 100);
    assert.equal(STORE_CATALOG.globalnews23.price, 1_000);
    assert.equal(STORE_CATALOG.aiagents.price, 15_000);
    assert.equal(STORE_CATALOG.bitch.price, 50_000);
    assert.equal(STORE_CATALOG.bigblackmarket.price, 800);
    assert.equal(STORE_CATALOG.entrepeniour.price, 2_000_000);
  });
});
