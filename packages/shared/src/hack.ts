/**
 * H4CK combat timing/success formulas, steal/scam economy, and H4CK API types.
 */

import type {
  HackType,
  TargetKind,
  HackJobStatus,
  HackTargetCategory,
} from "./hack-types.js";
import {
  NO_SERVER_AXIS_STAT,
  axisStat,
  playerTargetSecurity,
  type ServerAxesLevels,
  type ServerAxesStats,
  type MemoryStatus,
} from "./serverhub.js";

/** Base steal raw: minutes = 120 × Sec / V (before STEAL_TIME_MULT) */
export const HACK_TIME_SEC_PER_SPEED = 120;
/** Steal duration multiplier on raw minutes (design: ×2 vs original curve) */
export const STEAL_TIME_MULT = 2;
export const HACK_TIME_FLOOR_PLAYER_MIN = 30;
export const HACK_TIME_FLOOR_HARD_MIN = 120;
/** Disinfo duration multiplier on base steal_raw (before floor). */
export const DISINFO_TIME_MULT = 2.5;
/** Scam duration window (minutes), independent of steal floors */
export const SCAM_DURATION_MIN_MINUTES = 1;
export const SCAM_DURATION_MAX_MINUTES = 5;
/**
 * Map base steal_raw → short scam minutes before clamp:
 * `clamp(ceil(steal_raw / SCAM_RAW_TO_MINUTES_DIVISOR), 1, 5)`.
 */
export const SCAM_RAW_TO_MINUTES_DIVISOR = 48;

/** Success: p = 1 / (1 + (Sec / (k × P))^exp) */
export const HACK_SUCCESS_SEC_DIVISOR = 2.3;
export const HACK_SUCCESS_EXPONENT = 1.3;

/**
 * Spy success: steal chance + {@link SPY_SUCCESS_BONUS}, capped at
 * {@link SPY_SUCCESS_CHANCE_CAP}. Duration matches steal (same curve).
 * No held-data prerequisite; Spy never consumes data.
 */
export const SPY_SUCCESS_BONUS = 0.2;
export const SPY_SUCCESS_CHANCE_CAP = 0.95;

/**
 * Hidden Port: plant a 24h real-time backdoor on any target.
 * Cost is charged at job start. Duration and success chance match Steal.
 * On success, the attacker (and their AI Agents) get +10pp / ×0.5 duration
 * on later hits against the same subject (cap 95%). Manual only.
 */
export const HIDDEN_PORT_COST = 10_000;
export const HIDDEN_PORT_EFFECT_MS = 24 * 60 * 60 * 1000;
export const HIDDEN_PORT_SUCCESS_DELTA_PP = 10;
export const HIDDEN_PORT_DURATION_MULT = 0.5;
export const HIDDEN_PORT_SUCCESS_CHANCE_CAP = 0.95;

/**
 * Production sabotage (companies only): Steal-like timing/chance.
 * 10 000 money at start; consumes 100 company data on success.
 * Each success compounds −5% on current daily income for 24 real hours
 * (×0.95 per effect, no sum of points, no cap). Seed companies: same mult
 * on that company's nation-recharge contribution.
 */
export const SABOTAGE_COST = 10_000;
export const SABOTAGE_EFFECT_MS = 24 * 60 * 60 * 1000;
export const SABOTAGE_PACKETS_CONSUMED = 100;
/** Percentage points of daily income removed per active sabotage effect. */
export const SABOTAGE_INCOME_REDUCTION_PCT = 5;

/**
 * Block Services (nations only): Steal-like timing/chance.
 * 100 000 money at start. Each success compounds −10% on current daily
 * income of seats in that nation for 24 real hours (×0.90 per effect, no
 * sum of points, no cap). Also cuts the seed company contribution to that
 * nation’s money recharge the same way.
 */
export const BLOCK_SERVICES_COST = 100_000;
export const BLOCK_SERVICES_EFFECT_MS = 24 * 60 * 60 * 1000;
export const BLOCK_SERVICES_INCOME_REDUCTION_PCT = 10;

/**
 * Electoral Interference (nations only): Disinfo-like timing/chance.
 * 50 000 money at start. On success, for 24 real hours the planter (and
 * their AI Agents) get ×2 on {@link disinfoShiftPct} when running Disinfo
 * on that nation. Manual only; refresh replaces the planter’s prior buff.
 */
export const ELECTORAL_INTERFERENCE_COST = 50_000;
export const ELECTORAL_INTERFERENCE_EFFECT_MS = 24 * 60 * 60 * 1000;
export const ELECTORAL_DISINFO_SHIFT_MULT = 2;

/**
 * Counter-hack (service): free. Self, own company, or other players.
 * Fixed 15-minute job at 80% success; no heat on fail. On success, a 24h
 * shield: −15pp success (floor 5%) and +0.25 on the duration multiplier.
 * At most {@link COUNTER_HACK_MAX_ACTIVE} shield may be active on a subject.
 * A later success while that shield is still active does not add another
 * shield and does not refresh the existing one. Same planter may place at
 * most one shield on a given subject every 12 real hours. Manual only.
 */
export const COUNTER_HACK_EFFECT_MS = 24 * 60 * 60 * 1000;
export const COUNTER_HACK_COOLDOWN_MS = 12 * 60 * 60 * 1000;
export const COUNTER_HACK_JOB_MS = 15 * 60 * 1000;
export const COUNTER_HACK_SUCCESS_CHANCE = 0.8;
export const COUNTER_HACK_SUCCESS_DELTA_PP = -15;
export const COUNTER_HACK_SUCCESS_FLOOR = 0.05;
export const COUNTER_HACK_DURATION_ADD = 0.25;
/** Active Counter-hack shields allowed on one subject at a time. */
export const COUNTER_HACK_MAX_ACTIVE = 1;

/** Spy chance from an already-computed steal success probability. */
export function spySuccessChanceFromSteal(stealChance: number): number {
  const base = Math.min(1, Math.max(0, stealChance));
  return Math.min(SPY_SUCCESS_CHANCE_CAP, base + SPY_SUCCESS_BONUS);
}

/**
 * Manual/UI success chance for an action (no job perk).
 * Steal / scam / disinfo share the raw formula (no steal floor).
 */
export function actionSuccessChance(
  power: number,
  secTarget: number,
  _hackType: HackType,
): number {
  return hackSuccessChance(power, secTarget);
}

/** Rounded percent 0–100 as shown in the H4CK UI (`Math.round(chance × 100)`). */
export function actionSuccessPercent(
  power: number,
  secTarget: number,
  hackType: HackType,
): number {
  return Math.round(actionSuccessChance(power, secTarget, hackType) * 100);
}

export function hackTimeFloorMinutes(targetKind: TargetKind): number {
  if (targetKind === "company" || targetKind === "state") {
    return HACK_TIME_FLOOR_HARD_MIN;
  }
  return HACK_TIME_FLOOR_PLAYER_MIN;
}

/**
 * Base steal raw minutes (no STEAL_TIME_MULT): 120 × Sec / V.
 * Used by scam/disinfo duration curves; steal applies {@link STEAL_TIME_MULT} on top.
 */
export function stealRawMinutes(secTarget: number, speed: number): number {
  const v = Math.max(NO_SERVER_AXIS_STAT, speed);
  const sec = Math.max(0, secTarget);
  return (HACK_TIME_SEC_PER_SPEED * sec) / v;
}

/**
 * Steal duration in minutes: max(floor, steal_raw × {@link STEAL_TIME_MULT}).
 */
export function stealMinutes(
  secTarget: number,
  speed: number,
  floorMinutes: number,
): number {
  return Math.max(
    floorMinutes,
    stealRawMinutes(secTarget, speed) * STEAL_TIME_MULT,
  );
}

/**
 * Scam duration in minutes: clamp(ceil(steal_raw / divisor), 1, 5).
 * Short window (~1–5 min); floors for company/state do **not** apply.
 * `floorMinutes` is ignored (kept for call-site compatibility).
 */
export function scamMinutes(
  secTarget: number,
  speed: number,
  _floorMinutes?: number,
): number {
  const raw = stealRawMinutes(secTarget, speed);
  const scaled = Math.ceil(raw / SCAM_RAW_TO_MINUTES_DIVISOR);
  return Math.min(
    SCAM_DURATION_MAX_MINUTES,
    Math.max(SCAM_DURATION_MIN_MINUTES, scaled),
  );
}

/**
 * Disinfo duration: max(floor, steal_raw × {@link DISINFO_TIME_MULT}).
 * Unchanged from the pre-scam-v2 curve (does not use the short scam window).
 */
export function disinfoMinutes(
  secTarget: number,
  speed: number,
  floorMinutes: number,
): number {
  return Math.max(
    floorMinutes,
    stealRawMinutes(secTarget, speed) * DISINFO_TIME_MULT,
  );
}

export function hackDurationMinutes(opts: {
  hackType: HackType;
  secTarget: number;
  speed: number;
  targetKind: TargetKind;
}): number {
  const floor = hackTimeFloorMinutes(opts.targetKind);
  if (opts.hackType === "scam") {
    return scamMinutes(opts.secTarget, opts.speed, floor);
  }
  if (opts.hackType === "counter_hack") {
    return COUNTER_HACK_JOB_MS / 60_000;
  }
  if (
    opts.hackType === "disinfo" ||
    opts.hackType === "electoral_interference"
  ) {
    return disinfoMinutes(opts.secTarget, opts.speed, floor);
  }
  // steal_data, spy, hidden_port, sabotage, and block_services share the
  // steal duration curve (and fixed Steal overrides such as DunaTheDog).
  return stealMinutes(opts.secTarget, opts.speed, floor);
}

/**
 * Base success chance from Power vs target Sec (no job perk).
 * Peer (Sec≈P) ≈ 74–80%; asymptotes 0 / 1.
 * Used by steal / scam / disinfo (steal floor removed 2026-12-04).
 */
export function hackSuccessChance(power: number, secTarget: number): number {
  const p = Math.max(NO_SERVER_AXIS_STAT, power);
  const sec = Math.max(0, secTarget);
  const ratio = sec / (HACK_SUCCESS_SEC_DIVISOR * p);
  const chance = 1 / (1 + Math.pow(ratio, HACK_SUCCESS_EXPONENT));
  return Math.min(1, Math.max(0, chance));
}

/**
 * Steal success chance — alias of {@link hackSuccessChance} (no floor).
 */
export function stealSuccessChance(power: number, secTarget: number): number {
  return hackSuccessChance(power, secTarget);
}

/**
 * Approx easy Steal hours vs a soft peer Sec (= own security).
 * Replaces the old fixed 8h / ÷3 placeholders for UI.
 */
export function approxHackHours(opts: {
  hasServer: boolean;
  speedLevel?: number;
  securityLevel?: number;
}): number {
  const speed = axisStat(opts.hasServer, opts.speedLevel ?? 0);
  const sec = playerTargetSecurity(opts.hasServer, opts.securityLevel ?? 0);
  const minutes = stealMinutes(sec, speed, HACK_TIME_FLOOR_PLAYER_MIN);
  return Math.round((minutes / 60) * 100) / 100;
}

/** H4CK economy constants */
export const NPC_DATA_SALE_PRICE_PER_UNIT = 100;

export {
  STEAL_QTY_MIN,
  STEAL_QTY_MAX,
  STEAL_LOOT_QTY_GROWTH,
  STEAL_LOOT_MIN_GROWTH,
  STEAL_LOOT_MAX_GROWTH,
  STEAL_LOOT_MAX_LEVEL,
  STEAL_LOOT_BASE_COST,
  STEAL_LOOT_COST_MULT,
  clampStealLootLevel,
  stealLootUpgradeCost,
  stealQtyMinForLevel,
  stealQtyMaxForLevel,
  rollStealPacketQty,
} from "./steal-loot.js";
/**
 * Scam take on available victim money: piecewise linear between the locked
 * knots. 1 data = 0.01%, 100 data = 10%, 1000 data = 25%, 100000 data = 50%.
 * Between knots the percent rises by the same amount for each extra data.
 * Above {@link SCAM_PACKETS_FOR_CAP} the take stays at {@link SCAM_PCT_CAP}.
 * N=0 → scam forbidden (not 0%).
 */
export const SCAM_PCT_MIN = 0.0001;
export const SCAM_PCT_AT_100 = 0.1;
export const SCAM_PCT_AT_1000 = 0.25;
export const SCAM_PCT_CAP = 0.5;
export const SCAM_PACKETS_AT_10_PCT = 100;
export const SCAM_PACKETS_AT_25_PCT = 1000;
export const SCAM_PACKETS_FOR_CAP = 100_000;

/**
 * Nation daily recharge: floor(23% × Σ daily production of companies seated there).
 * The 23% is **not** deducted from company cash.
 */
export const NATION_DAILY_FROM_COMPANY_PROD_FRAC = 0.23;
export const NETWORK_TECH_SUCCESS_BONUS = 0.02;
export const SOFTWARE_ENGINEER_TIME_FACTOR = 0.97;
/**
 * Newbie shield: ends at the first of {@link NEWBIE_PROTECTION_DAYS} play
 * days from registration or any ServerHub upgrade reaching
 * {@link NEWBIE_SERVER_LEVEL_EXIT}. Held data does not matter.
 * Once ended, stays ended forever (server stores `newbie_shield_ended`).
 */
export const NEWBIE_PROTECTION_DAYS = 14;
/** Level of any single ServerHub upgrade that ends the newbie shield. */
export const NEWBIE_SERVER_LEVEL_EXIT = 5;

export function newbieServerLevelExitReached(
  levels: ServerAxesLevels,
): boolean {
  return [
    levels.memoryLevel,
    levels.powerLevel,
    levels.speedLevel,
    levels.securityLevel,
    levels.lootLevel,
  ].some((level) => Math.floor(level) >= NEWBIE_SERVER_LEVEL_EXIT);
}

/**
 * Daily Scam limit on a new player's wallet. Applies for this many play days
 * from registration, even after the newbie shield has ended.
 */
export const NEW_PLAYER_SCAM_LIMIT_DAYS = 14;
/** Share of the victim's midnight balance that all Scams may take in one game day. */
export const NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION = 0.25;

export function isNewPlayerScamLimited(playDays: number): boolean {
  return playDays < NEW_PLAYER_SCAM_LIMIT_DAYS;
}

/** Most money all Scams together may take from a new player in one game day. */
export function newPlayerScamDailyLimit(midnightBalance: number): number {
  if (!(midnightBalance > 0)) return 0;
  return Math.floor(midnightBalance * NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION);
}

/** A Scam that takes nothing never goes over the limit. */
export function exceedsNewPlayerScamLimit(input: {
  limit: number;
  taken: number;
  take: number;
}): boolean {
  return input.take > 0 && input.taken + input.take > input.limit;
}

export const NEW_PLAYER_SCAM_LIMIT_CODE = "NEW_PLAYER_SCAM_LIMIT";

export function newPlayerScamLimitMessage(smallerScamFits: boolean): string {
  const percent = Math.round(NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION * 100);
  const next = smallerScamFits
    ? "Use less data or try again after midnight."
    : "Try again after midnight.";
  return `This Scam goes over today's limit for this new player. In their first ${NEW_PLAYER_SCAM_LIMIT_DAYS} days, Scams can take at most ${percent} percent of their midnight balance each day. ${next}`;
}

export interface HackTargetEstimate {
  successChance: number;
  /** Planned job length from attacker Speed / target Sec (ms) */
  durationMs: number;
  /** Scam preview: usable packet qty held on this target */
  packetsHeld?: number;
  /** Scam preview: expected take fraction (0–SCAM_PCT_CAP) */
  scamPct?: number;
  /** Scam preview: estimated payout from current known balance */
  estimatedPayout?: number;
}

export interface HackTarget {
  id: string;
  kind: TargetKind;
  label: string;
  /** Present for seeded world targets */
  difficulty?: number;
  /**
   * Geopolitics temp power for nation/state targets
   * (`alleati×5 + amici + aziende`). Used for nation list sort / UI meta.
   */
  power?: number;
  /** Player-facing newbie shield */
  protected?: boolean;
  protectionReason?: string | null;
  /**
   * Company targets only: true when the viewer owns this player company.
   * Used by the type picker so Counter-hack is offered only on your company
   * (seed / others stay visible but Counter-hack is disabled with a reason).
   */
  ownedByViewer?: boolean;
  /**
   * Soonest active Counter-hack shield expiry on this subject (ISO), if any.
   * Attack estimates already fold the active shield into chance/duration.
   */
  counterHackUntil?: string | null;
  /** Whether attacker already holds a usable packet on this subject */
  hasUsableIntel?: boolean;
  /** Preview odds + duration (attacker stats applied) */
  estimates?: {
    steal_data: HackTargetEstimate;
    scam: HackTargetEstimate;
    spy?: HackTargetEstimate;
    disinfo?: HackTargetEstimate;
    hidden_port?: HackTargetEstimate;
    sabotage?: HackTargetEstimate;
    block_services?: HackTargetEstimate;
    electoral_interference?: HackTargetEstimate;
    counter_hack?: HackTargetEstimate;
  };
}

export interface H4ckTargetSearchResponse {
  category: HackTargetCategory;
  query: string;
  results: HackTarget[];
}

export interface DataPacketView {
  id: string;
  subjectKind: TargetKind;
  subjectId: string;
  subjectLabel: string;
  qty: number;
  source: string;
  usableForScamSale: boolean;
  stillOccupiesMemory: boolean;
  /** Protected from police confiscation by a Backup snapshot */
  backedUp: boolean;
  /**
   * When set, this row is reserved by a running Scam/Sabotage job:
   * not sellable, listable, bounty-fillable, or usable by other jobs.
   */
  reservedByJobId: string | null;
  obtainedAt: string;
  /** NPC sale quote = 100 × qty when usable and not reserved */
  npcSaleQuote: number;
  /** Camouflager-only mark. Recipients never receive this as true. */
  infected?: boolean;
  /** True when the owner locked this data group. */
  locked?: boolean;
}

export interface HackJobView {
  id: string;
  hackType: HackType;
  targetKind: TargetKind;
  targetId: string;
  targetLabel: string;
  status: HackJobStatus;
  startedAt: string;
  endsAt: string;
  completedAt: string | null;
  successChance: number;
  result: Record<string, unknown> | null;
  missionId: string | null;
  /** Set when the job belongs to a DataCrawlers crawler (null otherwise) */
  agentId?: string | null;
  /** Set when the job belongs to an AIHelpers helper (null otherwise) */
  helperId?: string | null;
  /** Heat multiplier on fail (default 1; agents use AI_AGENT_HEAT_SCALE = 1) */
  heatScale?: number;
  /** Money charged when the job started (0 for free types). */
  moneyCost?: number;
  /**
   * Data units reserved at job start for Scam/Sabotage (0 for other types).
   * Success consumes this quantity; failure / police cancel / player cancel
   * releases it.
   */
  reservedPacketQty?: number;
  /** Disinfo product sector (hackType=disinfo) */
  disinfoSectorId?: string | null;
  /** Disinfo push direction (hackType=disinfo) */
  disinfoDirection?: "up" | "down" | null;
}

/** Default / max page size for H4CK History (UI pagination, not economy). */
export const H4CK_HISTORY_PAGE_DEFAULT = 20;
export const H4CK_HISTORY_PAGE_MAX = 50;

/**
 * History origin filter (server-side, combines with type/status + pagination).
 * `manual` = no AI Agents slot; `ai_agents` = any agent; omit / all = both.
 */
export type H4ckHistoryOrigin = "manual" | "ai_agents";

/** Settled H4CK job row for the History tab (manual + AI Agents). */
export interface H4ckHistoryEntry extends HackJobView {
  moneyCost: number;
  /** Planned duration in milliseconds (endsAt − startedAt). */
  plannedDurationMs: number;
  /** Actual duration in milliseconds when completed, else null. */
  actualDurationMs: number | null;
  /** True when the job ran under an AI agent slot. */
  fromAiAgent: boolean;
}

export interface H4ckHistoryResponse {
  total: number;
  limit: number;
  offset: number;
  entries: H4ckHistoryEntry[];
}

/**
 * Player cancel of a running manual hack.
 * Full refund of money charged at start and release of reserved data;
 * no heat and no target effects (as if the job never ran).
 */
export interface CancelHackResponse {
  ok: true;
  job: HackJobView;
  /** True when the job was already cancelled (idempotent; no second refund). */
  alreadyCancelled: boolean;
  /** Money credited back on this call (0 when already cancelled or free type). */
  refundedMoney: number;
  /** Reserved data units released on this call (0 when none / already cancelled). */
  packetsReleased: number;
}

/**
 * Money charged at job start for paid hack types.
 * Steal / Scam / Spy / Disinfo / Counter-hack cost 0.
 */
export function hackStartMoneyCost(hackType: HackType): number {
  if (hackType === "hidden_port") return HIDDEN_PORT_COST;
  if (hackType === "sabotage") return SABOTAGE_COST;
  if (hackType === "block_services") return BLOCK_SERVICES_COST;
  if (hackType === "electoral_interference") {
    return ELECTORAL_INTERFERENCE_COST;
  }
  return 0;
}

export interface H4ckStatusResponse {
  installed: boolean;
  money: number;
  memory: MemoryStatus;
  /** Heat / tracking bar 0–1 (decay applied) */
  tracking: number;
  /** ISO lock end when police raid is active */
  policeLockUntil: string | null;
  hasServer: boolean;
  levels: ServerAxesLevels;
  stats: ServerAxesStats;
  /** Approx Steal hours vs peer Sec (= own security) */
  approxEasyHackHours: number;
  /**
   * Oldest running manual job, or null. Prefer `activeJobs` when showing
   * more than one concurrent Parallel Threads slot.
   */
  activeJob: HackJobView | null;
  /** All running manual jobs (agent_id IS NULL), oldest first. */
  activeJobs: HackJobView[];
  /**
   * Parallel Threads upgrade level (0 = default one manual slot).
   * Persisted on player_state; server is source of truth.
   */
  parallelThreadsLevel: number;
  /** Concurrent manual hack cap = 1 + parallelThreadsLevel. */
  manualHackSlotCap: number;
  /** Running manual jobs right now (≤ manualHackSlotCap). */
  manualHackSlotsUsed: number;
  /**
   * Cost of the next Parallel Threads upgrade, or null when the next
   * price would overflow Number.MAX_SAFE_INTEGER (technical stop).
   */
  nextParallelThreadsCost: number | null;
  packets: DataPacketView[];
  targets: HackTarget[];
  constants: {
    npcSalePerUnit: number;
    /** @deprecated Always 0 — scam v2 has no floor */
    scamMinTake: number;
    /** @deprecated Always 0 — softcap removed */
    scamSoftcap: number;
    /** @deprecated Use scamPctMin / scamPctCap */
    scamPct: number;
    /** @deprecated Linear per-packet; prefer scamPctMin + piecewise curve */
    scamPctPerPacket: number;
    scamPctMin: number;
    scamPctCap: number;
    scamPacketsForCap: number;
    newbieProtectionDays: number;
    /** Level of any ServerHub upgrade that ends the newbie shield. */
    newbieServerLevelExit: number;
    newPlayerScamLimitDays: number;
    newPlayerScamDailyLimitFraction: number;
    /** Failed-hack Interception bump floor for people (players + NPCs) */
    interceptionFailPersonMin: number;
    /** Failed-hack Interception bump ceiling for people */
    interceptionFailPersonMax: number;
    /** Failed-hack Interception bump floor for companies */
    interceptionFailCompanyMin: number;
    /** Failed-hack Interception bump ceiling for companies */
    interceptionFailCompanyMax: number;
    /** Failed-hack Interception bump floor for nations */
    interceptionFailNationMin: number;
    /** Failed-hack Interception bump ceiling for nations */
    interceptionFailNationMax: number;
    /** @deprecated Prefer interceptionFailPersonMin */
    interceptionFailPerson: number;
    /** @deprecated Prefer interceptionFailCompanyMin */
    interceptionFailCompany: number;
    /** @deprecated Prefer interceptionFailNationMin */
    interceptionFailNation: number;
    /** @deprecated Prefer interceptionFailPersonMin */
    trackingFailBump: number;
    trackingDecayMs: number;
    policeLockBaseMs: number;
    policeLockCapMs: number;
  };
  /** Active onboarding mission target (final tutorial job / legacy CivicNet Domo) */
  gamberoMissionTargetId: string | null;
  gamberoMissionTargetLabel: string | null;
  /** @deprecated Daily offers retired 2026-12-14; always null. */
  gamberoDailyTargetId: string | null;
  /** @deprecated Daily offers retired 2026-12-14; always null. */
  gamberoDailyTargetLabel: string | null;
  /** @deprecated Daily offers retired 2026-12-14; always null. */
  gamberoDailyObjectiveLabel: string | null;
  gameDayUtc: string;
  playDays: number;
  /**
   * Present only when server DEV cheats are active
   * (NODE_ENV=development or DEV_CHEATS=1; never in production).
   * Enables force-complete / force-fail controls in the H4CK UI.
   */
  devCheats?: boolean;
}

export interface StartHackRequest {
  hackType: HackType;
  targetId: string;
  targetKind: TargetKind;
  /**
   * Optional legacy packet hint (AI Agents). Scam/Sabotage reserve by
   * {@link packetQty} on the subject; this id is only checked for ownership.
   */
  packetId?: string;
  /**
   * How many usable data units to reserve at start.
   * Scam: 1…min(held, {@link SCAM_PACKETS_FOR_CAP}); omitted → use that max
   * (AI Agents keep “use all held up to the cap”).
   * Sabotage: must be {@link SABOTAGE_PACKETS_CONSUMED} (default when omitted).
   */
  packetQty?: number;
  /** Required for disinfo — industry product sector */
  sectorId?: string;
  /** Required for disinfo — push preference up or down */
  direction?: "up" | "down";
}

/** Immediate NPC sale: whole/partial packet, or subject + qty. */
export type SellNpcRequest =
  | { packetId: string; qty?: number }
  | { subjectKind: TargetKind; subjectId: string; qty: number };

export interface StartAiHookRequest {
  /** Optional agent id (legacy hook; prefer /api/ai-agents) */
  agentId?: string;
}

function scamPctBetween(
  n: number,
  n0: number,
  n1: number,
  p0: number,
  p1: number,
): number {
  if (n <= n0) return p0;
  if (n >= n1) return p1;
  return p0 + ((p1 - p0) * (n - n0)) / (n1 - n0);
}

/**
 * Scam take fraction from packets held on the target (piecewise linear).
 * n=0 → 0 (scam must not start). n clamped to 1..{@link SCAM_PACKETS_FOR_CAP}.
 * Knots: 1 → {@link SCAM_PCT_MIN}, 100 → {@link SCAM_PCT_AT_100},
 * 1000 → {@link SCAM_PCT_AT_1000}, 100000 → {@link SCAM_PCT_CAP}.
 */
export function scamPctFromPackets(packetQty: number): number {
  const raw = Math.max(0, Math.floor(packetQty));
  if (raw <= 0) return 0;
  const n = Math.min(SCAM_PACKETS_FOR_CAP, raw);
  if (n <= 1) return SCAM_PCT_MIN;
  if (n <= SCAM_PACKETS_AT_10_PCT) {
    return scamPctBetween(
      n,
      1,
      SCAM_PACKETS_AT_10_PCT,
      SCAM_PCT_MIN,
      SCAM_PCT_AT_100,
    );
  }
  if (n <= SCAM_PACKETS_AT_25_PCT) {
    return scamPctBetween(
      n,
      SCAM_PACKETS_AT_10_PCT,
      SCAM_PACKETS_AT_25_PCT,
      SCAM_PCT_AT_100,
      SCAM_PCT_AT_1000,
    );
  }
  return scamPctBetween(
    n,
    SCAM_PACKETS_AT_25_PCT,
    SCAM_PACKETS_FOR_CAP,
    SCAM_PCT_AT_1000,
    SCAM_PCT_CAP,
  );
}

/**
 * How many packets a successful scam consumes: min(held, SCAM_PACKETS_FOR_CAP).
 * All packets that counted toward the % are removed on success.
 */
export function scamPacketsConsumed(packetQty: number): number {
  return Math.min(
    SCAM_PACKETS_FOR_CAP,
    Math.max(0, Math.floor(packetQty)),
  );
}

/**
 * Scam take from victim **available** money (wallet / company cash /
 * world_targets.money — not invested positions outside that balance):
 * `floor(balance × scamPctFromPackets(N))`, no floor, no softcap.
 * N=0 → 0 (caller must refuse start).
 */
export function computeScamTake(
  victimBalance: number,
  packetQty: number,
): number {
  if (victimBalance <= 0) return 0;
  if (packetQty <= 0) return 0;
  const pct = scamPctFromPackets(packetQty);
  if (pct <= 0) return 0;
  return Math.min(victimBalance, Math.floor(victimBalance * pct));
}

/** Nation money added from seated company daily production (not deducted). */
export function nationDailyRechargeFromCompanyProd(
  companyDailyProductionSum: number,
): number {
  const sum = Math.max(0, Math.floor(companyDailyProductionSum));
  if (sum <= 0) return 0;
  return Math.floor(sum * NATION_DAILY_FROM_COMPANY_PROD_FRAC);
}

export function npcSalePrice(qty: number): number {
  return NPC_DATA_SALE_PRICE_PER_UNIT * qty;
}

