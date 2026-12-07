/**
 * F.I.G.A. defend/strike timing, ×2.3 scoring, speed bonus, champion prize.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FIGA_ATTACK_TICKS,
  FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS,
  FIGA_CHAMPION_PRIZE_START,
  FIGA_COUNTDOWN_TOTAL_TICKS,
  FIGA_EXPOSED_TICKS,
  FIGA_GUARD_BREAK_HITS,
  FIGA_MAX_LEVEL,
  FIGA_PLAYER_MAX_HP,
  FIGA_SPEED_BONUS_FULL_TICKS,
  FIGA_SPEED_BONUS_ZERO_TICKS,
  createFigaFight,
  figaChampionPrizeAfterTakeovers,
  figaChampionPrizeCap,
  figaEnemyMaxHp,
  figaMulberry32,
  figaPointsForLevel,
  figaScoreFromFightTicks,
  figaSpeedBonusPoints,
  replayFigaRun,
  stepFigaFight,
  type FigaInputEvent,
  type FigaTickInput,
} from "../../packages/shared/src/figa.ts";

function idle(): FigaTickInput {
  return { press: false };
}

function press(): FigaTickInput {
  return { press: true };
}

/** Skip countdown with no combat. */
function skipCountdown(
  state: ReturnType<typeof createFigaFight>,
  rng: () => number,
  thinking: { tick: number },
): void {
  while (state.countdown != null) {
    stepFigaFight(state, idle(), rng, thinking);
  }
}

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
      figaSpeedBonusPoints(base, FIGA_SPEED_BONUS_ZERO_TICKS),
      0,
    );
    const mid =
      (FIGA_SPEED_BONUS_FULL_TICKS + FIGA_SPEED_BONUS_ZERO_TICKS) / 2;
    assert.equal(figaSpeedBonusPoints(base, mid), 25);
  });

  it("punteggio run somma base + bonus per combattimento", () => {
    assert.equal(
      figaScoreFromFightTicks([
        FIGA_SPEED_BONUS_FULL_TICKS,
        FIGA_SPEED_BONUS_ZERO_TICKS,
      ]),
      150 + 230,
    );
  });

  it("cumulativo con bonus pieno resta safe integer fino a FIGA_MAX_LEVEL", () => {
    const ticks = Array.from({ length: FIGA_MAX_LEVEL }, () =>
      FIGA_SPEED_BONUS_FULL_TICKS,
    );
    const score = figaScoreFromFightTicks(ticks);
    assert.ok(Number.isSafeInteger(score), `score ${score} must be safe`);
    assert.equal(FIGA_MAX_LEVEL, 38);
  });

  it("premio campione cresce ×10 fino al 15° sorpasso poi resta fisso", () => {
    assert.equal(FIGA_CHAMPION_PRIZE_START, 10);
    assert.equal(FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS, 15);
    assert.equal(figaChampionPrizeAfterTakeovers(0), "10");
    assert.equal(figaChampionPrizeAfterTakeovers(14), "1000000000000000");
    assert.equal(figaChampionPrizeCap(), "1000000000000000");
  });

  it("vita nemico scala col livello", () => {
    assert.equal(figaEnemyMaxHp(1), 2);
    assert.equal(figaEnemyMaxHp(4), 3);
    assert.equal(FIGA_PLAYER_MAX_HP, 3);
  });

  it("tempi attacco ed esposizione sono 0.3s e 0.7s a 60 Hz", () => {
    assert.equal(FIGA_ATTACK_TICKS, 18);
    assert.equal(FIGA_EXPOSED_TICKS, 42);
    assert.equal(FIGA_GUARD_BREAK_HITS, 4);
  });
});

describe("figa defend / strike rules", () => {
  it("conto alla rovescia: niente combattimento fino a fine countdown", () => {
    const state = createFigaFight(1, 1);
    const rng = figaMulberry32(1);
    const thinking = { tick: 0 };
    assert.equal(state.countdown, "3");
    stepFigaFight(state, press(), rng, thinking);
    assert.equal(state.player.phase.kind, "defend");
    assert.ok(state.countdown != null);
    skipCountdown(state, rng, thinking);
    assert.equal(state.countdown, null);
    assert.equal(state.tick, FIGA_COUNTDOWN_TOTAL_TICKS);
    assert.equal(state.combatTicks, 0);
  });

  it("difesa ferma para i colpi; al 4° consecutivo la guardia si rompe", () => {
    const state = createFigaFight(9, 1);
    const rng = figaMulberry32(9);
    const thinking = { tick: 0 };
    skipCountdown(state, rng, thinking);

    for (let n = 1; n <= 3; n++) {
      state.enemy.phase = {
        kind: "attack",
        remaining: FIGA_ATTACK_TICKS,
        resolved: false,
      };
      stepFigaFight(state, idle(), rng, thinking);
      assert.equal(state.player.hp, FIGA_PLAYER_MAX_HP, `block ${n}`);
      assert.equal(state.player.blockedStreak, n);
      assert.equal(state.fx, "block");
      // Finish enemy attack+exposed without further resolves.
      state.enemy.phase = { kind: "defend" };
      state.enemy.blockedStreak = 0;
    }

    state.enemy.phase = {
      kind: "attack",
      remaining: FIGA_ATTACK_TICKS,
      resolved: false,
    };
    stepFigaFight(state, idle(), rng, thinking);
    assert.equal(state.player.hp, FIGA_PLAYER_MAX_HP - 1);
    assert.equal(state.player.blockedStreak, 0);
    assert.equal(state.fx, "hit");
  });

  it("attaccare azzera lo streak di parate", () => {
    const state = createFigaFight(3, 1);
    const rng = figaMulberry32(3);
    const thinking = { tick: 0 };
    skipCountdown(state, rng, thinking);
    state.player.blockedStreak = 3;
    stepFigaFight(state, press(), rng, thinking);
    assert.equal(state.player.phase.kind, "attack");
    assert.equal(state.player.blockedStreak, 0);
  });

  it("due colpi nella finestra da 0.3s vanno entrambi a vuoto", () => {
    const state = createFigaFight(5, 1);
    const rng = figaMulberry32(5);
    const thinking = { tick: 0 };
    skipCountdown(state, rng, thinking);
    const php = state.player.hp;
    const ehp = state.enemy.hp;
    // Force both into unresolved attack same tick resolve path.
    state.player.phase = {
      kind: "attack",
      remaining: FIGA_ATTACK_TICKS,
      resolved: false,
    };
    state.enemy.phase = {
      kind: "attack",
      remaining: FIGA_ATTACK_TICKS,
      resolved: false,
    };
    state.prevPlayerPress = true;
    stepFigaFight(state, idle(), rng, thinking);
    assert.equal(state.player.hp, php);
    assert.equal(state.enemy.hp, ehp);
    assert.equal(state.fx, "whiff");
  });

  it("colpo contro difesa viene parato; contro esposto colpisce", () => {
    const state = createFigaFight(7, 1);
    const rng = figaMulberry32(7);
    const thinking = { tick: 0 };
    skipCountdown(state, rng, thinking);

    state.player.phase = {
      kind: "attack",
      remaining: FIGA_ATTACK_TICKS,
      resolved: false,
    };
    state.enemy.phase = { kind: "defend" };
    state.prevPlayerPress = true;
    stepFigaFight(state, idle(), rng, thinking);
    assert.equal(state.enemy.hp, state.enemy.maxHp);
    assert.equal(state.fx, "block");

    state.player.phase = {
      kind: "attack",
      remaining: FIGA_ATTACK_TICKS,
      resolved: false,
    };
    state.enemy.phase = { kind: "exposed", remaining: 10 };
    state.enemy.blockedStreak = 0;
    stepFigaFight(state, idle(), rng, thinking);
    assert.equal(state.enemy.hp, state.enemy.maxHp - 1);
    assert.equal(state.fx, "hit");
  });

  it("dopo l'attacco resti esposto 0.7s senza poter agire", () => {
    const state = createFigaFight(11, 1);
    const rng = figaMulberry32(11);
    const thinking = { tick: 0 };
    skipCountdown(state, rng, thinking);
    stepFigaFight(state, press(), rng, thinking);
    assert.equal(state.player.phase.kind, "attack");
    // Press tick already advanced attack once; need ATTACK_TICKS-1 more to expose.
    for (let i = 0; i < FIGA_ATTACK_TICKS - 1; i++) {
      stepFigaFight(state, idle(), rng, thinking);
    }
    assert.equal(state.player.phase.kind, "exposed");
    if (state.player.phase.kind === "exposed") {
      assert.equal(state.player.phase.remaining, FIGA_EXPOSED_TICKS);
    }
    stepFigaFight(state, press(), rng, thinking);
    assert.equal(state.player.phase.kind, "exposed");
  });

  it("spammare il tasto fa perdere contro l'IA che punisce l'esposto", () => {
    const seed = 0x51a55;
    const fightSeed = (seed ^ Math.imul(1, 0x9e3779b9)) >>> 0;
    const rng = figaMulberry32(fightSeed);
    const state = createFigaFight(fightSeed, 1);
    const thinking = { tick: 0 };
    // Mash: rising edges as often as the phase allows.
    while (!state.winner && state.tick < 60 * 40) {
      const input = {
        press: state.player.phase.kind === "defend" || state.tick % 2 === 0,
      };
      stepFigaFight(state, input, rng, thinking);
    }
    assert.equal(state.winner, "enemy", "spam should lose");
  });

  it("stesso seed e stessi input: stesso esito", () => {
    const seed = 0xc0ffee;
    const buildLog = (): FigaInputEvent[] => {
      const events: FigaInputEvent[] = [{ tick: 0, press: false }];
      // After countdown, wait then strike once when it might land.
      const t0 = FIGA_COUNTDOWN_TOTAL_TICKS;
      events.push({ tick: t0 + 80, press: true });
      events.push({ tick: t0 + 81, press: false });
      events.push({ tick: t0 + 200, press: true });
      events.push({ tick: t0 + 201, press: false });
      return events;
    };
    const a = replayFigaRun({ seed, fightLogs: [buildLog()] });
    const b = replayFigaRun({ seed, fightLogs: [buildLog()] });
    assert.deepEqual(a, b);
  });

  it("rifiuta un log con tick non crescenti", () => {
    const bad = replayFigaRun({
      seed: 7,
      fightLogs: [
        [
          { tick: 0, press: false },
          { tick: 0, press: true },
        ],
      ],
    });
    assert.equal(bad.levelsCleared, 0);
    assert.equal(bad.score, 0);
  });
});
