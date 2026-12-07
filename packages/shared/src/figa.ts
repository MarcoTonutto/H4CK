/**
 * F.I.G.A. (Fighters In Glorious Arenas) — one-button duel constants,
 * deterministic simulation, scoring, and API types.
 *
 * One input: press. Open → strike. Enemy wind-up → parry.
 * Client and server share the same sim so the server can re-run a command
 * log and reject forged scores.
 */

/** Store / OS id */
export const FIGA_APP_ID = "figa" as const;

/** First champion prize (money). Each later takeover multiplies by 10. */
export const FIGA_CHAMPION_PRIZE_START = 10;
/**
 * After this many takeovers the next prize stops growing (stays at the
 * 15th payout value). 10 × 10^14 is still a safe JS integer.
 */
export const FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS = 15;

/** Level 1 base points. Each next level is ×2.3 of the previous (integer). */
export const FIGA_LEVEL1_BASE_POINTS = 100;
/** Exact ×2.3 via integer math: floor(prev × 23 / 10). */
export const FIGA_LEVEL_POINT_NUM = 23;
export const FIGA_LEVEL_POINT_DEN = 10;
/** Max speed bonus as a fraction of that level's base points (+50%). */
export const FIGA_SPEED_BONUS_MAX_FRAC_NUM = 1;
export const FIGA_SPEED_BONUS_MAX_FRAC_DEN = 2;

/**
 * Fight ticks for a full (+50%) speed bonus (5 seconds at 60 Hz).
 * Tuned for multi-hit one-button duels.
 */
export const FIGA_SPEED_BONUS_FULL_TICKS = 300;
/**
 * Fight ticks at which the speed bonus hits 0 (20 seconds at 60 Hz).
 * Linear between full and zero.
 */
export const FIGA_SPEED_BONUS_ZERO_TICKS = 1200;

/**
 * Soft + technical cap on fights per run. Chosen so the worst-case
 * cumulative score (every level with full +50% speed bonus) stays inside
 * Number.MAX_SAFE_INTEGER. Level 39 would overflow; the run stops at 38.
 */
export const FIGA_MAX_LEVEL = 38;

/** Base points for fight level n (1-based), before speed bonus. */
export function figaPointsForLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1) return 0;
  const capped = Math.min(level, FIGA_MAX_LEVEL);
  let points = FIGA_LEVEL1_BASE_POINTS;
  for (let i = 2; i <= capped; i++) {
    points = Math.floor((points * FIGA_LEVEL_POINT_NUM) / FIGA_LEVEL_POINT_DEN);
  }
  return points;
}

/**
 * Speed bonus points for a clear in `ticks` (0 .. floor(base/2)).
 * Linear from full bonus at FIGA_SPEED_BONUS_FULL_TICKS down to 0 at
 * FIGA_SPEED_BONUS_ZERO_TICKS.
 */
export function figaSpeedBonusPoints(basePoints: number, ticks: number): number {
  if (!Number.isInteger(basePoints) || basePoints <= 0) return 0;
  if (!Number.isFinite(ticks) || ticks < 0) return 0;
  const maxBonus = Math.floor(
    (basePoints * FIGA_SPEED_BONUS_MAX_FRAC_NUM) /
      FIGA_SPEED_BONUS_MAX_FRAC_DEN,
  );
  if (maxBonus <= 0) return 0;
  if (ticks <= FIGA_SPEED_BONUS_FULL_TICKS) return maxBonus;
  if (ticks >= FIGA_SPEED_BONUS_ZERO_TICKS) return 0;
  const span = FIGA_SPEED_BONUS_ZERO_TICKS - FIGA_SPEED_BONUS_FULL_TICKS;
  const remain = FIGA_SPEED_BONUS_ZERO_TICKS - ticks;
  return Math.floor((maxBonus * remain) / span);
}

/** Total points for clearing one level in `ticks`. */
export function figaLevelScore(level: number, ticks: number): number {
  const base = figaPointsForLevel(level);
  return base + figaSpeedBonusPoints(base, ticks);
}

/** Sum of per-fight scores (each entry is ticks for that cleared level). */
export function figaScoreFromFightTicks(
  fightTicks: readonly number[],
): number {
  let total = 0;
  const n = Math.min(fightTicks.length, FIGA_MAX_LEVEL);
  for (let i = 0; i < n; i++) {
    total += figaLevelScore(i + 1, fightTicks[i]!);
  }
  return total;
}

/**
 * @deprecated Prefer figaScoreFromFightTicks (speed bonus needs per-fight time).
 * Sum of base points only for levels 1..cleared (no speed bonus).
 */
export function figaScoreForClearedLevels(cleared: number): number {
  if (!Number.isInteger(cleared) || cleared < 1) return 0;
  let total = 0;
  const n = Math.min(cleared, FIGA_MAX_LEVEL);
  for (let i = 1; i <= n; i++) total += figaPointsForLevel(i);
  return total;
}

/** Simulation tick rate (shared by client render and server replay). */
export const FIGA_TICK_HZ = 60;
/** Logical arena width for drawing (fighters stand at fixed X). */
export const FIGA_ARENA_WIDTH = 320;
export const FIGA_PLAYER_X = 96;
export const FIGA_ENEMY_X = 224;

export const FIGA_PLAYER_MAX_HP = 3;
export const FIGA_ENEMY_BASE_HP = 2;
export const FIGA_ENEMY_HP_CAP = 8;
export const FIGA_DAMAGE = 1;

export const FIGA_ATTACK_STARTUP = 12;
export const FIGA_ATTACK_ACTIVE = 5;
export const FIGA_ATTACK_RECOVERY = 16;
export const FIGA_HIT_STUN = 20;
/** Extra stun when a strike is parried during wind-up. */
export const FIGA_PARRY_STUN = 30;

/** Soft cap on ticks per fight (about 90 seconds). */
export const FIGA_MAX_FIGHT_TICKS = FIGA_TICK_HZ * 90;
/** Soft cap on total input events in one submit. */
export const FIGA_MAX_INPUT_EVENTS = 12_000;
/**
 * Minimum gap between score submits for one account (abuse guard).
 * Not shown to the player as a balance number.
 */
export const FIGA_SUBMIT_MIN_INTERVAL_MS = 2_500;
/** How long a server-issued run seed stays valid. */
export const FIGA_RUN_TTL_MS = 30 * 60 * 1000;

/** Enemy portrait tier for sprites (1 easy, 2 mid, 3 boss). */
export function figaEnemyTier(level: number): 1 | 2 | 3 {
  if (level >= 10) return 3;
  if (level >= 5) return 2;
  return 1;
}

/** Hit points for the foe at fight level n. */
export function figaEnemyMaxHp(level: number): number {
  const lv = Math.max(1, Math.min(FIGA_MAX_LEVEL, level));
  return Math.min(
    FIGA_ENEMY_HP_CAP,
    FIGA_ENEMY_BASE_HP + Math.floor((lv - 1) / 3),
  );
}

export type FigaActionPhase =
  | { kind: "idle" }
  | { kind: "startup"; remaining: number }
  | { kind: "active"; remaining: number; hitDone: boolean }
  | { kind: "recovery"; remaining: number }
  | { kind: "stun"; remaining: number };

export interface FigaFighterState {
  x: number;
  hp: number;
  maxHp: number;
  phase: FigaActionPhase;
}

export type FigaFxKind = "none" | "hit" | "parry";

export interface FigaFightState {
  tick: number;
  level: number;
  player: FigaFighterState;
  enemy: FigaFighterState;
  /** null while fighting; set when someone is KO */
  winner: "player" | "enemy" | null;
  seed: number;
  /** Previous tick press, for rising-edge detection. */
  prevPlayerPress: boolean;
  /** Brief FX hint for the client (not scored). */
  fx: FigaFxKind;
  fxTicks: number;
}

/** Held state of the single fight button for one tick. */
export interface FigaTickInput {
  press: boolean;
}

/**
 * Sparse command log entry: apply this held input starting at `tick`
 * (inclusive) until the next entry.
 */
export interface FigaInputEvent {
  tick: number;
  press: boolean;
}

export type FigaAiProfile = {
  /** Minimum idle ticks before the foe considers striking. */
  minGap: number;
  /** Chance (0..1) to press when the gap has elapsed. */
  attackChance: number;
  /** Chance (0..1) to punish during player recovery. */
  punishChance: number;
};

export function figaAiForLevel(level: number): FigaAiProfile {
  const lv = Math.max(1, Math.min(FIGA_MAX_LEVEL, level));
  return {
    minGap: Math.max(18, 64 - lv * 2),
    attackChance: Math.min(0.72, 0.22 + lv * 0.02),
    punishChance: Math.min(0.95, 0.4 + lv * 0.035),
  };
}

/** Mulberry32 — small deterministic PRNG from a 32-bit seed. */
export function figaMulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function canAct(f: FigaFighterState): boolean {
  return f.phase.kind === "idle";
}

function startAttack(f: FigaFighterState): void {
  f.phase = { kind: "startup", remaining: FIGA_ATTACK_STARTUP };
}

function advancePhase(f: FigaFighterState): void {
  const p = f.phase;
  if (p.kind === "idle") return;
  if (p.remaining > 1) {
    p.remaining -= 1;
    return;
  }
  if (p.kind === "startup") {
    f.phase = {
      kind: "active",
      remaining: FIGA_ATTACK_ACTIVE,
      hitDone: false,
    };
    return;
  }
  if (p.kind === "active") {
    f.phase = { kind: "recovery", remaining: FIGA_ATTACK_RECOVERY };
    return;
  }
  f.phase = { kind: "idle" };
}

function applyHit(defender: FigaFighterState): void {
  defender.hp = Math.max(0, defender.hp - FIGA_DAMAGE);
  defender.phase = { kind: "stun", remaining: FIGA_HIT_STUN };
}

function tryResolveActiveHit(
  attacker: FigaFighterState,
  defender: FigaFighterState,
): boolean {
  if (attacker.phase.kind !== "active") return false;
  if (attacker.phase.hitDone) return false;
  if (defender.hp <= 0) return false;
  // Strikes connect unless the defender is also mid-active (clash handled below).
  if (defender.phase.kind === "active") return false;
  attacker.phase.hitDone = true;
  applyHit(defender);
  return true;
}

function enemyBrain(
  state: FigaFightState,
  rng: () => number,
  ai: FigaAiProfile,
  thinkingSince: { tick: number },
): FigaTickInput {
  const enemy = state.enemy;
  const player = state.player;
  if (!canAct(enemy)) return { press: false };

  const waited = state.tick - thinkingSince.tick;

  if (player.phase.kind === "recovery" && waited >= Math.min(8, ai.minGap)) {
    if (rng() < ai.punishChance) {
      thinkingSince.tick = state.tick;
      return { press: true };
    }
  }

  if (waited >= ai.minGap && rng() < ai.attackChance) {
    thinkingSince.tick = state.tick;
    return { press: true };
  }

  return { press: false };
}

export function createFigaFight(seed: number, level: number): FigaFightState {
  const lv = Math.max(1, Math.min(FIGA_MAX_LEVEL, level));
  const enemyHp = figaEnemyMaxHp(lv);
  return {
    tick: 0,
    level: lv,
    player: {
      x: FIGA_PLAYER_X,
      hp: FIGA_PLAYER_MAX_HP,
      maxHp: FIGA_PLAYER_MAX_HP,
      phase: { kind: "idle" },
    },
    enemy: {
      x: FIGA_ENEMY_X,
      hp: enemyHp,
      maxHp: enemyHp,
      phase: { kind: "idle" },
    },
    winner: null,
    seed: seed >>> 0,
    prevPlayerPress: false,
    fx: "none",
    fxTicks: 0,
  };
}

/**
 * Advance one fight tick. Mutates `state`.
 * `enemyThinking` is mutable bookkeeping for AI attack gaps.
 */
export function stepFigaFight(
  state: FigaFightState,
  playerInput: FigaTickInput,
  rng: () => number,
  enemyThinking: { tick: number },
): void {
  if (state.winner) return;
  if (state.tick >= FIGA_MAX_FIGHT_TICKS) {
    state.winner = "enemy";
    return;
  }

  if (state.fxTicks > 0) {
    state.fxTicks -= 1;
    if (state.fxTicks <= 0) state.fx = "none";
  }

  const ai = figaAiForLevel(state.level);
  const enemyInput = enemyBrain(state, rng, ai, enemyThinking);

  const playerEdge = playerInput.press && !state.prevPlayerPress;
  const enemyEdge = enemyInput.press;

  // Rising edge: parry during foe wind-up, otherwise strike.
  if (playerEdge && canAct(state.player)) {
    if (state.enemy.phase.kind === "startup") {
      state.enemy.phase = { kind: "stun", remaining: FIGA_PARRY_STUN };
      state.fx = "parry";
      state.fxTicks = 12;
    } else {
      startAttack(state.player);
    }
  }

  if (enemyEdge && canAct(state.enemy)) {
    startAttack(state.enemy);
  }

  // Resolve first active frames (and clashes) before advancing phases.
  const playerActive =
    state.player.phase.kind === "active" && !state.player.phase.hitDone;
  const enemyActive =
    state.enemy.phase.kind === "active" && !state.enemy.phase.hitDone;

  let playerLanded = false;
  let enemyLanded = false;

  if (playerActive && enemyActive) {
    // Clash: both take a hit, both attacks spend their hit.
    if (state.player.phase.kind === "active") state.player.phase.hitDone = true;
    if (state.enemy.phase.kind === "active") state.enemy.phase.hitDone = true;
    applyHit(state.player);
    applyHit(state.enemy);
    playerLanded = true;
    enemyLanded = true;
    state.fx = "hit";
    state.fxTicks = 10;
  } else {
    if (tryResolveActiveHit(state.player, state.enemy)) {
      playerLanded = true;
      state.fx = "hit";
      state.fxTicks = 10;
    }
    if (tryResolveActiveHit(state.enemy, state.player)) {
      enemyLanded = true;
      state.fx = "hit";
      state.fxTicks = 10;
    }
  }

  advancePhase(state.player);
  advancePhase(state.enemy);

  if (state.enemy.hp <= 0 && state.player.hp <= 0) {
    // Simultaneous KO: player wins the round.
    state.winner = "player";
  } else if (state.enemy.hp <= 0) {
    state.winner = "player";
  } else if (state.player.hp <= 0) {
    state.winner = "enemy";
  }

  // Silence unused in scoring; kept for clarity when reading traces.
  void playerLanded;
  void enemyLanded;

  state.prevPlayerPress = playerInput.press;
  state.tick += 1;
}

/** Expand sparse events into a held input for a given tick. */
export function figaInputAtTick(
  events: readonly FigaInputEvent[],
  tick: number,
): FigaTickInput {
  let current: FigaTickInput = { press: false };
  for (const ev of events) {
    if (ev.tick > tick) break;
    current = { press: ev.press };
  }
  return current;
}

export function validateFigaInputEvents(
  events: readonly FigaInputEvent[],
): string | null {
  if (!Array.isArray(events)) return "Invalid input log";
  if (events.length > FIGA_MAX_INPUT_EVENTS) return "Input log too long";
  let prev = -1;
  for (const ev of events) {
    if (
      !ev ||
      typeof ev.tick !== "number" ||
      !Number.isInteger(ev.tick) ||
      ev.tick < 0 ||
      typeof ev.press !== "boolean"
    ) {
      return "Malformed input event";
    }
    if (ev.tick <= prev) return "Input ticks must increase";
    prev = ev.tick;
  }
  return null;
}

export interface FigaFightScoreBreakdown {
  level: number;
  ticks: number;
  basePoints: number;
  speedBonusPoints: number;
  totalPoints: number;
}

export interface FigaReplayResult {
  levelsCleared: number;
  score: number;
  diedOnLevel: number | null;
  ticksSimulated: number;
  /** One entry per cleared fight (player win), in order. */
  fights: FigaFightScoreBreakdown[];
}

/**
 * Replay a full run: fight level 1, then 2, … until loss or max level.
 * Tick counters reset per fight. Score includes speed bonuses from clear time.
 */
export function replayFigaRun(opts: {
  seed: number;
  /** One sparse log per fight, in order starting at level 1. */
  fightLogs: readonly (readonly FigaInputEvent[])[];
}): FigaReplayResult {
  let levelsCleared = 0;
  let ticksSimulated = 0;
  let diedOnLevel: number | null = null;
  const fights: FigaFightScoreBreakdown[] = [];
  const baseSeed = opts.seed >>> 0;

  const fightCount = Math.min(opts.fightLogs.length, FIGA_MAX_LEVEL);
  for (let i = 0; i < fightCount; i++) {
    const level = i + 1;
    const log = opts.fightLogs[i] ?? [];
    const err = validateFigaInputEvents(log);
    if (err) {
      return {
        levelsCleared,
        score: fights.reduce((s, f) => s + f.totalPoints, 0),
        diedOnLevel: level,
        ticksSimulated,
        fights,
      };
    }

    const fightSeed = (baseSeed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
    const rng = figaMulberry32(fightSeed);
    const state = createFigaFight(fightSeed, level);
    const thinking = { tick: 0 };

    while (!state.winner && state.tick < FIGA_MAX_FIGHT_TICKS) {
      const input = figaInputAtTick(log, state.tick);
      stepFigaFight(state, input, rng, thinking);
      ticksSimulated += 1;
    }

    if (state.winner !== "player") {
      diedOnLevel = level;
      break;
    }

    const ticks = state.tick;
    const basePoints = figaPointsForLevel(level);
    const speedBonusPoints = figaSpeedBonusPoints(basePoints, ticks);
    fights.push({
      level,
      ticks,
      basePoints,
      speedBonusPoints,
      totalPoints: basePoints + speedBonusPoints,
    });
    levelsCleared = level;
  }

  return {
    levelsCleared,
    score: fights.reduce((s, f) => s + f.totalPoints, 0),
    diedOnLevel,
    ticksSimulated,
    fights,
  };
}

/**
 * Next champion prize after `takeovers` successful first-place changes.
 * Grows ×10 each takeover through the 15th payout, then stays fixed
 * (never overflows past a safe integer payment).
 */
export function figaChampionPrizeAfterTakeovers(takeovers: number): string {
  const n = Math.max(0, Math.floor(takeovers));
  // Exponent for 10 × 10^exp: after 0 → 10; after 14 → 15th prize; after 15+ → same.
  const exponent = Math.min(n, FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS - 1);
  if (exponent === 0) return String(FIGA_CHAMPION_PRIZE_START);
  return `${FIGA_CHAMPION_PRIZE_START}${"0".repeat(exponent)}`;
}

/** Fixed prize paid from the 15th takeover onward. */
export function figaChampionPrizeCap(): string {
  return figaChampionPrizeAfterTakeovers(FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS);
}

export interface FigaLeaderboardEntry {
  rank: number;
  nick: string;
  score: number;
  isSelf: boolean;
  /** True when this row holds the live #1 badge. */
  champion: boolean;
}

export interface FigaStatusResponse {
  installed: boolean;
  bestScore: number;
  /** Visible badge for current or past first-place holders (min recognition). */
  hasChampionBadge: boolean;
  /** True when this account currently holds #1. */
  isCurrentChampion: boolean;
  nextChampionPrize: string;
  championPrizeTakeovers: number;
  seenTutorial: boolean;
  leaderboard: FigaLeaderboardEntry[];
  /** Rank among scores; null if no score yet. */
  selfRank: number | null;
}

export interface FigaStartRunResponse {
  runId: string;
  seed: number;
  expiresAt: string;
}

export interface FigaSubmitRunRequest {
  runId: string;
  /** Per-fight sparse input logs, starting at level 1. */
  fightLogs: FigaInputEvent[][];
}

export interface FigaSubmitRunResponse {
  ok: boolean;
  levelsCleared: number;
  score: number;
  bestScore: number;
  personalBest: boolean;
  /** Authoritative per-fight breakdown (includes speed bonus). */
  fights: FigaFightScoreBreakdown[];
  becameChampion: boolean;
  prizePaid: string | null;
  hasChampionBadge: boolean;
  nextChampionPrize: string;
  selfRank: number | null;
}
