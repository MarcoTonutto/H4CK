/**
 * F.I.G.A. deterministic sim, scoring, and champion prize progression.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FIGA_CHAMPION_PRIZE_START,
  FIGA_ATTACK_ACTIVE,
  FIGA_ATTACK_RECOVERY,
  FIGA_ATTACK_STARTUP,
  createFigaFight,
  figaChampionPrizeAfterTakeovers,
  figaMulberry32,
  figaPointsForLevel,
  figaScoreForClearedLevels,
  replayFigaRun,
  stepFigaFight,
  type FigaInputEvent,
  type FigaTickInput,
} from "../../packages/shared/src/figa.ts";

describe("figa scoring", () => {
  it("assegna punti = livello × 100", () => {
    assert.equal(figaPointsForLevel(1), 100);
    assert.equal(figaPointsForLevel(2), 200);
    assert.equal(figaPointsForLevel(5), 500);
    assert.equal(figaScoreForClearedLevels(0), 0);
    assert.equal(figaScoreForClearedLevels(1), 100);
    assert.equal(figaScoreForClearedLevels(3), 600);
    assert.equal(figaScoreForClearedLevels(4), 1000);
  });

  it("progressione premio campione ×10 senza tetto calcolato", () => {
    assert.equal(FIGA_CHAMPION_PRIZE_START, 10);
    assert.equal(figaChampionPrizeAfterTakeovers(0), "10");
    assert.equal(figaChampionPrizeAfterTakeovers(1), "100");
    assert.equal(figaChampionPrizeAfterTakeovers(2), "1000");
    assert.equal(figaChampionPrizeAfterTakeovers(3), "10000");
    assert.equal(figaChampionPrizeAfterTakeovers(8), "1000000000");
  });
});

describe("figa deterministic sim", () => {
  it("stesso seed e stessi input producono lo stesso esito", () => {
    const seed = 0xc0ffee;
    const buildLog = (): FigaInputEvent[] => {
      const events: FigaInputEvent[] = [{ tick: 0, left: false, right: false, attack: false }];
      // Walk right toward the foe, then attack in range.
      events.push({ tick: 1, left: false, right: true, attack: false });
      events.push({ tick: 40, left: false, right: false, attack: true });
      events.push({ tick: 41, left: false, right: false, attack: false });
      return events;
    };

    const a = replayFigaRun({ seed, fightLogs: [buildLog()] });
    const b = replayFigaRun({ seed, fightLogs: [buildLog()] });
    assert.deepEqual(a, b);
  });

  it("un attacco a vuoto lascia il giocatore in recovery", () => {
    const state = createFigaFight(1, 1);
    const rng = figaMulberry32(1);
    const thinking = { tick: 0 };
    const idle: FigaTickInput = { left: false, right: false, attack: false };
    // Face left (away) and swing into empty space near the left wall.
    state.player.x = 40;
    state.enemy.x = 280;
    stepFigaFight(state, { left: false, right: false, attack: true }, rng, thinking);
    assert.equal(state.player.phase.kind, "startup");
    for (let i = 0; i < FIGA_ATTACK_STARTUP; i++) {
      stepFigaFight(state, idle, rng, thinking);
    }
    assert.equal(state.player.phase.kind, "active");
    for (let i = 0; i < FIGA_ATTACK_ACTIVE; i++) {
      stepFigaFight(state, idle, rng, thinking);
    }
    assert.equal(state.player.phase.kind, "recovery");
    assert.equal(state.enemy.hp, 1);
    for (let i = 0; i < FIGA_ATTACK_RECOVERY; i++) {
      stepFigaFight(state, idle, rng, thinking);
    }
    assert.equal(state.player.phase.kind, "idle");
  });

  it("rifiuta un log con tick non crescenti", () => {
    const bad = replayFigaRun({
      seed: 7,
      fightLogs: [
        [
          { tick: 0, left: false, right: true, attack: false },
          { tick: 0, left: false, right: false, attack: true },
        ],
      ],
    });
    assert.equal(bad.levelsCleared, 0);
    assert.equal(bad.score, 0);
  });
});
