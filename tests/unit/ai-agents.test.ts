/**
 * Fasce rischio agenti 80/50/30 e prezzi acquisto.
 * Attesi da docs/sistemi-gioco.md e economia-e-progressione.md.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aiRiskBandForSuccessPercent,
  isAiRiskTargetEligible,
  aiAgentPurchaseCost,
  aiAgentNextPurchaseCost,
  AI_AGENT_START_ACTIONS,
  stealMinutes,
  hackTimeFloorMinutes,
  actionSuccessPercent,
  crawlerDataYieldUpgradeCost,
  crawlerStealQtyMaxForLevel,
  crawlerStealQtyMinForLevel,
  stealLootUpgradeCost,
  roundUpgradeListPrice,
} from "@h4ck/shared";

describe("fasce agenti per percentuale di successo", () => {
  it("confini esatti: 80 facile, 50 medio, 30 difficile, sotto 30 scartato", () => {
    assert.equal(aiRiskBandForSuccessPercent(100), "easy");
    assert.equal(aiRiskBandForSuccessPercent(80), "easy");
    assert.equal(aiRiskBandForSuccessPercent(79), "mid");
    assert.equal(aiRiskBandForSuccessPercent(50), "mid");
    assert.equal(aiRiskBandForSuccessPercent(49), "hard");
    assert.equal(aiRiskBandForSuccessPercent(30), "hard");
    assert.equal(aiRiskBandForSuccessPercent(29), null);
    assert.equal(aiRiskBandForSuccessPercent(0), null);
  });

  it("difficile con durata furto >= 5 giorni è scartato", () => {
    // Servono: % arrotondato in [30, 49] e stealMinutes >= 5×24×60.
    // Con velocità 10: sec/speed >= 30 → sec >= 300.
    // Con potenza ~96 e sec 300 la grezza cade in fascia difficile.
    const attackerPower = 96;
    const attackerSpeed = 10;
    const secTarget = 300;
    const pct = actionSuccessPercent(attackerPower, secTarget, "steal");
    assert.equal(aiRiskBandForSuccessPercent(pct), "hard", `pct=${pct}`);

    const stealMin = stealMinutes(
      secTarget,
      attackerSpeed,
      hackTimeFloorMinutes("npc"),
    );
    const fiveDaysMin = 5 * 24 * 60;
    assert.ok(
      stealMin >= fiveDaysMin,
      `durata furto ${stealMin} min deve essere >= ${fiveDaysMin}`,
    );

    assert.equal(
      isAiRiskTargetEligible({
        risk: "hard",
        secTarget,
        attackerPower,
        attackerSpeed,
        targetKind: "npc",
        hackType: "steal",
      }),
      false,
      "hard + furto >= 5 giorni → non eleggibile",
    );
  });

  it("difficile con durata furto sotto 5 giorni resta eleggibile", () => {
    // Alta velocità → furto corto; potenza bassa → % in fascia hard
    const attackerPower = 10;
    const attackerSpeed = 1000;
    // Cerca un sec che dia 30–49%
    let foundSec: number | null = null;
    for (let sec = 20; sec < 200; sec++) {
      const band = aiRiskBandForSuccessPercent(
        actionSuccessPercent(attackerPower, sec, "steal"),
      );
      if (band === "hard") {
        const mins = stealMinutes(
          sec,
          attackerSpeed,
          hackTimeFloorMinutes("npc"),
        );
        if (mins < 5 * 24 * 60) {
          foundSec = sec;
          break;
        }
      }
    }
    assert.ok(foundSec !== null, "serve un sec di prova in fascia hard corta");
    assert.equal(
      isAiRiskTargetEligible({
        risk: "hard",
        secTarget: foundSec!,
        attackerPower,
        attackerSpeed,
        targetKind: "npc",
        hackType: "steal",
      }),
      true,
    );
  });
});

describe("prezzi agenti", () => {
  it("1° gratis, 2° = 100000, poi ×3 fino allo slot 10", () => {
    assert.equal(aiAgentPurchaseCost(1), 0);
    assert.equal(aiAgentPurchaseCost(2), 100_000);
    assert.equal(aiAgentPurchaseCost(3), 300_000);
    assert.equal(aiAgentPurchaseCost(4), 900_000);
    assert.equal(aiAgentPurchaseCost(5), 2_700_000);
    assert.equal(aiAgentPurchaseCost(6), 8_100_000);
    assert.equal(aiAgentPurchaseCost(7), 24_300_000);
    assert.equal(aiAgentPurchaseCost(8), 72_900_000);
    assert.equal(aiAgentPurchaseCost(9), 219_000_000);
    assert.equal(aiAgentNextPurchaseCost(0), 0);
    assert.equal(aiAgentNextPurchaseCost(1), 100_000);
    assert.equal(aiAgentNextPurchaseCost(9), 656_000_000);
    assert.equal(aiAgentNextPurchaseCost(10), null);
  });

  it("l'11° agente è rifiutato; i primi 10 restano acquistabili ai prezzi attuali", () => {
    assert.equal(aiAgentPurchaseCost(10), 656_000_000);
    assert.equal(Number.isSafeInteger(aiAgentPurchaseCost(10)), true);
    assert.throws(() => aiAgentPurchaseCost(11));
    assert.throws(() => aiAgentPurchaseCost(12));
    assert.equal(aiAgentNextPurchaseCost(10), null);
    assert.equal(aiAgentNextPurchaseCost(11), null);
  });

  it("le azioni avviabili sono solo furto", () => {
    assert.deepEqual([...AI_AGENT_START_ACTIONS], ["steal"]);
  });
});

describe("Data Yield del crawler", () => {
  it("livello 1 usa la stessa quantita del Data Yield 1, non il livello 0", () => {
    assert.equal(crawlerStealQtyMinForLevel(1), 14);
    assert.equal(crawlerStealQtyMaxForLevel(1), 27);
    assert.equal(crawlerStealQtyMinForLevel(20), 2_580);
    assert.equal(crawlerStealQtyMaxForLevel(20), 5_159);
  });

  it("prezzo: meta del listino Data Yield, poi lo stesso arrotondamento", () => {
    assert.equal(stealLootUpgradeCost(1), 18_000);
    assert.equal(crawlerDataYieldUpgradeCost(1), 9_000);
    assert.equal(stealLootUpgradeCost(19), 1_080_000_000);
    assert.equal(crawlerDataYieldUpgradeCost(19), 540_000_000);
    assert.equal(
      crawlerDataYieldUpgradeCost(4),
      roundUpgradeListPrice((stealLootUpgradeCost(4) ?? 0) / 2),
    );
    assert.equal(crawlerDataYieldUpgradeCost(4), 58_000);
    assert.equal(crawlerDataYieldUpgradeCost(20), null);
  });
});
