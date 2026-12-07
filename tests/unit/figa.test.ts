/**
 * F.I.G.A. deterministic sim, ×2.3 scoring, speed bonus, champion prize cap.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS,
  FIGA_CHAMPION_PRIZE_START,
  FIGA_ATTACK_ACTIVE,
  FIGA_ATTACK_RECOVERY,
  FIGA_ATTACK_STARTUP,
  FIGA_MAX_LEVEL,
  FIGA_SPEED_BONUS_FULL_TICKS,
  FIGA_SPEED_BONUS_ZERO_TICKS,
  createFigaFight,
  figaChampionPrizeAfterTakeovers,
  figaChampionPrizeCap,
  figaMulberry32,
  figaPointsForLevel,
  figaScoreFromFightTicks,
  figaSpeedBonusPoints,
  replayFigaRun,
  stepFigaFight,
  type FigaInputEvent,
  type FigaTickInput,
} from "../../packages/shared/src/figa.ts";

describe("figa scoring", () => {
  it("base points: livello 1 = 100, poi ×2.3 intero", () => {
    assert.equal(figaPointsForLevel(1), 100);
    assert.equal(figaPointsForLevel(2), 230);
    assert.equal(figaPointsForLevel(3), 529);
    assert.equal(figaPointsForLevel(4), 1216);
  });

  it("bonus velocità lineare fino a +50%", () => {
    const base = 100;
    assert.equal(
      figaSpeedBonusPoints(base, FIGA_SPEED_BONUS_FULL_TICKS),
      50,
    );
    assert.equal(
      figaSpeedBonusPoints(base, FIGA_SPEED_BONUS_FULL_TICKS - 10),
      50,
    );
    assert.equal(
      figaSpeedBonusPoints(base, FIGA_SPEED_BONUS_ZERO_TICKS),
      0,
    );
    assert.equal(
      figaSpeedBonusPoints(base, FIGA_SPEED_BONUS_ZERO_TICKS + 50),
      0,
    );
    const mid =
      (FIGA_SPEED_BONUS_FULL_TICKS + FIGA_SPEED_BONUS_ZERO_TICKS) / 2;
    assert.equal(figaSpeedBonusPoints(base, mid), 25);
  });

  it("punteggio run somma base + bonus per combattimento", () => {
    // Level 1 fast (full bonus 50) + level 2 slow (0) = 150 + 230
    assert.equal(
      figaScoreFromFightTicks([FIGA_SPEED_BONUS_FULL_TICKS, FIGA_SPEED_BONUS_ZERO_TICKS]),
      150 + 230,
    );
  });

  it("cumulativo con bonus pieno resta safe integer fino a FIGA_MAX_LEVEL", () => {
    const ticks = Array.from({ length: FIGA_MAX_LEVEL }, () =>
      FIGA_SPEED_BONUS_FULL_TICKS,
    );
    const score = figaScoreFromFightTicks(ticks);
    assert.ok(Number.isSafeInteger(score), `score ${score} must be safe`);
    assert.ok(score > 0);
    assert.equal(FIGA_MAX_LEVEL, 38);
  });

  it("premio campione cresce ×10 fino al 15° sorpasso poi resta fisso", () => {
    assert.equal(FIGA_CHAMPION_PRIZE_START, 10);
    assert.equal(FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS, 15);
    assert.equal(figaChampionPrizeAfterTakeovers(0), "10");
    assert.equal(figaChampionPrizeAfterTakeovers(1), "100");
    assert.equal(figaChampionPrizeAfterTakeovers(14), "1000000000000000");
    assert.equal(figaChampionPrizeAfterTakeovers(15), "1000000000000000");
    assert.equal(figaChampionPrizeAfterTakeovers(20), "1000000000000000");
    assert.equal(figaChampionPrizeCap(), "1000000000000000");
    assert.ok(Number.isSafeInteger(Number(figaChampionPrizeCap())));
  });
});

describe("figa deterministic sim", () => {
  it("stesso seed e stessi input producono lo stesso esito e score", () => {
    const seed = 0xc0ffee;
    const buildLog = (): FigaInputEvent[] => {
      const events: FigaInputEvent[] = [
        { tick: 0, left: false, right: false, attack: false },
      ];
      events.push({ tick: 1, left: false, right: true, attack: false });
      events.push({ tick: 40, left: false, right: false, attack: true });
      events.push({ tick: 41, left: false, right: false, attack: false });
      return events;
    };

    const a = replayFigaRun({ seed, fightLogs: [buildLog()] });
    const b = replayFigaRun({ seed, fightLogs: [buildLog()] });
    assert.deepEqual(a, b);
    if (a.levelsCleared > 0) {
      assert.equal(a.fights.length, a.levelsCleared);
      assert.equal(
        a.score,
        a.fights.reduce((s, f) => s + f.totalPoints, 0),
      );
    }
  });

  it("un attacco a vuoto lascia il giocatore in recovery", () => {
    const state = createFigaFight(1, 1);
    const rng = figaMulberry32(1);
    const thinking = { tick: 0 };
    const idle: FigaTickInput = { left: false, right: false, attack: false };
    state.player.x = 40;
    state.enemy.x = 280;
    stepFigaFight(
      state,
      { left: false, right: false, attack: true },
      rng,
      thinking,
    );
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
    assert.equal(bad.fights.length, 0);
  });
});
