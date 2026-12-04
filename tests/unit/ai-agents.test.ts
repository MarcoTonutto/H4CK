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
  stealMinutes,
  hackTimeFloorMinutes,
  actionSuccessPercent,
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
  it("1° gratis, 2° = 100000, poi ×10 (nessun tetto di design sul roster)", () => {
    assert.equal(aiAgentPurchaseCost(1), 0);
    assert.equal(aiAgentPurchaseCost(2), 100_000);
    assert.equal(aiAgentPurchaseCost(3), 1_000_000);
    assert.equal(aiAgentPurchaseCost(4), 10_000_000);
    assert.equal(aiAgentPurchaseCost(5), 100_000_000);
    // Formula documentata: 100000 × 10^(n−2) per n≥2
    for (let n = 2; n <= 12; n++) {
      const expected = Math.floor(100_000 * 10 ** (n - 2));
      assert.equal(aiAgentPurchaseCost(n), expected, `slot ${n}`);
    }
    // Prossimo costo con 0 posseduti = primo gratis
    assert.equal(aiAgentNextPurchaseCost(0), 0);
    assert.equal(aiAgentNextPurchaseCost(1), 100_000);
  });

  it("slot 11 e 12 restano interi sicuri; oltre 12 il costo supera MAX_SAFE_INTEGER", () => {
    const cost11 = aiAgentPurchaseCost(11);
    const cost12 = aiAgentPurchaseCost(12);
    assert.equal(cost11, 100_000_000_000_000);
    assert.equal(cost12, 1_000_000_000_000_000);
    assert.equal(Number.isSafeInteger(cost11), true);
    assert.equal(Number.isSafeInteger(cost12), true);
    assert.equal(aiAgentNextPurchaseCost(10), cost11);
    assert.equal(aiAgentNextPurchaseCost(11), cost12);
    assert.equal(aiAgentNextPurchaseCost(12), null);
    assert.throws(() => aiAgentPurchaseCost(13));
    // 100000 × 10^(13−2) non è rappresentabile in modo esatto come Number
    assert.equal(Number.isSafeInteger(100_000 * 10 ** 11), false);
  });
});
