/**
 * F.I.G.A. (Fighters In Glorious Arenas) — footsies mini-game constants,
 * deterministic simulation, scoring, and API types.
 *
 * Client and server share the same sim so the server can re-run a command
 * log and reject forged scores.
 */

/** Store / OS id */
export const FIGA_APP_ID = "figa" as const;

/** First champion prize (money). Each later takeover multiplies by 10. */
export const FIGA_CHAMPION_PRIZE_START = 10;

/** Points awarded when the player clears fight level n (1-based). */
export function figaPointsForLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1) return 0;
  return level * 100;
}

/** Cumulative score for clearing levels 1..cleared. */
export function figaScoreForClearedLevels(cleared: number): number {
  if (!Number.isInteger(cleared) || cleared < 1) return 0;
  // sum i*100 for i=1..n = 100 * n*(n+1)/2
  return (100 * cleared * (cleared + 1)) / 2;
}

/** Simulation tick rate (shared by client render and server replay). */
export const FIGA_TICK_HZ = 60;
export const FIGA_ARENA_WIDTH = 320;
export const FIGA_FIGHTER_HALF = 14;
export const FIGA_MOVE_SPEED = 2.4;
export const FIGA_ATTACK_RANGE = 36;
export const FIGA_ATTACK_STARTUP = 8;
export const FIGA_ATTACK_ACTIVE = 4;
export const FIGA_ATTACK_RECOVERY = 16;
export const FIGA_HIT_STUN = 18;
/** Soft cap on how many fights one run may clear (bounds server CPU). */
export const FIGA_MAX_LEVEL = 40;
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

export type FigaFacing = "right" | "left";

export type FigaActionPhase =
  | { kind: "idle" }
  | { kind: "startup"; remaining: number }
  | { kind: "active"; remaining: number }
  | { kind: "recovery"; remaining: number }
  | { kind: "stun"; remaining: number };

export interface FigaFighterState {
  x: number;
  facing: FigaFacing;
  hp: number;
  phase: FigaActionPhase;
}

export interface FigaFightState {
  tick: number;
  level: number;
  player: FigaFighterState;
  enemy: FigaFighterState;
  /** null while fighting; set when someone is KO */
  winner: "player" | "enemy" | null;
  seed: number;
}

/** Discrete input sample held for one tick (buttons, not edges). */
export interface FigaTickInput {
  left: boolean;
  right: boolean;
  attack: boolean;
}

/**
 * Sparse command log entry: apply this held input starting at `tick`
 * (inclusive) until the next entry.
 */
export interface FigaInputEvent {
  tick: number;
  left: boolean;
  right: boolean;
  attack: boolean;
}

export type FigaAiProfile = {
  /** Ticks to wait before reacting to player attack / gap. */
  reactionDelay: number;
  /** Prefer closing when gap is above this. */
  approachGap: number;
  /** Prefer backing when gap is below this. */
  retreatGap: number;
  /** Chance (0..1) to press attack when in range and idle. */
  attackChance: number;
  /** Chance (0..1) to punish during player recovery when in range. */
  punishChance: number;
};

export function figaAiForLevel(level: number): FigaAiProfile {
  const lv = Math.max(1, Math.min(FIGA_MAX_LEVEL, level));
  return {
    reactionDelay: Math.max(2, 14 - Math.floor(lv * 0.35)),
    approachGap: 44 - Math.min(18, lv),
    retreatGap: 22 + Math.min(10, Math.floor(lv / 3)),
    attackChance: Math.min(0.55, 0.12 + lv * 0.018),
    punishChance: Math.min(0.95, 0.35 + lv * 0.03),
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

function clampX(x: number): number {
  return Math.max(
    FIGA_FIGHTER_HALF,
    Math.min(FIGA_ARENA_WIDTH - FIGA_FIGHTER_HALF, x),
  );
}

function gapBetween(a: FigaFighterState, b: FigaFighterState): number {
  return Math.abs(a.x - b.x) - FIGA_FIGHTER_HALF * 2;
}

function faceToward(self: FigaFighterState, other: FigaFighterState): void {
  self.facing = other.x >= self.x ? "right" : "left";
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
    f.phase = { kind: "active", remaining: FIGA_ATTACK_ACTIVE };
    return;
  }
  if (p.kind === "active") {
    f.phase = { kind: "recovery", remaining: FIGA_ATTACK_RECOVERY };
    return;
  }
  f.phase = { kind: "idle" };
}

function tryHit(
  attacker: FigaFighterState,
  defender: FigaFighterState,
): boolean {
  if (attacker.phase.kind !== "active") return false;
  if (defender.hp <= 0) return false;
  const gap = gapBetween(attacker, defender);
  if (gap > FIGA_ATTACK_RANGE) return false;
  const facingOk =
    (attacker.facing === "right" && defender.x >= attacker.x) ||
    (attacker.facing === "left" && defender.x <= attacker.x);
  if (!facingOk) return false;
  defender.hp = 0;
  defender.phase = { kind: "stun", remaining: FIGA_HIT_STUN };
  return true;
}

function applyMovement(
  f: FigaFighterState,
  input: FigaTickInput,
  other: FigaFighterState,
): void {
  if (!canAct(f)) return;
  let dx = 0;
  if (input.left) dx -= FIGA_MOVE_SPEED;
  if (input.right) dx += FIGA_MOVE_SPEED;
  if (dx === 0) {
    faceToward(f, other);
    return;
  }
  f.x = clampX(f.x + dx);
  // Keep fighters from overlapping
  const minSep = FIGA_FIGHTER_HALF * 2;
  if (Math.abs(f.x - other.x) < minSep) {
    if (f.x < other.x) f.x = other.x - minSep;
    else f.x = other.x + minSep;
    f.x = clampX(f.x);
  }
  faceToward(f, other);
}

function enemyBrain(
  state: FigaFightState,
  rng: () => number,
  ai: FigaAiProfile,
  thinkingSince: { tick: number },
): FigaTickInput {
  const enemy = state.enemy;
  const player = state.player;
  const out: FigaTickInput = { left: false, right: false, attack: false };
  if (!canAct(enemy)) return out;

  const gap = gapBetween(enemy, player);
  const playerRecovering = player.phase.kind === "recovery";
  const playerStartup = player.phase.kind === "startup";
  const waited = state.tick - thinkingSince.tick;

  if (playerRecovering && gap <= FIGA_ATTACK_RANGE && waited >= ai.reactionDelay) {
    if (rng() < ai.punishChance) {
      out.attack = true;
      return out;
    }
  }

  if (playerStartup && gap < ai.retreatGap) {
    // Back away from an incoming attack
    if (enemy.x < player.x) out.left = true;
    else out.right = true;
    return out;
  }

  if (gap > ai.approachGap) {
    if (enemy.x < player.x) out.right = true;
    else out.left = true;
    return out;
  }

  if (gap < ai.retreatGap) {
    if (enemy.x < player.x) out.left = true;
    else out.right = true;
    return out;
  }

  if (gap <= FIGA_ATTACK_RANGE && waited >= ai.reactionDelay) {
    if (rng() < ai.attackChance) {
      out.attack = true;
      thinkingSince.tick = state.tick;
      return out;
    }
  }

  // Idle shuffle
  if (rng() < 0.35) {
    if (rng() < 0.5) out.left = true;
    else out.right = true;
  }
  return out;
}

export function createFigaFight(seed: number, level: number): FigaFightState {
  const lv = Math.max(1, Math.min(FIGA_MAX_LEVEL, level));
  return {
    tick: 0,
    level: lv,
    player: {
      x: 80,
      facing: "right",
      hp: 1,
      phase: { kind: "idle" },
    },
    enemy: {
      x: FIGA_ARENA_WIDTH - 80,
      facing: "left",
      hp: 1,
      phase: { kind: "idle" },
    },
    winner: null,
    seed: seed >>> 0,
  };
}

/**
 * Advance one fight tick. Mutates `state`.
 * `enemyThinking` is mutable bookkeeping for AI reaction delay.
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

  const ai = figaAiForLevel(state.level);
  const enemyInput = enemyBrain(state, rng, ai, enemyThinking);

  // Attacks (edge: press while idle)
  if (playerInput.attack && canAct(state.player)) {
    startAttack(state.player);
  }
  if (enemyInput.attack && canAct(state.enemy)) {
    startAttack(state.enemy);
  }

  applyMovement(state.player, playerInput, state.enemy);
  applyMovement(state.enemy, enemyInput, state.player);

  // Active frames deal damage (simultaneous possible → both can die; player win on double)
  const playerHit = tryHit(state.player, state.enemy);
  const enemyHit = tryHit(state.enemy, state.player);

  advancePhase(state.player);
  advancePhase(state.enemy);

  if (playerHit && !enemyHit) state.winner = "player";
  else if (enemyHit && !playerHit) state.winner = "enemy";
  else if (playerHit && enemyHit) state.winner = "player";

  state.tick += 1;
}

/** Expand sparse events into a held input for a given tick. */
export function figaInputAtTick(
  events: readonly FigaInputEvent[],
  tick: number,
): FigaTickInput {
  let current: FigaTickInput = { left: false, right: false, attack: false };
  for (const ev of events) {
    if (ev.tick > tick) break;
    current = { left: ev.left, right: ev.right, attack: ev.attack };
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
      typeof ev.left !== "boolean" ||
      typeof ev.right !== "boolean" ||
      typeof ev.attack !== "boolean"
    ) {
      return "Malformed input event";
    }
    if (ev.tick <= prev) return "Input ticks must increase";
    prev = ev.tick;
  }
  return null;
}

export interface FigaReplayResult {
  levelsCleared: number;
  score: number;
  diedOnLevel: number | null;
  ticksSimulated: number;
}

/**
 * Replay a full run: fight level 1, then 2, … until loss or max level.
 * `events` is a single continuous log across the whole run (tick counter
 * resets per fight; pass per-fight logs via `fightLogs` instead).
 */
export function replayFigaRun(opts: {
  seed: number;
  /** One sparse log per fight, in order starting at level 1. */
  fightLogs: readonly (readonly FigaInputEvent[])[];
}): FigaReplayResult {
  let levelsCleared = 0;
  let ticksSimulated = 0;
  let diedOnLevel: number | null = null;
  const baseSeed = opts.seed >>> 0;

  const fightCount = Math.min(opts.fightLogs.length, FIGA_MAX_LEVEL);
  for (let i = 0; i < fightCount; i++) {
    const level = i + 1;
    const log = opts.fightLogs[i] ?? [];
    const err = validateFigaInputEvents(log);
    if (err) {
      return {
        levelsCleared,
        score: figaScoreForClearedLevels(levelsCleared),
        diedOnLevel: level,
        ticksSimulated,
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
    levelsCleared = level;
  }

  return {
    levelsCleared,
    score: figaScoreForClearedLevels(levelsCleared),
    diedOnLevel,
    ticksSimulated,
  };
}

/** Next champion prize after `takeovers` successful first-place changes (0 → start). */
export function figaChampionPrizeAfterTakeovers(takeovers: number): string {
  const n = Math.max(0, Math.floor(takeovers));
  // 10 * 10^n as decimal string (avoids float for large n)
  if (n === 0) return String(FIGA_CHAMPION_PRIZE_START);
  return `${FIGA_CHAMPION_PRIZE_START}${"0".repeat(n)}`;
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
  published: boolean;
  /** Visible badge for current or past first-place holders (min recognition). */
  hasChampionBadge: boolean;
  /** True when this account currently holds #1 among published scores. */
  isCurrentChampion: boolean;
  nextChampionPrize: string;
  championPrizeTakeovers: number;
  seenTutorial: boolean;
  leaderboard: FigaLeaderboardEntry[];
  /** Rank among published scores; null if unpublished or no score. */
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
}

export interface FigaPublishResponse {
  ok: boolean;
  published: boolean;
  bestScore: number;
  selfRank: number | null;
  becameChampion: boolean;
  prizePaid: string | null;
  hasChampionBadge: boolean;
  nextChampionPrize: string;
}
