/**
 * F.I.G.A. (Fighters In Glorious Arenas) — one-button duel constants,
 * deterministic simulation, scoring, and API types.
 *
 * Idle = defense (auto-block). Press = strike (0.2s), then 0.4s exposed.
 * Both striking in the 0.2s window → both miss. Second blocked strike in a
 * row without attacking breaks the guard (symmetric). Client and server share this sim.
 */

/** Store / OS id */
export const FIGA_APP_ID = "figa" as const;

/**
 * Fixed money paid each time first place changes hands.
 * Improving while already #1 does not pay again.
 */
export const FIGA_CHAMPION_PRIZE = 10_000;

/** How many top scores the public F.I.G.A. leaderboard returns. */
export const FIGA_LEADERBOARD_TOP = 20;

/**
 * Base points for fight level n (1-based): 100 × n (Marco 2026-12-10).
 * Level 1 = 100, level 2 = 200, …
 */
export const FIGA_LEVEL_BASE_POINTS_PER_LEVEL = 100;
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
 * Technical safety cap on fights per run (DoS / payload / run length).
 * Gameplay levels are otherwise unlimited: difficulty asymptotes via the
 * log skill curve. Linear scoring stays well inside Number.MAX_SAFE_INTEGER
 * even at this cap; BigInt / NUMERIC strings remain for wire/DB safety.
 */
export const FIGA_MAX_LEVEL = 500;

/** Base points for fight level n (1-based), before speed bonus (BigInt). */
export function figaPointsForLevelBig(level: number): bigint {
  if (!Number.isInteger(level) || level < 1) return 0n;
  const capped = Math.min(level, FIGA_MAX_LEVEL);
  return BigInt(FIGA_LEVEL_BASE_POINTS_PER_LEVEL) * BigInt(capped);
}

/**
 * Base points as a decimal string (authoritative wire / DB form).
 * Prefer this over the Number helper for high levels.
 */
export function figaPointsForLevelString(level: number): string {
  return figaPointsForLevelBig(level).toString(10);
}

/** Base points for fight level n as Number. */
export function figaPointsForLevel(level: number): number {
  return Number(figaPointsForLevelBig(level));
}

/**
 * Speed bonus points for a clear in `ticks` (0 .. floor(base/2)).
 * Linear from full bonus at FIGA_SPEED_BONUS_FULL_TICKS down to 0 at
 * FIGA_SPEED_BONUS_ZERO_TICKS. Pass combat ticks only (after countdown).
 */
export function figaSpeedBonusPointsBig(
  basePoints: bigint,
  ticks: number,
): bigint {
  if (basePoints <= 0n) return 0n;
  if (!Number.isFinite(ticks) || ticks < 0) return 0n;
  const maxBonus =
    (basePoints * BigInt(FIGA_SPEED_BONUS_MAX_FRAC_NUM)) /
    BigInt(FIGA_SPEED_BONUS_MAX_FRAC_DEN);
  if (maxBonus <= 0n) return 0n;
  if (ticks <= FIGA_SPEED_BONUS_FULL_TICKS) return maxBonus;
  if (ticks >= FIGA_SPEED_BONUS_ZERO_TICKS) return 0n;
  const span = FIGA_SPEED_BONUS_ZERO_TICKS - FIGA_SPEED_BONUS_FULL_TICKS;
  const remain = FIGA_SPEED_BONUS_ZERO_TICKS - ticks;
  return (maxBonus * BigInt(Math.floor(remain))) / BigInt(span);
}

export function figaSpeedBonusPoints(basePoints: number, ticks: number): number {
  if (!Number.isInteger(basePoints) || basePoints <= 0) return 0;
  return Number(figaSpeedBonusPointsBig(BigInt(basePoints), ticks));
}

/** Total points for clearing one level in `ticks`. */
export function figaLevelScoreBig(level: number, ticks: number): bigint {
  const base = figaPointsForLevelBig(level);
  return base + figaSpeedBonusPointsBig(base, ticks);
}

export function figaLevelScore(level: number, ticks: number): number {
  return Number(figaLevelScoreBig(level, ticks));
}

/** Sum of per-fight scores (each entry is ticks for that cleared level). */
export function figaScoreFromFightTicksBig(
  fightTicks: readonly number[],
): bigint {
  let total = 0n;
  const n = Math.min(fightTicks.length, FIGA_MAX_LEVEL);
  for (let i = 0; i < n; i++) {
    total += figaLevelScoreBig(i + 1, fightTicks[i]!);
  }
  return total;
}

export function figaScoreFromFightTicks(
  fightTicks: readonly number[],
): number {
  return Number(figaScoreFromFightTicksBig(fightTicks));
}

/**
 * @deprecated Prefer figaScoreFromFightTicks (speed bonus needs per-fight time).
 * Sum of base points only for levels 1..cleared (no speed bonus).
 */
export function figaScoreForClearedLevels(cleared: number): number {
  if (!Number.isInteger(cleared) || cleared < 1) return 0;
  let total = 0n;
  const n = Math.min(cleared, FIGA_MAX_LEVEL);
  for (let i = 1; i <= n; i++) total += figaPointsForLevelBig(i);
  return Number(total);
}

/**
 * Run score for clearing levels 1..N with full speed bonus on every fight
 * under the current linear formula: sum_n (100n + 50n) = 75 × N × (N+1).
 */
export function figaLinearFullBonusRunScore(cleared: number): number {
  if (!Number.isInteger(cleared) || cleared < 1) return 0;
  const n = Math.min(cleared, FIGA_MAX_LEVEL);
  return 75 * n * (n + 1);
}

/**
 * Legacy ×2.3 base for level n (pre 2026-12-10). Kept only to invert old
 * leaderboard scores that used full speed bonus on every fight.
 */
export function figaLegacyPointsForLevelBig(level: number): bigint {
  if (!Number.isInteger(level) || level < 1) return 0n;
  const capped = Math.min(level, FIGA_MAX_LEVEL);
  let points = 100n;
  for (let i = 2; i <= capped; i++) {
    points = (points * 23n) / 10n;
  }
  return points;
}

/** Legacy run score for levels 1..N with full +50% speed bonus each fight. */
export function figaLegacyFullBonusRunScoreBig(cleared: number): bigint {
  if (!Number.isInteger(cleared) || cleared < 1) return 0n;
  const n = Math.min(cleared, FIGA_MAX_LEVEL);
  let total = 0n;
  for (let i = 1; i <= n; i++) {
    const base = figaLegacyPointsForLevelBig(i);
    total += base + base / 2n;
  }
  return total;
}

/**
 * Invert a legacy full-bonus run score to a unique cleared-level count.
 * Returns null if the score does not match exactly one N in 1..FIGA_MAX_LEVEL.
 */
export function figaInvertLegacyFullBonusLevels(
  score: string | number | bigint,
): number | null {
  const target =
    typeof score === "bigint"
      ? score
      : typeof score === "number"
        ? BigInt(Math.trunc(score))
        : BigInt(score || "0");
  if (target <= 0n) return null;
  let match: number | null = null;
  for (let n = 1; n <= FIGA_MAX_LEVEL; n++) {
    if (figaLegacyFullBonusRunScoreBig(n) === target) {
      if (match != null) return null;
      match = n;
    }
  }
  return match;
}

/**
 * Convert a legacy full-bonus best_score string to the new linear full-bonus
 * score. Returns null if inversion is not exact/unique.
 */
export function figaReconvertLegacyFullBonusScore(
  legacyScore: string | number | bigint,
): { levels: number; newScore: string } | null {
  const levels = figaInvertLegacyFullBonusLevels(legacyScore);
  if (levels == null) return null;
  return {
    levels,
    newScore: String(figaLinearFullBonusRunScore(levels)),
  };
}

/** Compare two non-negative integer decimal score strings. */
export function figaScoreCmp(a: string, b: string): number {
  const left = BigInt(a || "0");
  const right = BigInt(b || "0");
  if (left === right) return 0;
  return left > right ? 1 : -1;
}

/** Locale grouping for BigInt / decimal score strings (UI). */
export function formatFigaScore(score: string | number | bigint): string {
  const asBig =
    typeof score === "bigint"
      ? score
      : typeof score === "number"
        ? BigInt(Math.trunc(score))
        : BigInt(score || "0");
  return asBig.toLocaleString("en-US");
}

/** Simulation tick rate (shared by client render and server replay). */
export const FIGA_TICK_HZ = 60;
/** Logical arena width for drawing (fighters stand at fixed X). */
export const FIGA_ARENA_WIDTH = 320;
export const FIGA_PLAYER_X = 96;
export const FIGA_ENEMY_X = 224;

export const FIGA_PLAYER_MAX_HP = 3;
/** Enemy hit points at fight level 1 (also the compound base). */
export const FIGA_ENEMY_BASE_HP = 2;
/**
 * Per-round compound HP growth (proposal, Marco 2026-12-09).
 * Round = fight level in the run. HP = round(BASE × GROWTH^(level − 1)).
 * Exact factor 1.023 via integer math: numerator 1023 / denominator 1000.
 */
export const FIGA_ENEMY_HP_GROWTH_NUM = 1023;
export const FIGA_ENEMY_HP_GROWTH_DEN = 1000;
export const FIGA_DAMAGE = 1;

/** Strike window: 0.2 seconds at 60 Hz (Marco). */
export const FIGA_ATTACK_TICKS = 12;
/** After a strike: 0.4 seconds exposed, cannot defend or attack (Marco). */
export const FIGA_EXPOSED_TICKS = 24;
/**
 * While defending, the Nth consecutive blocked foe strike breaks the guard
 * and deals damage. Count starts at 1 on the first block; the 2nd lands
 * (Marco 2026-12-09; was 4). Same rule for player and foe (shared resolve).
 * Resets when you attack, or when a strike deals damage to you.
 */
export const FIGA_GUARD_BREAK_HITS = 2;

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
/**
 * Soft cap on input events across the whole submit (sparse logs).
 * CHOICE (security, 2026-12-13): 40 000 is enough for 500 fights with
 * sparse press/release logs; the JSON body limit binds first.
 */
export const FIGA_MAX_INPUT_EVENTS = 40_000;
/**
 * Minimum gap between score submits for one account (abuse guard).
 * Not shown to the player as a balance number.
 */
export const FIGA_SUBMIT_MIN_INTERVAL_MS = 2_500;
/**
 * How long a server-issued run seed stays valid.
 * Wide enough for very long unlimited runs (technical safety).
 */
export const FIGA_RUN_TTL_MS = 4 * 60 * 60 * 1000;

/**
 * Security limits for public alpha (CHOICE 2026-12-13). Not scoring.
 * Honest retry loops stay well under these; bots filling figa_runs do not.
 */
export const FIGA_STARTS_PER_ACCOUNT_PER_HOUR = 180;
export const FIGA_STARTS_PER_ACCOUNT_PER_DAY = 600;
export const FIGA_STARTS_PER_IP_PER_HOUR = 360;
export const FIGA_STARTS_PER_IP_PER_DAY = 1_200;
/** Max JSON body for POST /api/figa/submit (1 MiB). */
export const FIGA_SUBMIT_BODY_MAX_BYTES = 1_048_576;
/** Abort server replay if wall time exceeds this (CPU guard). */
export const FIGA_REPLAY_MAX_MS = 1_200;
/**
 * Elapsed wall time must be at least this fraction of simulated ticks
 * or the run is flagged (score kept, champion prize withheld).
 */
export const FIGA_TIMING_MIN_RATIO = 0.85;
/**
 * Below this fraction of simulated duration the submit is rejected
 * (precomputed bot). Run session is consumed so it cannot be retried.
 */
export const FIGA_TIMING_REJECT_RATIO = 0.5;
/** Delete consumed runs older than this. */
export const FIGA_RUN_CLEANUP_CONSUMED_AFTER_MS = 6 * 60 * 60 * 1000;
/** Delete expired unconsumed runs older than this past expiry. */
export const FIGA_RUN_CLEANUP_EXPIRED_AFTER_MS = 60 * 60 * 1000;
/** How often the server sweeps figa_runs. */
export const FIGA_RUN_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;

export type FigaTimingVerdict = "ok" | "suspect" | "impossible";

export type FigaAuditKind =
  | "suspect_timing"
  | "impossible_timing"
  | "replay_timeout";

/** Wall-clock milliseconds implied by a 60 Hz tick count. */
export function figaExpectedDurationMs(ticksSimulated: number): number {
  if (!Number.isFinite(ticksSimulated) || ticksSimulated <= 0) return 0;
  return Math.ceil((ticksSimulated / FIGA_TICK_HZ) * 1000);
}

/**
 * Compare real elapsed time to simulated ticks.
 * Honest clients tick from requestAnimationFrame, so wall clock is at least
 * the tick duration (usually more: countdown rest, round screens, network).
 */
export function figaTimingVerdict(
  elapsedMs: number,
  ticksSimulated: number,
): FigaTimingVerdict {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return "impossible";
  const expected = figaExpectedDurationMs(ticksSimulated);
  if (expected <= 0) return "ok";
  const ratio = elapsedMs / expected;
  if (ratio < FIGA_TIMING_REJECT_RATIO) return "impossible";
  if (ratio < FIGA_TIMING_MIN_RATIO) return "suspect";
  return "ok";
}

/** Enemy portrait tier for sprites (1 easy, 2 mid, 3 boss). */
export function figaEnemyTier(level: number): 1 | 2 | 3 {
  if (level >= 10) return 3;
  if (level >= 5) return 2;
  return 1;
}

/**
 * Hit points for the foe at fight level n (1-based round in the run).
 * Compound +2.3% each round: round(BASE × 1.023^(level − 1)).
 * Linear alternative (not used): round(BASE × (1 + 0.023 × (level − 1))).
 */
export function figaEnemyMaxHp(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  const growth =
    FIGA_ENEMY_HP_GROWTH_NUM / FIGA_ENEMY_HP_GROWTH_DEN;
  return Math.max(
    1,
    Math.round(FIGA_ENEMY_BASE_HP * Math.pow(growth, lv - 1)),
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

/**
 * Log skill curve (proposal — Marco retunes after play).
 *
 * Let wins = max(0, level − 1) consecutive clears in the current run.
 *   u = ln(1 + wins / FIGA_AI_LOG_TAU)
 *   skill01 = u / (u + FIGA_AI_LOG_KAPPA)   ∈ [0, 1)
 *
 * skill01 = 0 at level 1; rises fast early, then slows; approaches 1 as
 * wins → ∞ (never a hard skill ceiling). Profiles lerp easy→hard by skill01.
 *
 * Examples with τ=4, κ=1.2 (wins at that level):
 *   L1  (0)   → 0.000
 *   L5  (4)   → ~0.366
 *   L10 (9)   → ~0.496
 *   L20 (19)  → ~0.593
 *   L50 (49)  → ~0.683
 *   L100 (99) → ~0.730
 */
export const FIGA_AI_LOG_TAU = 4;
export const FIGA_AI_LOG_KAPPA = 1.2;

/**
 * Reaction delay while the player is exposed (ticks @ 60 Hz).
 * Easy often waits past the 0.4s expose window; hard still reacts inside it.
 * Marco 2026-12-09: easy 0.32s / 0.60s → hard 0.05s / 0.20s (rounded ticks).
 */
export const FIGA_AI_REACT_MIN_TICKS_EASY = 19; // 0.32 s → 19/60 ≈ 0.3167 s
export const FIGA_AI_REACT_MAX_TICKS_EASY = 36; // 0.60 s exact
export const FIGA_AI_REACT_MIN_TICKS_HARD = 3; // 0.05 s exact
export const FIGA_AI_REACT_MAX_TICKS_HARD = 12; // 0.20 s exact

/** Chance to ignore an exposed opening entirely (Marco 2026-12-09: 60% → 15%). */
export const FIGA_AI_MISS_OPENING_CHANCE_EASY = 0.6;
export const FIGA_AI_MISS_OPENING_CHANCE_HARD = 0.15;

/**
 * Chance, once per player attack window, to leave guard into their strike
 * (mutual whiff / bad aggression). Proposal.
 */
export const FIGA_AI_BAD_STRIKE_CHANCE_EASY = 0.18;
export const FIGA_AI_BAD_STRIKE_CHANCE_HARD = 0.03;

/** Idle pressure while both defend (proposal). */
export const FIGA_AI_MIN_GAP_TICKS_EASY = 96; // ~1.6 s
export const FIGA_AI_MIN_GAP_TICKS_HARD = 48; // ~0.8 s
export const FIGA_AI_ATTACK_CHANCE_EASY = 0.1;
export const FIGA_AI_ATTACK_CHANCE_HARD = 0.4;

export type FigaAiProfile = {
  reactMinTicks: number;
  reactMaxTicks: number;
  /** Chance (0..1) to skip punishing an exposed opening. */
  missOpeningChance: number;
  /** Chance (0..1), once per foe attack, to leave guard into their swing. */
  badStrikeChance: number;
  /** Minimum defend ticks before considering a pressure strike. */
  minGap: number;
  /** Chance (0..1) to strike when the gap has elapsed and foe is open. */
  attackChance: number;
};

/** Mutable AI bookkeeping across `stepFigaFight` ticks (combat ticks). */
export type FigaEnemyThinking = {
  /** Combat tick of last committed AI action (idle pressure gap). */
  tick: number;
  /** Combat tick when a planned punish may fire; null if none. */
  reactAt?: number | null;
  /** Whether the current exposed window will be punished. */
  willPunish?: boolean;
  /** True after we rolled a plan for the current exposed window. */
  plannedExposed?: boolean;
  /** True after we rolled bad-strike intent for the current foe attack. */
  plannedBadStrike?: boolean;
  /** Whether we will leave guard during this foe attack window. */
  willBadStrike?: boolean;
};

export function createFigaEnemyThinking(): FigaEnemyThinking {
  return {
    tick: 0,
    reactAt: null,
    willPunish: false,
    plannedExposed: false,
    plannedBadStrike: false,
    willBadStrike: false,
  };
}

function figaLerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Skill 0 at fight level 1 (clearly beatable); logarithmic rise with
 * consecutive wins in the run toward (but never reaching) 1.
 * See FIGA_AI_LOG_TAU / FIGA_AI_LOG_KAPPA comments.
 */
export function figaAiSkill01(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  const wins = Math.max(0, lv - 1);
  const u = Math.log(1 + wins / FIGA_AI_LOG_TAU);
  if (u <= 0) return 0;
  return u / (u + FIGA_AI_LOG_KAPPA);
}

/** Profile for the current fight level (proposal curves). */
export function figaAiForLevel(level: number): FigaAiProfile {
  const t = figaAiSkill01(level);
  const reactMin = Math.round(
    figaLerp(
      FIGA_AI_REACT_MIN_TICKS_EASY,
      FIGA_AI_REACT_MIN_TICKS_HARD,
      t,
    ),
  );
  const reactMaxRaw = Math.round(
    figaLerp(
      FIGA_AI_REACT_MAX_TICKS_EASY,
      FIGA_AI_REACT_MAX_TICKS_HARD,
      t,
    ),
  );
  return {
    reactMinTicks: reactMin,
    reactMaxTicks: Math.max(reactMin, reactMaxRaw),
    missOpeningChance: figaLerp(
      FIGA_AI_MISS_OPENING_CHANCE_EASY,
      FIGA_AI_MISS_OPENING_CHANCE_HARD,
      t,
    ),
    badStrikeChance: figaLerp(
      FIGA_AI_BAD_STRIKE_CHANCE_EASY,
      FIGA_AI_BAD_STRIKE_CHANCE_HARD,
      t,
    ),
    minGap: Math.round(
      figaLerp(FIGA_AI_MIN_GAP_TICKS_EASY, FIGA_AI_MIN_GAP_TICKS_HARD, t),
    ),
    attackChance: figaLerp(
      FIGA_AI_ATTACK_CHANCE_EASY,
      FIGA_AI_ATTACK_CHANCE_HARD,
      t,
    ),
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
    // Dual strike in the 0.2s window: both miss (caller marks both).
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

function clearExposedPlan(thinking: FigaEnemyThinking): void {
  thinking.reactAt = null;
  thinking.willPunish = false;
  thinking.plannedExposed = false;
}

function clearBadStrikePlan(thinking: FigaEnemyThinking): void {
  thinking.plannedBadStrike = false;
  thinking.willBadStrike = false;
}

/**
 * Imperfect computer foe: random reaction delay, occasional missed openings
 * or bad strikes into the player's swing, skill from fight level (wins in run).
 * All rolls use the fight RNG (seeded) so replay stays deterministic.
 */
function enemyBrain(
  state: FigaFightState,
  rng: () => number,
  ai: FigaAiProfile,
  thinking: FigaEnemyThinking,
): FigaTickInput {
  const enemy = state.enemy;
  const player = state.player;
  if (!canAct(enemy)) return { press: false };

  const waited = state.combatTicks - thinking.tick;

  if (player.phase.kind === "attack") {
    clearExposedPlan(thinking);
    if (!thinking.plannedBadStrike) {
      thinking.plannedBadStrike = true;
      thinking.willBadStrike = rng() < ai.badStrikeChance;
    }
    // Leave guard mid-swing: mutual whiff / wasted aggression.
    if (
      thinking.willBadStrike &&
      player.phase.remaining <= Math.ceil(FIGA_ATTACK_TICKS / 2)
    ) {
      thinking.willBadStrike = false;
      thinking.tick = state.combatTicks;
      return { press: true };
    }
    return { press: false };
  }

  clearBadStrikePlan(thinking);

  if (player.phase.kind === "exposed") {
    if (!thinking.plannedExposed) {
      thinking.plannedExposed = true;
      thinking.willPunish = rng() >= ai.missOpeningChance;
      const span = ai.reactMaxTicks - ai.reactMinTicks;
      const delay = ai.reactMinTicks + Math.floor(rng() * (span + 1));
      thinking.reactAt = state.combatTicks + delay;
    }
    if (
      thinking.willPunish &&
      thinking.reactAt != null &&
      state.combatTicks >= thinking.reactAt
    ) {
      thinking.tick = state.combatTicks;
      thinking.reactAt = null;
      thinking.willPunish = false;
      return { press: true };
    }
    return { press: false };
  }

  clearExposedPlan(thinking);

  // Occasional pressure when they stay on guard (can break after 2 blocks).
  if (waited >= ai.minGap && rng() < ai.attackChance) {
    thinking.tick = state.combatTicks;
    return { press: true };
  }

  return { press: false };
}

export function createFigaFight(seed: number, level: number): FigaFightState {
  const lv = Math.max(1, Math.min(FIGA_MAX_LEVEL, Math.floor(level)));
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
 * `enemyThinking` is mutable bookkeeping for reaction plans and attack gaps.
 */
export function stepFigaFight(
  state: FigaFightState,
  playerInput: FigaTickInput,
  rng: () => number,
  enemyThinking: FigaEnemyThinking,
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
  /** Decimal integer strings (BigInt-safe for unlimited levels). */
  basePoints: string;
  speedBonusPoints: string;
  totalPoints: string;
}

export interface FigaReplayResult {
  levelsCleared: number;
  /** Decimal integer string cumulative score. */
  score: string;
  diedOnLevel: number | null;
  ticksSimulated: number;
  /** One entry per cleared fight (player win), in order. */
  fights: FigaFightScoreBreakdown[];
  /** True when the CPU deadline aborted the replay (no score). */
  timedOut: boolean;
}

/**
 * Replay a full run: fight level 1, then 2, … until loss or technical max.
 * Tick counters reset per fight. Score includes speed bonuses from clear time
 * (combat ticks only). Cumulative score is a decimal string (no overflow).
 */
export function replayFigaRun(opts: {
  seed: number;
  /** One sparse log per fight, in order starting at level 1. */
  fightLogs: readonly (readonly FigaInputEvent[])[];
  /** Abort if wall time exceeds this many milliseconds (server CPU guard). */
  deadlineMs?: number;
  /** Injectable clock for tests; defaults to Date.now. */
  now?: () => number;
}): FigaReplayResult {
  let levelsCleared = 0;
  let ticksSimulated = 0;
  let diedOnLevel: number | null = null;
  const fights: FigaFightScoreBreakdown[] = [];
  let scoreBig = 0n;
  const baseSeed = opts.seed >>> 0;
  const nowFn = opts.now ?? Date.now;
  const startedAt = nowFn();
  const deadline =
    opts.deadlineMs != null && Number.isFinite(opts.deadlineMs)
      ? startedAt + Math.max(0, opts.deadlineMs)
      : null;

  const timedOutResult = (): FigaReplayResult => ({
    levelsCleared: 0,
    score: "0",
    diedOnLevel: null,
    ticksSimulated,
    fights: [],
    timedOut: true,
  });

  const hitDeadline = (): boolean => {
    if (deadline == null) return false;
    if (ticksSimulated !== 0 && ticksSimulated % 512 !== 0) return false;
    return nowFn() >= deadline;
  };

  const fightCount = Math.min(opts.fightLogs.length, FIGA_MAX_LEVEL);
  for (let i = 0; i < fightCount; i++) {
    const level = i + 1;
    const log = opts.fightLogs[i] ?? [];
    const err = validateFigaInputEvents(log);
    if (err) {
      return {
        levelsCleared,
        score: scoreBig.toString(10),
        diedOnLevel: level,
        ticksSimulated,
        fights,
        timedOut: false,
      };
    }

    const fightSeed = (baseSeed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
    const rng = figaMulberry32(fightSeed);
    const state = createFigaFight(fightSeed, level);
    const thinking = createFigaEnemyThinking();

    while (!state.winner && state.tick < FIGA_MAX_FIGHT_TICKS) {
      if (hitDeadline()) return timedOutResult();
      const input = figaInputAtTick(log, state.tick);
      stepFigaFight(state, input, rng, thinking);
      ticksSimulated += 1;
    }

    if (state.winner !== "player") {
      diedOnLevel = level;
      break;
    }

    const ticks = state.combatTicks;
    const basePoints = figaPointsForLevelBig(level);
    const speedBonusPoints = figaSpeedBonusPointsBig(basePoints, ticks);
    const totalPoints = basePoints + speedBonusPoints;
    scoreBig += totalPoints;
    fights.push({
      level,
      ticks,
      basePoints: basePoints.toString(10),
      speedBonusPoints: speedBonusPoints.toString(10),
      totalPoints: totalPoints.toString(10),
    });
    levelsCleared = level;
  }

  return {
    levelsCleared,
    score: scoreBig.toString(10),
    diedOnLevel,
    ticksSimulated,
    fights,
    timedOut: false,
  };
}

/** Always the fixed champion prize (for status / UI). */
export function figaChampionPrizeAmount(): string {
  return String(FIGA_CHAMPION_PRIZE);
}

export interface FigaLeaderboardEntry {
  rank: number;
  nick: string;
  /** Decimal integer string (BigInt-safe). */
  score: string;
  isSelf: boolean;
  /** True when this row holds the live #1 badge. */
  champion: boolean;
}

export interface FigaStatusResponse {
  installed: boolean;
  /** Decimal integer string (BigInt-safe). */
  bestScore: string;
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
  /** One-time capability token; required on submit. */
  runToken: string;
  seed: number;
  expiresAt: string;
}

export interface FigaSubmitRunRequest {
  runId: string;
  runToken: string;
  /** Per-fight sparse input logs, starting at level 1. */
  fightLogs: FigaInputEvent[][];
}

export interface FigaSubmitRunResponse {
  ok: boolean;
  levelsCleared: number;
  /** Decimal integer strings (BigInt-safe for unlimited levels). */
  score: string;
  bestScore: string;
  personalBest: boolean;
  /** Authoritative per-fight breakdown (includes speed bonus). */
  fights: FigaFightScoreBreakdown[];
  becameChampion: boolean;
  prizePaid: string | null;
  hasChampionBadge: boolean;
  nextChampionPrize: string;
  selfRank: number | null;
}
