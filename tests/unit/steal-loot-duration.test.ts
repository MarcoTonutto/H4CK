/**
 * Furto: durata ×2 + pavimenti; quantità 10–20; vendita 100 × quantità.
 * Attesi da docs/sistemi-gioco.md e economia-e-progressione.md.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  stealRawMinutes,
  stealMinutes,
  hackTimeFloorMinutes,
  rollStealPacketQty,
  npcSalePrice,
  STEAL_QTY_MIN,
  STEAL_QTY_MAX,
  GAMBERO_STEAL_TARGET_ID,
  GAMBERO_STEAL_TARGET_SEC,
  HACK_TIME_FLOOR_PLAYER_MIN,
  DUNA_THE_DOG_NPC_ID,
  DUNA_THE_DOG_STEAL_DURATION_MS,
  axisStat,
  gamberoTutorialInProgress,
  worldNpcStealDurationMsOverride,
} from "@h4ck/shared";

describe("durata e bottino furto", () => {
  it("steal_raw = 120 × livelloSicurezza / velocitàBanda", () => {
    assert.equal(stealRawMinutes(100, 10), (120 * 100) / 10);
    assert.equal(stealRawMinutes(40, 10), 480);
  });

  it("durata furto = max(pavimento, steal_raw × 2)", () => {
    const floorNpc = HACK_TIME_FLOOR_PLAYER_MIN;
    const floorHard = 120;
    assert.equal(floorNpc, 30);
    // Raw 480 → ×2 = 960 > 30
    assert.equal(stealMinutes(40, 10, floorNpc), 960);
    // Raw piccolo: pavimento persona 30
    assert.equal(stealMinutes(0.1, 10, floorNpc), floorNpc);
    // Azienda/stato: pavimento 120
    assert.equal(hackTimeFloorMinutes("company"), floorHard);
    assert.equal(hackTimeFloorMinutes("state"), floorHard);
    assert.equal(hackTimeFloorMinutes("npc"), floorNpc);
    assert.equal(hackTimeFloorMinutes("player"), floorNpc);
    assert.equal(stealMinutes(1, 10, floorHard), floorHard);
  });

  it("curva Sec 1 con server base = 30 minuti (pavimento persona 30)", () => {
    // Prima (CafeWiFi a livello 2, senza server): max(30, 120×2/1×2) = 480 minuti = 8 ore
    assert.equal(stealMinutes(2, 1, HACK_TIME_FLOOR_PLAYER_MIN), 480);
    // Curve Sec 1 + Bandwidth 10: max(30, 120×1/10×2) = 30 minuti
    assert.equal(
      stealMinutes(1, axisStat(true, 0), HACK_TIME_FLOOR_PLAYER_MIN),
      30,
    );
  });

  it("DunaTheDog: override 10s solo con tutorial in corso", () => {
    assert.equal(GAMBERO_STEAL_TARGET_ID, DUNA_THE_DOG_NPC_ID);
    assert.equal(GAMBERO_STEAL_TARGET_SEC, 1);
    assert.equal(DUNA_THE_DOG_STEAL_DURATION_MS, 10_000);
    assert.equal(gamberoTutorialInProgress("steal"), true);
    assert.equal(gamberoTutorialInProgress("final_mission"), true);
    assert.equal(gamberoTutorialInProgress("done"), false);
    assert.equal(gamberoTutorialInProgress(null), false);
    assert.equal(
      worldNpcStealDurationMsOverride(DUNA_THE_DOG_NPC_ID),
      null,
    );
    assert.equal(
      worldNpcStealDurationMsOverride(DUNA_THE_DOG_NPC_ID, {
        tutorialInProgress: false,
      }),
      null,
    );
    assert.equal(
      worldNpcStealDurationMsOverride(DUNA_THE_DOG_NPC_ID, {
        tutorialInProgress: true,
      }),
      10_000,
    );
    assert.equal(
      worldNpcStealDurationMsOverride("npc-cafe-wifi", {
        tutorialInProgress: true,
      }),
      null,
    );
  });

  it("quantità pacchetti uniforme in [10, 20] e prezzo vendita 100", () => {
    assert.equal(STEAL_QTY_MIN, 10);
    assert.equal(STEAL_QTY_MAX, 20);
    assert.equal(npcSalePrice(10), 100 * 10);
    assert.equal(npcSalePrice(15), 100 * 15);
    assert.equal(npcSalePrice(20), 100 * 20);

    const seen = new Set<number>();
    for (let i = 0; i <= 10; i++) {
      const q = rollStealPacketQty(() => i / 11);
      assert.ok(q >= 10 && q <= 20, `qty=${q}`);
      seen.add(q);
    }
    assert.equal(rollStealPacketQty(0, () => 0), 10);
    assert.equal(rollStealPacketQty(0, () => 0.999999), 20);
    assert.equal(rollStealPacketQty(() => 0), 10);
    assert.ok(seen.size >= 2, "span copre più valori");
  });
});
