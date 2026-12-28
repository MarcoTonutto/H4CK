/**
 * AIHelpers: fixed-target helper agents, separate from DataCrawlers.
 * Store unlock, purchase curve, run cost, pause, and the two upgrades.
 */

import type { HackJobView } from "./hack.js";
import type { HackType, TargetKind } from "./hack-types.js";
import type { MemoryStatus } from "./serverhub.js";
import {
  CRAWLER_DATA_YIELD_MAX_LEVEL,
  CRAWLER_DATA_YIELD_START_LEVEL,
  crawlerDataYieldUpgradeCost,
  crawlerStealQtyMaxForLevel,
  crawlerStealQtyMinForLevel,
} from "./ai-agents.js";
import { isFakeNewserHackType } from "./fakenewser.js";

/** OS app id for AIHelpers. */
export const AI_HELPERS_APP_ID = "aihelpers" as const;

/** Store unlock. Marco 2026-12-26. */
export const AI_HELPERS_PRICE = 1_000_000;

/** Hard roster cap per player. Separate from the DataCrawlers cap of 10. */
export const AI_HELPER_MAX_OWNED = 10;

/** Purchase curve confirmed by Marco on 2026-12-28. First helper is free. */
export const AI_HELPER_SECOND_PURCHASE_COST = 1_000_000;
export const AI_HELPER_PURCHASE_MULTIPLIER = 5;

/** Prepaid run duration bounds, same as DataCrawlers. */
export const AI_HELPER_RUN_DAYS_MIN = 1;
export const AI_HELPER_RUN_DAYS_MAX = 30;
/** Prepaid run cost per day. */
export const AI_HELPER_RUN_COST_PER_DAY = 100_000;

/** A new helper starts at Data Yield level 1, same as a crawler. */
export const HELPER_DATA_YIELD_START_LEVEL = CRAWLER_DATA_YIELD_START_LEVEL;
export const HELPER_DATA_YIELD_MAX_LEVEL = CRAWLER_DATA_YIELD_MAX_LEVEL;

/** Pause upgrade starts at 0: four hours between attacks. */
export const HELPER_PAUSE_START_LEVEL = 0;
/** Six passages take the pause from 4 hours down to 1 hour. */
export const HELPER_PAUSE_MAX_LEVEL = 6;
export const HELPER_PAUSE_START_MS = 4 * 60 * 60 * 1000;
export const HELPER_PAUSE_STEP_MS = 30 * 60 * 1000;
export const HELPER_PAUSE_MIN_MS = 1 * 60 * 60 * 1000;
/** Pause upgrade prices confirmed by Marco on 2026-12-28. */
export const HELPER_PAUSE_FIRST_UPGRADE_COST = 3_000_000;
export const HELPER_PAUSE_UPGRADE_MULTIPLIER = 3;

/**
 * Hacks an AIHelpers agent may run. Hidden Port is not on this list.
 * Target fit still follows the existing H4CK and FakeNewser gates.
 */
export const AI_HELPER_HACK_TYPES = [
  "steal_data",
  "scam",
  "spy",
  "sabotage",
  "counter_hack",
  "disinfo",
  "block_services",
  "electoral_interference",
] as const;

export type AiHelperHackType = (typeof AI_HELPER_HACK_TYPES)[number];

export function isAiHelperHackType(
  hackType: string,
): hackType is AiHelperHackType {
  return (AI_HELPER_HACK_TYPES as readonly string[]).includes(hackType);
}

export function aiHelperHackNeedsFakeNewser(hackType: HackType): boolean {
  return isFakeNewserHackType(hackType);
}

export function aiHelperHackFitsTarget(
  hackType: AiHelperHackType,
  targetKind: TargetKind,
  opts?: { ownCompany?: boolean; self?: boolean },
): boolean {
  if (hackType === "steal_data" || hackType === "scam") {
    if (opts?.self) return false;
    if (opts?.ownCompany) return false;
    return true;
  }
  if (hackType === "spy") {
    return targetKind === "npc" || targetKind === "player";
  }
  if (hackType === "sabotage") {
    return targetKind === "company" && !opts?.ownCompany;
  }
  if (hackType === "counter_hack") {
    if (targetKind === "player") return true;
    return targetKind === "company" && Boolean(opts?.ownCompany);
  }
  if (
    hackType === "disinfo" ||
    hackType === "block_services" ||
    hackType === "electoral_interference"
  ) {
    return targetKind === "state";
  }
  return false;
}

export function aiHelperPurchaseCost(nth: number): number {
  const n = Math.floor(nth);
  if (n < 1) {
    throw new Error("Helper slot must be ≥ 1");
  }
  if (n > AI_HELPER_MAX_OWNED) {
    throw new Error(
      `Helper slot ${n} exceeds max owned (${AI_HELPER_MAX_OWNED})`,
    );
  }
  if (n === 1) return 0;
  // Marco confirmed exact prices, so the DataCrawlers rounding does not apply.
  return (
    AI_HELPER_SECOND_PURCHASE_COST * AI_HELPER_PURCHASE_MULTIPLIER ** (n - 2)
  );
}

export function aiHelperNextPurchaseCost(ownedCount: number): number | null {
  const next = Math.floor(ownedCount) + 1;
  if (next < 1 || next > AI_HELPER_MAX_OWNED) return null;
  return aiHelperPurchaseCost(next);
}

export function aiHelperRunCost(days: number): number {
  const d = Math.floor(days);
  if (d < AI_HELPER_RUN_DAYS_MIN || d > AI_HELPER_RUN_DAYS_MAX) {
    throw new Error(
      `Run duration must be ${AI_HELPER_RUN_DAYS_MIN}..${AI_HELPER_RUN_DAYS_MAX} days`,
    );
  }
  return AI_HELPER_RUN_COST_PER_DAY * d;
}

export function clampHelperDataYieldLevel(level: number): number {
  if (!Number.isFinite(level)) return HELPER_DATA_YIELD_START_LEVEL;
  return Math.max(
    HELPER_DATA_YIELD_START_LEVEL,
    Math.min(HELPER_DATA_YIELD_MAX_LEVEL, Math.floor(level)),
  );
}

export function helperDataYieldUpgradeCost(
  currentLevel: number,
): number | null {
  return crawlerDataYieldUpgradeCost(clampHelperDataYieldLevel(currentLevel));
}

export function helperStealQtyMinForLevel(level: number): number {
  return crawlerStealQtyMinForLevel(clampHelperDataYieldLevel(level));
}

export function helperStealQtyMaxForLevel(level: number): number {
  return crawlerStealQtyMaxForLevel(clampHelperDataYieldLevel(level));
}

export function clampHelperPauseLevel(level: number): number {
  if (!Number.isFinite(level)) return HELPER_PAUSE_START_LEVEL;
  return Math.max(
    HELPER_PAUSE_START_LEVEL,
    Math.min(HELPER_PAUSE_MAX_LEVEL, Math.floor(level)),
  );
}

/** Pause after an attack ends, in milliseconds. */
export function helperPauseMs(level: number): number {
  const lv = clampHelperPauseLevel(level);
  return Math.max(
    HELPER_PAUSE_MIN_MS,
    HELPER_PAUSE_START_MS - lv * HELPER_PAUSE_STEP_MS,
  );
}

/**
 * First pause passage costs 3 000 000. Each later passage costs three times
 * the previous one, without rounding.
 */
export function helperPauseUpgradeCost(currentLevel: number): number | null {
  const lv = clampHelperPauseLevel(currentLevel);
  if (lv >= HELPER_PAUSE_MAX_LEVEL) return null;
  return (
    HELPER_PAUSE_FIRST_UPGRADE_COST * HELPER_PAUSE_UPGRADE_MULTIPLIER ** lv
  );
}

export type AiHelperStatus = "idle" | "active";

export interface AiHelperView {
  id: string;
  slotIndex: number;
  status: AiHelperStatus;
  hackType: AiHelperHackType | null;
  targetKind: TargetKind | null;
  targetId: string | null;
  targetLabel: string | null;
  packetQty: number | null;
  disinfoSectorId: string | null;
  disinfoDirection: "up" | "down" | null;
  durationDays: number | null;
  prepaidCost: number | null;
  runStartedAt: string | null;
  runEndsAt: string | null;
  nextAttackAt: string | null;
  lastSkipReason: string | null;
  stopReason: string | null;
  activeJob: HackJobView | null;
  dataYieldLevel: number;
  stealQtyMin: number;
  stealQtyMax: number;
  nextDataYieldCost: number | null;
  nextDataYieldCostNow: number | null;
  pauseLevel: number;
  pauseMs: number;
  nextPauseCost: number | null;
  nextPauseCostNow: number | null;
}

export interface AiHelpersStatusResponse {
  installed: boolean;
  money: number;
  memory: MemoryStatus;
  hasServer: boolean;
  h4ckInstalled: boolean;
  fakeNewserInstalled: boolean;
  helpers: AiHelperView[];
  ownedCount: number;
  maxHelpers: number;
  nextHelperCost: number | null;
  constants: {
    maxHelpers: number;
    runDaysMin: number;
    runDaysMax: number;
    runCostPerDay: number;
    purchaseCosts: number[];
    dataYieldStartLevel: number;
    dataYieldMaxLevel: number;
    pauseStartLevel: number;
    pauseMaxLevel: number;
    pauseStartMs: number;
    pauseMinMs: number;
    pauseStepMs: number;
  };
  gameDayUtc: string;
  policeLocked: boolean;
}

export interface ConfigureAiHelperRequest {
  helperId: string;
  hackType: AiHelperHackType;
  targetKind: TargetKind;
  targetId: string;
  packetQty?: number;
  sectorId?: string;
  direction?: "up" | "down";
}

export interface ActivateAiHelperRequest {
  helperId: string;
  durationDays: number;
}

export interface StopAiHelperRequest {
  helperId: string;
}

export interface UpgradeAiHelperRequest {
  helperId: string;
}
