/**
 * DataCrawlers purchase/run economy, crawler view types, and /api/ai-agents payloads.
 * Internal app id stays `aiagents`. Player-facing name is DataCrawlers.
 */

import type { HackJobView } from "./hack.js";
import type { MemoryStatus } from "./serverhub.js";
import {
  STEAL_LOOT_MAX_LEVEL,
  stealLootUpgradeCost,
  stealQtyMaxForLevel,
  stealQtyMinForLevel,
} from "./steal-loot.js";
import { roundUpgradeListPrice } from "./upgrade-price.js";

/**
 * Hard roster cap per player (slot_index 1..10). Purchase cost for slot n≥2
 * is 100k×3^(n−2); buying past this cap is refused.
 */
export const AI_AGENT_MAX_OWNED = 10;
/**
 * Cost of the 2nd crawler. 1st is free with app unlock; n≥2 → base × radix^(n−2)
 * → 100k, 300k, 900k, … up to slot 10 = 656.1M.
 */
export const AI_AGENT_BASE_COST = 100_000;
/** Purchase cost growth radix for n≥2 (100k × 3^(n−2)) */
export const AI_AGENT_COST_RADIX = 3;
/** Prepaid run duration bounds (game/UTC days) */
export const AI_AGENT_RUN_DAYS_MIN = 1;
export const AI_AGENT_RUN_DAYS_MAX = 30;
/** Prepaid run cost: day 1 (= 1k/day per crawler) */
export const AI_AGENT_RUN_COST_DAY1 = 1_000;
/** Prepaid run cost: day 30 (= 1k × 30) */
export const AI_AGENT_RUN_COST_DAY30 = 30_000;
/**
 * Crawler fail heat multiplier vs manual. Aligned to 1 — same heat rules as
 * manual hacks. Crawlers differ by prepaid run cost and per-crawler Data Yield.
 */
export const AI_AGENT_HEAT_SCALE = 1;

/** A newly bought crawler starts at Data Yield level 1, not ServerHub level 0. */
export const CRAWLER_DATA_YIELD_START_LEVEL = 1;
/** Same hard cap as ServerHub Data Yield. */
export const CRAWLER_DATA_YIELD_MAX_LEVEL = STEAL_LOOT_MAX_LEVEL;

/** Actions a player can start on a crawler now. Steal only, easy band. */
export const AI_AGENT_START_ACTIONS = ["steal"] as const;
export type AiAgentStartAction = (typeof AI_AGENT_START_ACTIONS)[number];

/**
 * Stored crawler actions. `scam` and `disinfo` stay so old history and a
 * job that was already going can still be read. New runs cannot start them.
 */
export const AI_AGENT_ACTIONS = ["steal", "scam", "disinfo"] as const;
export type AiAgentAction = (typeof AI_AGENT_ACTIONS)[number];

export const AI_AGENT_RISK_BANDS = ["easy", "mid", "hard"] as const;
export type AiAgentRiskBand = (typeof AI_AGENT_RISK_BANDS)[number];

/** New crawler runs always use this band. */
export const CRAWLER_RUN_RISK_BAND: AiAgentRiskBand = "easy";
/** New crawler runs always use this action. */
export const CRAWLER_RUN_ACTION: AiAgentStartAction = "steal";

export type AiAgentStatus = "idle" | "active";

/** Cap for per-crawler objective history returned to the client. */
export const AI_AGENT_HISTORY_CAP = 50;

/** Settled objective/action entry for a crawler (derived from hack_jobs). */
export interface AiAgentHistoryEntry {
  id: string;
  action: AiAgentAction;
  targetLabel: string;
  /** ISO timestamp when the objective settled */
  at: string;
  /** True when the job succeeded with loot / shift */
  ok: boolean;
  /** Short English outcome line when available */
  outcome: string | null;
}

/**
 * Cost of the nth owned crawler (1-indexed).
 * Slot 1 = 0 (included with DataCrawlers unlock). Slot n≥2 = 100k × 3^(n−2).
 * Throws when n < 1 or when n exceeds AI_AGENT_MAX_OWNED.
 */
export function aiAgentPurchaseCost(nth: number): number {
  const n = Math.floor(nth);
  if (n < 1) {
    throw new Error("Crawler slot must be ≥ 1");
  }
  if (n === 1) return 0;
  if (n > AI_AGENT_MAX_OWNED) {
    throw new Error(
      `Crawler slot ${n} exceeds max owned (${AI_AGENT_MAX_OWNED})`,
    );
  }
  return roundUpgradeListPrice(
    Math.floor(AI_AGENT_BASE_COST * AI_AGENT_COST_RADIX ** (n - 2)),
  );
}

/** Next buy price, or null when the roster is already at AI_AGENT_MAX_OWNED. */
export function aiAgentNextPurchaseCost(ownedCount: number): number | null {
  const next = Math.floor(ownedCount) + 1;
  if (next < 1 || next > AI_AGENT_MAX_OWNED) return null;
  return aiAgentPurchaseCost(next);
}

/**
 * Prepaid run cost for duration days (1–30), per crawler.
 * Linear ~1000/day: day1 = 1k, day30 = 30k.
 */
export function aiAgentRunCost(days: number): number {
  const d = Math.floor(days);
  if (d < AI_AGENT_RUN_DAYS_MIN || d > AI_AGENT_RUN_DAYS_MAX) {
    throw new Error(
      `Run duration must be ${AI_AGENT_RUN_DAYS_MIN}..${AI_AGENT_RUN_DAYS_MAX} days`,
    );
  }
  if (d === 1) return AI_AGENT_RUN_COST_DAY1;
  if (d === AI_AGENT_RUN_DAYS_MAX) return AI_AGENT_RUN_COST_DAY30;
  const step =
    (AI_AGENT_RUN_COST_DAY30 - AI_AGENT_RUN_COST_DAY1) /
    (AI_AGENT_RUN_DAYS_MAX - 1);
  return Math.round(AI_AGENT_RUN_COST_DAY1 + (d - 1) * step);
}

/** Clamp a crawler Data Yield level to 1…{@link CRAWLER_DATA_YIELD_MAX_LEVEL}. */
export function clampCrawlerDataYieldLevel(level: number): number {
  if (!Number.isFinite(level)) return CRAWLER_DATA_YIELD_START_LEVEL;
  return Math.max(
    CRAWLER_DATA_YIELD_START_LEVEL,
    Math.min(CRAWLER_DATA_YIELD_MAX_LEVEL, Math.floor(level)),
  );
}

/**
 * List price to raise one crawler Data Yield from `currentLevel` → currentLevel+1.
 * Half of the ServerHub Data Yield list price for that same passage, then the
 * same list rounding used for other upgrades. Returns null at the hard max.
 */
export function crawlerDataYieldUpgradeCost(
  currentLevel: number,
): number | null {
  const lv = clampCrawlerDataYieldLevel(currentLevel);
  if (lv >= CRAWLER_DATA_YIELD_MAX_LEVEL) return null;
  const serverList = stealLootUpgradeCost(lv);
  if (serverList == null) return null;
  return roundUpgradeListPrice(serverList / 2);
}

/** Steal qty minimum for a crawler at Data Yield level k. */
export function crawlerStealQtyMinForLevel(level: number): number {
  return stealQtyMinForLevel(clampCrawlerDataYieldLevel(level));
}

/** Steal qty maximum for a crawler at Data Yield level k. */
export function crawlerStealQtyMaxForLevel(level: number): number {
  return stealQtyMaxForLevel(clampCrawlerDataYieldLevel(level));
}

export interface AiAgentView {
  id: string;
  slotIndex: number;
  status: AiAgentStatus;
  action: AiAgentAction | null;
  riskBand: AiAgentRiskBand | null;
  durationDays: number | null;
  prepaidCost: number | null;
  runStartedAt: string | null;
  runEndsAt: string | null;
  stopReason: string | null;
  /** Current running job for this crawler, if any */
  activeJob: HackJobView | null;
  /** Scam follow-up after steal-easy when no intel existed */
  pendingScamTargetLabel: string | null;
  /**
   * Successful loot events (data packets or scam money) during the current run.
   * Drives per-crawler working-viz density. Zero when idle.
   * Disinfo successes also count (preference shifts).
   */
  runLootEvents: number;
  /**
   * Recent settled objectives for this crawler (newest first), capped at
   * AI_AGENT_HISTORY_CAP. Derived from completed hack_jobs.
   */
  history: AiAgentHistoryEntry[];
  /** Fixed disinfo target nation (action=disinfo) */
  disinfoNationId?: string | null;
  /** Fixed disinfo product sector (action=disinfo) */
  disinfoSectorId?: string | null;
  /** Fixed disinfo direction (action=disinfo) */
  disinfoDirection?: "up" | "down" | null;
  /**
   * When true, this crawler's settled hacks send the usual hack_complete alert.
   * Default false: crawler hacks stay silent unless the player turns this on.
   */
  notificationsEnabled: boolean;
  /** Per-crawler Data Yield level (1…20). Does not read ServerHub Data Yield. */
  dataYieldLevel: number;
  stealQtyMin: number;
  stealQtyMax: number;
  /** List price of the next Data Yield upgrade; null at max. */
  nextDataYieldCost: number | null;
  /** Price after Accountant and Hub Subsidy; null at max. */
  nextDataYieldCostNow: number | null;
}

export interface AiAgentsStatusResponse {
  installed: boolean;
  money: number;
  memory: MemoryStatus;
  /** Crawler runs need a server. Buying and upgrading a crawler do not. */
  hasServer: boolean;
  agents: AiAgentView[];
  ownedCount: number;
  /** Hard roster cap (AI_AGENT_MAX_OWNED). */
  maxAgents: number;
  /** Cost to buy the next crawler; null when ownedCount already equals maxAgents */
  nextAgentCost: number | null;
  constants: {
    /** Same as maxAgents — hard roster cap */
    maxAgents: number;
    heatScale: number;
    runDaysMin: number;
    runDaysMax: number;
    runCostDay1: number;
    runCostDay30: number;
    costRadix: number;
    /** Preview costs for slots 1..maxAgents (slot 1 = 0) */
    purchaseCosts: number[];
    dataYieldStartLevel: number;
    dataYieldMaxLevel: number;
  };
  gameDayUtc: string;
  policeLocked: boolean;
}

export interface BuyAiAgentRequest {
  /** Ignored — server assigns next slot */
  confirm?: boolean;
}

export interface ActivateAiAgentRequest {
  agentId: string;
  durationDays: number;
  /** Ignored. Crawlers always steal. */
  action?: AiAgentAction;
  /** Ignored. Crawlers always use the easy band. */
  riskBand?: AiAgentRiskBand;
  nationId?: string;
  sectorId?: string;
  direction?: "up" | "down";
}

export interface StopAiAgentRequest {
  agentId: string;
}

export interface SetAiAgentNotificationsRequest {
  agentId: string;
  enabled: boolean;
}

export interface UpgradeAiAgentDataYieldRequest {
  agentId: string;
}
