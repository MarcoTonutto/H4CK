/**
 * F.I.G.A. defend/strike timing, linear 100×n scoring, speed bonus,
 * champion prize, unlimited levels + logarithmic AI skill.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FIGA_AI_LOG_KAPPA,
  FIGA_AI_LOG_TAU,
  FIGA_AI_MISS_OPENING_CHANCE_EASY,
  FIGA_AI_MISS_OPENING_CHANCE_HARD,
  FIGA_AI_REACT_MAX_TICKS_EASY,
  FIGA_AI_REACT_MIN_TICKS_EASY,
  FIGA_AI_REACT_MAX_TICKS_HARD,
  FIGA_AI_REACT_MIN_TICKS_HARD,
  FIGA_ATTACK_TICKS,
  FIGA_CHAMPION_PRIZE,
  FIGA_COUNTDOWN_TOTAL_TICKS,
  FIGA_EXPOSED_TICKS,
  FIGA_GUARD_BREAK_HITS,
  FIGA_LEVEL_BASE_POINTS_PER_LEVEL,
  FIGA_MAX_INPUT_EVENTS,
  FIGA_MAX_LEVEL,
  FIGA_PLAYER_MAX_HP,
  FIGA_REPLAY_MAX_MS,
  FIGA_SPEED_BONUS_FULL_TICKS,
  FIGA_SPEED_BONUS_ZERO_TICKS,
  FIGA_STARTS_PER_ACCOUNT_PER_HOUR,
  FIGA_SUBMIT_BODY_MAX_BYTES,
  FIGA_TICK_HZ,
  FIGA_TIMING_MIN_RATIO,
  FIGA_TIMING_REJECT_RATIO,
  createFigaEnemyThinking,
  createFigaFight,
  figaAiForLevel,
  figaAiSkill01,
  figaChampionPrizeAmount,
  figaEnemyMaxHp,
  figaInvertLegacyFullBonusLevels,
  figaLegacyFullBonusRunScoreBig,
  figaLinearFullBonusRunScore,
  figaMulberry32,
  figaPointsForLevel,
  figaReconvertLegacyFullBonusScore,
  figaScoreCmp,
  figaExpectedDurationMs,
  figaScoreFromFightTicks,
  figaSpeedBonusPoints,
  figaTimingVerdict,
  replayFigaRun,
  stepFigaFight,
  type FigaEnemyThinking,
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
  thinking: FigaEnemyThinking,
): void {
  while (state.countdown != null) {
    stepFigaFight(state, idle(), rng, thinking);
  }
}

describe("figa scoring", () => {
  it("base points: livello n = 100 × n", () => {
    assert.equal(FIGA_LEVEL_BASE_POINTS_PER_LEVEL, 100);
    assert.equal(figaPointsForLevel(1), 100);
    assert.equal(figaPointsForLevel(2), 200);
    assert.equal(figaPointsForLevel(3), 300);
    assert.equal(figaPointsForLevel(32), 3200);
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
      150 + 200,
    );
  });

  it("bonus pieno cumulativo: 32→79200, 38→111150, 60→274500", () => {
    assert.equal(figaLinearFullBonusRunScore(32), 79_200);
    assert.equal(figaLinearFullBonusRunScore(38), 111_150);
    assert.equal(figaLinearFullBonusRunScore(60), 274_500);
    assert.equal(figaLinearFullBonusRunScore(31), 74_400);
    assert.equal(figaLinearFullBonusRunScore(8), 5_400);
    assert.equal(figaLinearFullBonusRunScore(2), 450);
    assert.equal(FIGA_MAX_LEVEL, 500);
    assert.ok(
      figaLinearFullBonusRunScore(FIGA_MAX_LEVEL) < Number.MAX_SAFE_INTEGER,
    );
  });

  it("inversione legacy ×2.3 bonus pieno è esatta e unica", () => {
    assert.equal(figaInvertLegacyFullBonusLevels(495), 2);
    assert.equal(figaInvertLegacyFullBonusLevels(90_155), 8);
    assert.equal(figaInvertLegacyFullBonusLevels("18848192847380"), 31);
    assert.equal(figaInvertLegacyFullBonusLevels("6417480663708077"), 38);
    assert.equal(figaInvertLegacyFullBonusLevels(12345), null);
    const turbo = figaReconvertLegacyFullBonusScore("6417480663708077");
    assert.deepEqual(turbo, { levels: 38, newScore: "111150" });
    assert.equal(figaLegacyFullBonusRunScoreBig(2), 495n);
  });

  it("figaScoreCmp confronta stringhe decimali", () => {
    assert.equal(figaScoreCmp("100", "99"), 1);
    assert.equal(figaScoreCmp("99", "100"), -1);
    assert.equal(figaScoreCmp("100", "100"), 0);
    assert.equal(figaScoreCmp("9007199254740993", "9007199254740992"), 1);
  });

  it("premio campione fisso 10000 a ogni cambio di primo posto", () => {
    assert.equal(FIGA_CHAMPION_PRIZE, 10_000);
    assert.equal(figaChampionPrizeAmount(), "10000");
  });

  it("vita nemico cresce del 2.3% composto per round", () => {
    assert.equal(figaEnemyMaxHp(1), 2);
    assert.equal(figaEnemyMaxHp(5), 2);
    assert.equal(figaEnemyMaxHp(20), 3);
    assert.equal(figaEnemyMaxHp(50), 6);
    assert.equal(figaEnemyMaxHp(100), 19);
    assert.equal(FIGA_PLAYER_MAX_HP, 3);
  });

  it("tempi attacco ed esposizione sono 0.2s e 0.4s a 60 Hz", () => {
    assert.equal(FIGA_ATTACK_TICKS, 12);
    assert.equal(FIGA_EXPOSED_TICKS, 24);
    assert.equal(FIGA_GUARD_BREAK_HITS, 2);
  });
});

describe("figa defend / strike rules", () => {
  it("conto alla rovescia: niente combattimento fino a fine countdown", () => {
    const state = createFigaFight(1, 1);
    const rng = figaMulberry32(1);
    const thinking = createFigaEnemyThinking();
    assert.equal(state.countdown, "3");
    stepFigaFight(state, press(), rng, thinking);
    assert.equal(state.player.phase.kind, "defend");
    assert.ok(state.countdown != null);
    skipCountdown(state, rng, thinking);
    assert.equal(state.countdown, null);
    assert.equal(state.tick, FIGA_COUNTDOWN_TOTAL_TICKS);
    assert.equal(state.combatTicks, 0);
  });

  it("difesa ferma para i colpi; al 2° consecutivo la guardia si rompe", () => {
    const state = createFigaFight(9, 1);
    const rng = figaMulberry32(9);
    const thinking = createFigaEnemyThinking();
    skipCountdown(state, rng, thinking);

    state.enemy.phase = {
      kind: "attack",
      remaining: FIGA_ATTACK_TICKS,
      resolved: false,
    };
    stepFigaFight(state, idle(), rng, thinking);
    assert.equal(state.player.hp, FIGA_PLAYER_MAX_HP);
    assert.equal(state.player.blockedStreak, 1);
    assert.equal(state.fx, "block");
    state.enemy.phase = { kind: "defend" };
    state.enemy.blockedStreak = 0;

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

  it("la guardia rotta al 2° vale anche contro l'avversario", () => {
    const state = createFigaFight(13, 1);
    const rng = figaMulberry32(13);
    const thinking = createFigaEnemyThinking();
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
    assert.equal(state.enemy.blockedStreak, 1);
    assert.equal(state.fx, "block");

    state.player.phase = {
      kind: "attack",
      remaining: FIGA_ATTACK_TICKS,
      resolved: false,
    };
    state.enemy.phase = { kind: "defend" };
    state.prevPlayerPress = true;
    stepFigaFight(state, idle(), rng, thinking);
    assert.equal(state.enemy.hp, state.enemy.maxHp - 1);
    assert.equal(state.enemy.blockedStreak, 0);
    assert.equal(state.fx, "hit");
  });

  it("attaccare azzera lo streak di parate", () => {
    const state = createFigaFight(3, 1);
    const rng = figaMulberry32(3);
    const thinking = createFigaEnemyThinking();
    skipCountdown(state, rng, thinking);
    state.player.blockedStreak = 1;
    stepFigaFight(state, press(), rng, thinking);
    assert.equal(state.player.phase.kind, "attack");
    assert.equal(state.player.blockedStreak, 0);
  });

  it("due colpi nella finestra da 0.2s vanno entrambi a vuoto", () => {
    const state = createFigaFight(5, 1);
    const rng = figaMulberry32(5);
    const thinking = createFigaEnemyThinking();
    skipCountdown(state, rng, thinking);
    const php = state.player.hp;
    const ehp = state.enemy.hp;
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
    const thinking = createFigaEnemyThinking();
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

  it("dopo l'attacco resti esposto 0.4s senza poter agire", () => {
    const state = createFigaFight(11, 1);
    const rng = figaMulberry32(11);
    const thinking = createFigaEnemyThinking();
    skipCountdown(state, rng, thinking);
    stepFigaFight(state, press(), rng, thinking);
    assert.equal(state.player.phase.kind, "attack");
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

  it("a abilità alta, spammare il tasto fa spesso perdere", () => {
    const seed = 0x51a55;
    const level = 40;
    const fightSeed = (seed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
    const rng = figaMulberry32(fightSeed);
    const state = createFigaFight(fightSeed, level);
    const thinking = createFigaEnemyThinking();
    while (!state.winner && state.tick < 60 * 40) {
      const input = {
        press: state.player.phase.kind === "defend" || state.tick % 2 === 0,
      };
      stepFigaFight(state, input, rng, thinking);
    }
    assert.equal(state.winner, "enemy", "spam should lose at high skill");
  });

  it("stesso seed e stessi input: stesso esito", () => {
    const seed = 0xc0ffee;
    const buildLog = (): FigaInputEvent[] => {
      const events: FigaInputEvent[] = [{ tick: 0, press: false }];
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
    assert.equal(bad.score, "0");
  });
});

describe("figa imperfect AI (log skill proposal)", () => {
  it("abilità 0 al livello 1; cresce in modo logaritmico senza tetto a 1", () => {
    assert.equal(figaAiSkill01(1), 0);
    assert.equal(FIGA_AI_LOG_TAU, 4);
    assert.equal(FIGA_AI_LOG_KAPPA, 1.2);
    const s5 = figaAiSkill01(5);
    const s10 = figaAiSkill01(10);
    const s20 = figaAiSkill01(20);
    const s50 = figaAiSkill01(50);
    const s100 = figaAiSkill01(100);
    assert.ok(s5 > 0 && s5 < s10);
    assert.ok(s10 < s20 && s20 < s50 && s50 < s100);
    assert.ok(s100 < 1);
    assert.ok(figaAiSkill01(500) < 1);
    assert.ok(Math.abs(s5 - 0.3661) < 0.001);
    assert.ok(Math.abs(s10 - 0.4955) < 0.001);
    assert.ok(Math.abs(s100 - 0.7302) < 0.001);
  });

  it("profilo facile: reazione lenta e molti errori; hard più stretto", () => {
    const easy = figaAiForLevel(1);
    const hard = figaAiForLevel(100);
    assert.equal(FIGA_AI_REACT_MIN_TICKS_EASY, 19);
    assert.equal(FIGA_AI_REACT_MAX_TICKS_EASY, 36);
    assert.equal(FIGA_AI_REACT_MIN_TICKS_HARD, 3);
    assert.equal(FIGA_AI_REACT_MAX_TICKS_HARD, 12);
    assert.equal(FIGA_AI_MISS_OPENING_CHANCE_EASY, 0.6);
    assert.equal(FIGA_AI_MISS_OPENING_CHANCE_HARD, 0.15);
    assert.equal(easy.reactMinTicks, FIGA_AI_REACT_MIN_TICKS_EASY);
    assert.equal(easy.reactMaxTicks, FIGA_AI_REACT_MAX_TICKS_EASY);
    assert.equal(easy.missOpeningChance, FIGA_AI_MISS_OPENING_CHANCE_EASY);
    assert.ok(easy.reactMinTicks > hard.reactMinTicks);
    assert.ok(easy.reactMaxTicks > hard.reactMaxTicks);
    assert.ok(easy.missOpeningChance > hard.missOpeningChance);
    assert.ok(hard.reactMinTicks >= FIGA_AI_REACT_MIN_TICKS_HARD);
    assert.ok(hard.reactMaxTicks <= FIGA_AI_REACT_MAX_TICKS_EASY);
    assert.ok(
      hard.missOpeningChance > FIGA_AI_MISS_OPENING_CHANCE_HARD,
      "log curve at L100 still above hard asymptote",
    );
    assert.ok(
      easy.reactMaxTicks > FIGA_EXPOSED_TICKS,
      "easy max reaction often misses the 0.4s expose window",
    );
    assert.ok(
      FIGA_AI_REACT_MAX_TICKS_HARD < FIGA_EXPOSED_TICKS,
      "hard max reaction still fits inside expose",
    );
  });

  it("reazione all'esposto: ritardo e possibile miss, deterministici col seed", () => {
    const seed = 0xace11;
    const run = (s: number) => {
      const rng = figaMulberry32(s);
      const state = createFigaFight(s, 1);
      const thinking = createFigaEnemyThinking();
      skipCountdown(state, rng, thinking);
      state.player.phase = {
        kind: "exposed",
        remaining: FIGA_EXPOSED_TICKS,
      };
      state.enemy.phase = { kind: "defend" };
      let pressedAt: number | null = null;
      for (let i = 0; i < FIGA_EXPOSED_TICKS + 4; i++) {
        const before = state.enemy.phase.kind;
        stepFigaFight(state, idle(), rng, thinking);
        if (before === "defend" && state.enemy.phase.kind === "attack") {
          pressedAt = i;
          break;
        }
        if (state.player.phase.kind !== "exposed") break;
      }
      return { pressedAt, willPunish: thinking.willPunish, reactAt: thinking.reactAt };
    };
    const a = run(seed);
    const b = run(seed);
    assert.deepEqual(a, b);
  });

  it("a livello 1 a volte non punisce l'apertura (errore occasionale)", () => {
    let misses = 0;
    let attempts = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const rng = figaMulberry32(seed);
      const state = createFigaFight(seed, 1);
      const thinking = createFigaEnemyThinking();
      skipCountdown(state, rng, thinking);
      state.player.phase = {
        kind: "exposed",
        remaining: FIGA_EXPOSED_TICKS,
      };
      state.enemy.phase = { kind: "defend" };
      stepFigaFight(state, idle(), rng, thinking);
      attempts += 1;
      if (thinking.plannedExposed && thinking.willPunish === false) {
        misses += 1;
      }
    }
    assert.ok(attempts === 80);
    assert.ok(
      misses >= 30,
      `expected many missed openings at level 1 (60%), got ${misses}`,
    );
  });
});

describe("figa anti-bot timing and replay budget", () => {
  it("verdetto tempo reale vs tick: ok / sospetto / impossibile", () => {
    assert.equal(FIGA_TICK_HZ, 60);
    assert.equal(FIGA_TIMING_MIN_RATIO, 0.85);
    assert.equal(FIGA_TIMING_REJECT_RATIO, 0.5);
    assert.equal(figaExpectedDurationMs(600), 10_000);
    assert.equal(figaTimingVerdict(10_000, 600), "ok");
    assert.equal(figaTimingVerdict(8_500, 600), "ok");
    assert.equal(figaTimingVerdict(6_000, 600), "suspect");
    assert.equal(figaTimingVerdict(4_999, 600), "impossible");
    assert.equal(figaTimingVerdict(0, 600), "impossible");
  });

  it("tetti di sicurezza non cambiano il punteggio", () => {
    assert.equal(FIGA_MAX_LEVEL, 500);
    assert.equal(FIGA_MAX_INPUT_EVENTS, 40_000);
    assert.equal(FIGA_SUBMIT_BODY_MAX_BYTES, 1_048_576);
    assert.equal(FIGA_REPLAY_MAX_MS, 1_200);
    assert.equal(FIGA_STARTS_PER_ACCOUNT_PER_HOUR, 180);
    assert.equal(figaLinearFullBonusRunScore(32), 79_200);
  });

  it("replay abortisce se il deadline scade", () => {
    let now = 0;
    const result = replayFigaRun({
      seed: 1,
      fightLogs: [[{ tick: 0, press: false }]],
      deadlineMs: 1,
      now: () => {
        now += 10;
        return now;
      },
    });
    assert.equal(result.timedOut, true);
    assert.equal(result.score, "0");
    assert.equal(result.levelsCleared, 0);
  });
});

