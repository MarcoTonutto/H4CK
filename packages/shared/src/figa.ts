/**
 * F.I.G.A. (Fighters In Glorious Arenas) — one-button duel constants,
 * deterministic simulation, scoring, and API types.
 *
 * Idle = defense (auto-block). Press = strike (0.3s), then 0.7s exposed.
 * Both striking in the 0.3s window → both miss. Fourth blocked strike in a
 * row without attacking breaks the guard. Client and server share this sim.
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
 * Combat ticks for a full (+50%) speed bonus (8 seconds at 60 Hz).
 * Counts only after the round countdown; tuned for defend / punish play.
 */
export const FIGA_SPEED_BONUS_FULL_TICKS = 480;
/**
 * Combat ticks at which the speed bonus hits 0 (30 seconds at 60 Hz).
 * Linear between full and zero.
 */
export const FIGA_SPEED_BONUS_ZERO_TICKS = 1800;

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
 * FIGA_SPEED_BONUS_ZERO_TICKS. Pass combat ticks only (after countdown).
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

/** Strike window: 0.3 seconds at 60 Hz (Marco). */
export const FIGA_ATTACK_TICKS = 18;
/** After a strike: 0.7 seconds exposed, cannot defend or attack (Marco). */
export const FIGA_EXPOSED_TICKS = 42;
/**
 * While defending, the Nth consecutive blocked foe strike breaks the guard
 * and deals damage. Count starts at 1 on the first block; the 4th lands.
 * Resets when you attack, or when a strike deals damage to you.
 */
export const FIGA_GUARD_BREAK_HITS = 4;

/**
 * Round-start countdown: "3", "2", "1", "GO".
 * Each step lasts 1 second (60 ticks). No fighting during the countdown.
 */
export const FIGA_COUNTDOWN_LABELS = ["3", "2", "1", "GO"] as const;
export type FigaCountdownLabel = (typeof FIGA_COUNTDOWN_LABELS)[number];
export const FIGA_COUNTDOWN_STEP_TICKS = FIGA_TICK_HZ;
export const FIGA_COUNTDOWN_TOTAL_TICKS =
  FIGA_COUNTDOWN_LABELS.length * FIGA_COUNTDOWN_STEP_TICKS;

/** Soft cap on ticks per fight including countdown (about 90 seconds). */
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
  | { kind: "defend" }
  | { kind: "attack"; remaining: number; resolved: boolean }
  | { kind: "exposed"; remaining: number };

export interface FigaFighterState {
  x: number;
  hp: number;
  maxHp: number;
  phase: FigaActionPhase;
  /**
   * How many foe strikes you have blocked in a row while staying in defense.
   * Resets when you attack, or when a strike deals damage to you.
   */
  blockedStreak: number;
}

export type FigaFxKind = "none" | "hit" | "block" | "whiff";

export interface FigaFightState {
  /** Wall-clock sim tick from round start (includes countdown). */
  tick: number;
  /** Combat-only ticks after countdown (used for speed bonus). */
  combatTicks: number;
  level: number;
  player: FigaFighterState;
  enemy: FigaFighterState;
  /** null while fighting; set when someone is KO */
  winner: "player" | "enemy" | null;
  seed: number;
  /** Previous tick press, for rising-edge detection. */
  prevPlayerPress: boolean;
  prevEnemyPress: boolean;
  /** Countdown label, or null once fighting. */
  countdown: FigaCountdownLabel | null;
  /** Ticks left on the current countdown step. */
  countdownTicksLeft: number;
  /** Index into FIGA_COUNTDOWN_LABELS; length means fighting. */
  countdownIndex: number;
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
  /** Minimum defend ticks before considering a strike. */
  minGap: number;
  /** Chance (0..1) to strike when the gap has elapsed and foe is open. */
  attackChance: number;
  /** Chance (0..1) to punish while the player is exposed. */
  punishChance: number;
};

export function figaAiForLevel(level: number): FigaAiProfile {
  const lv = Math.max(1, Math.min(FIGA_MAX_LEVEL, level));
  return {
    // Stay patient: spam loses; punish exposed windows.
    minGap: Math.max(36, 90 - lv * 2),
    attackChance: Math.min(0.55, 0.18 + lv * 0.015),
    punishChance: Math.min(0.92, 0.55 + lv * 0.025),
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
  return f.phase.kind === "defend";
}

function startAttack(f: FigaFighterState): void {
  f.blockedStreak = 0;
  f.phase = {
    kind: "attack",
    remaining: FIGA_ATTACK_TICKS,
    resolved: false,
  };
}

function applyHit(defender: FigaFighterState): void {
  defender.hp = Math.max(0, defender.hp - FIGA_DAMAGE);
  defender.blockedStreak = 0;
}

function advancePhase(f: FigaFighterState): void {
  const p = f.phase;
  if (p.kind === "defend") return;
  if (p.remaining > 1) {
    p.remaining -= 1;
    return;
  }
  if (p.kind === "attack") {
    f.phase = { kind: "exposed", remaining: FIGA_EXPOSED_TICKS };
    return;
  }
  f.phase = { kind: "defend" };
}

function resolveStrike(
  attacker: FigaFighterState,
  defender: FigaFighterState,
): FigaFxKind {
  if (attacker.phase.kind !== "attack" || attacker.phase.resolved) {
    return "none";
  }
  attacker.phase.resolved = true;

  if (defender.phase.kind === "attack") {
    // Dual strike in the 0.3s window: both miss (caller marks both).
    return "whiff";
  }

  if (defender.phase.kind === "defend") {
    defender.blockedStreak += 1;
    if (defender.blockedStreak >= FIGA_GUARD_BREAK_HITS) {
      applyHit(defender);
      return "hit";
    }
    return "block";
  }

  // Exposed: cannot defend.
  applyHit(defender);
  return "hit";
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

  const waited = state.combatTicks - thinkingSince.tick;

  // Stay in guard while they swing (blocks; spam still takes the exposed punish).
  if (player.phase.kind === "attack") {
    return { press: false };
  }

  // Punish late in their exposed window so a mash into our strike whiffs,
  // then we can hit again before they recover. Spamming loses to this.
  if (player.phase.kind === "exposed") {
    if (player.phase.remaining <= FIGA_ATTACK_TICKS + 1) {
      thinkingSince.tick = state.combatTicks;
      return { press: true };
    }
    return { press: false };
  }

  // Occasional pressure when they stay on guard (can break after 4 blocks).
  if (waited >= ai.minGap && rng() < ai.attackChance) {
    thinkingSince.tick = state.combatTicks;
    return { press: true };
  }

  return { press: false };
}

export function createFigaFight(seed: number, level: number): FigaFightState {
  const lv = Math.max(1, Math.min(FIGA_MAX_LEVEL, level));
  const enemyHp = figaEnemyMaxHp(lv);
  return {
    tick: 0,
    combatTicks: 0,
    level: lv,
    player: {
      x: FIGA_PLAYER_X,
      hp: FIGA_PLAYER_MAX_HP,
      maxHp: FIGA_PLAYER_MAX_HP,
      phase: { kind: "defend" },
      blockedStreak: 0,
    },
    enemy: {
      x: FIGA_ENEMY_X,
      hp: enemyHp,
      maxHp: enemyHp,
      phase: { kind: "defend" },
      blockedStreak: 0,
    },
    winner: null,
    seed: seed >>> 0,
    prevPlayerPress: false,
    prevEnemyPress: false,
    countdown: FIGA_COUNTDOWN_LABELS[0]!,
    countdownTicksLeft: FIGA_COUNTDOWN_STEP_TICKS,
    countdownIndex: 0,
    fx: "none",
    fxTicks: 0,
  };
}

function advanceCountdown(state: FigaFightState): boolean {
  if (state.countdown == null) return false;
  if (state.countdownTicksLeft > 1) {
    state.countdownTicksLeft -= 1;
    return true;
  }
  const next = state.countdownIndex + 1;
  if (next >= FIGA_COUNTDOWN_LABELS.length) {
    state.countdown = null;
    state.countdownTicksLeft = 0;
    state.countdownIndex = next;
    return false;
  }
  state.countdownIndex = next;
  state.countdown = FIGA_COUNTDOWN_LABELS[next]!;
  state.countdownTicksLeft = FIGA_COUNTDOWN_STEP_TICKS;
  return true;
}

/**
 * Advance one fight tick. Mutates `state`.
 * `enemyThinking` is mutable bookkeeping for AI attack gaps (combat ticks).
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

  // Countdown: no fighting, inputs ignored for combat.
  if (state.countdown != null) {
    advanceCountdown(state);
    state.prevPlayerPress = playerInput.press;
    state.tick += 1;
    return;
  }

  const ai = figaAiForLevel(state.level);
  const enemyInput = enemyBrain(state, rng, ai, enemyThinking);

  const playerEdge = playerInput.press && !state.prevPlayerPress;
  const enemyEdge = enemyInput.press && !state.prevEnemyPress;

  if (playerEdge && canAct(state.player)) {
    startAttack(state.player);
  }
  if (enemyEdge && canAct(state.enemy)) {
    startAttack(state.enemy);
  }

  const playerSwinging =
    state.player.phase.kind === "attack" && !state.player.phase.resolved;
  const enemySwinging =
    state.enemy.phase.kind === "attack" && !state.enemy.phase.resolved;

  if (playerSwinging && enemySwinging) {
    if (state.player.phase.kind === "attack") state.player.phase.resolved = true;
    if (state.enemy.phase.kind === "attack") state.enemy.phase.resolved = true;
    state.fx = "whiff";
    state.fxTicks = 10;
  } else if (playerSwinging) {
    const fx = resolveStrike(state.player, state.enemy);
    if (fx !== "none") {
      state.fx = fx;
      state.fxTicks = 10;
    }
  } else if (enemySwinging) {
    const fx = resolveStrike(state.enemy, state.player);
    if (fx !== "none") {
      state.fx = fx;
      state.fxTicks = 10;
    }
  }

  advancePhase(state.player);
  advancePhase(state.enemy);

  if (state.enemy.hp <= 0 && state.player.hp <= 0) {
    state.winner = "player";
  } else if (state.enemy.hp <= 0) {
    state.winner = "player";
  } else if (state.player.hp <= 0) {
    state.winner = "enemy";
  }

  state.prevPlayerPress = playerInput.press;
  state.prevEnemyPress = enemyInput.press;
  state.combatTicks += 1;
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
  /** Combat ticks after countdown (speed bonus input). */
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
 * Tick counters reset per fight. Score includes speed bonuses from clear time
 * (combat ticks only).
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

    const ticks = state.combatTicks;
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
