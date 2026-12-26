/**
 * AI Agents purchase/run economy, agent view types, and /api/ai-agents payloads.
 */

import type { HackJobView } from "./hack.js";
import type { MemoryStatus } from "./serverhub.js";
import { roundUpgradeListPrice } from "./upgrade-price.js";

/**
 * Hard roster cap per player (slot_index 1..10). Purchase cost for slot n≥2
 * is 100k×3^(n−2); buying past this cap is refused.
 */
export const AI_AGENT_MAX_OWNED = 10;
/**
 * Cost of the 2nd agent. 1st is free with app unlock; n≥2 → base × radix^(n−2)
 * → 100k, 300k, 900k, … up to slot 10 = 656.1M.
 */
export const AI_AGENT_BASE_COST = 100_000;
/** Purchase cost growth radix for n≥2 (100k × 3^(n−2)) */
export const AI_AGENT_COST_RADIX = 3;
/** Prepaid run duration bounds (game/UTC days) */
export const AI_AGENT_RUN_DAYS_MIN = 1;
export const AI_AGENT_RUN_DAYS_MAX = 30;
/** Prepaid run cost: day 1 (= 1k/day per agent) */
export const AI_AGENT_RUN_COST_DAY1 = 1_000;
/** Prepaid run cost: day 30 (= 1k × 30) */
export const AI_AGENT_RUN_COST_DAY30 = 30_000;
/**
 * Agent fail heat multiplier vs manual. Aligned to 1 — same heat rules as
 * manual hacks. Agents differ only by risk targeting and run cost.
 */
export const AI_AGENT_HEAT_SCALE = 1;

/** Actions a player can start on an agent now. Disinformation is no longer one of them. */
export const AI_AGENT_START_ACTIONS = ["steal", "scam"] as const;
export type AiAgentStartAction = (typeof AI_AGENT_START_ACTIONS)[number];

/**
 * Stored agent actions. `disinfo` stays so old history and a run that
 * was already going can still be read. New runs cannot start it.
 */
export const AI_AGENT_ACTIONS = ["steal", "scam", "disinfo"] as const;
export type AiAgentAction = (typeof AI_AGENT_ACTIONS)[number];

export const AI_AGENT_RISK_BANDS = ["easy", "mid", "hard"] as const;
export type AiAgentRiskBand = (typeof AI_AGENT_RISK_BANDS)[number];

export type AiAgentStatus = "idle" | "active";

/** Cap for per-agent objective history returned to the client. */
export const AI_AGENT_HISTORY_CAP = 50;

/** Settled objective/action entry for an AI agent (derived from hack_jobs). */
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
 * Cost of the nth owned agent (1-indexed).
 * Slot 1 = 0 (included with AI Agents unlock). Slot n≥2 = 100k × 3^(n−2).
 * Throws when n &lt; 1 or when n exceeds AI_AGENT_MAX_OWNED.
 */
export function aiAgentPurchaseCost(nth: number): number {
  const n = Math.floor(nth);
  if (n < 1) {
    throw new Error("Agent slot must be ≥ 1");
  }
  if (n === 1) return 0;
  if (n > AI_AGENT_MAX_OWNED) {
    throw new Error(
      `Agent slot ${n} exceeds max owned (${AI_AGENT_MAX_OWNED})`,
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
 * Prepaid run cost for duration days (1–30), per agent.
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
  /** Current running job for this agent, if any */
  activeJob: HackJobView | null;
  /** Scam follow-up after steal-easy when no intel existed */
  pendingScamTargetLabel: string | null;
  /**
   * Successful loot events (data packets or scam money) during the current run.
   * Drives per-agent working-viz density. Zero when idle.
   * Disinfo successes also count (preference shifts).
   */
  runLootEvents: number;
  /**
   * Recent settled objectives for this agent (newest first), capped at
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
   * When true, this agent's settled hacks send the usual hack_complete alert.
   * Default false: agent hacks stay silent unless the player turns this on.
   */
  notificationsEnabled: boolean;
}

export interface AiAgentsStatusResponse {
  installed: boolean;
  money: number;
  memory: MemoryStatus;
  agents: AiAgentView[];
  ownedCount: number;
  /** Hard roster cap (AI_AGENT_MAX_OWNED). */
  maxAgents: number;
  /** Cost to buy the next agent; null when ownedCount already equals maxAgents */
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
  action: AiAgentAction;
  /** Required for steal and scam. */
  riskBand?: AiAgentRiskBand;
  durationDays: number;
  /** Ignored. Disinformation is no longer an agent action. */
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
