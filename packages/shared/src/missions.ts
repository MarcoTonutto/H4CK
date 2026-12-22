/**
 * Missions app: daily, weekly, and secret jobs after Gambero tutorial.
 * Reward math uses live ServerHub next-upgrade list prices.
 */

import {
  axisUpgradeCost,
  memoryUpgradeCost,
  type ServerAxisId,
  type ServerAxesLevels,
} from "./serverhub.js";
import { stealLootUpgradeCost } from "./steal-loot.js";
import type { TargetKind } from "./hack-types.js";
import { AI_RISK_HARD_MIN_CHANCE, AI_RISK_MID_MIN_CHANCE } from "./ai-risk.js";

/** Store unlock for Missions (free; Gambero enables it at tutorial end). */
export const MISSIONS_PRICE = 0;

export const MISSIONS_APP_ID = "missions" as const;

/**
 * Daily reward: one quarter of the most expensive next ServerHub upgrade
 * the player can buy now (Disk, CPU, Bandwidth, Firewall, Data Yield).
 */
export const MISSIONS_DAILY_REWARD_DIVISOR = 4;

/** Weekly reward: half of that same most expensive next upgrade, rounded. */
export const MISSIONS_WEEKLY_REWARD_HALF = 0.5;

/** Secret missions appear after a random wait in this inclusive day range. */
export const MISSIONS_SECRET_WAIT_DAYS_MIN = 2;
export const MISSIONS_SECRET_WAIT_DAYS_MAX = 10;

/** Secret data reward quantity, inclusive. */
export const MISSIONS_SECRET_DATA_QTY_MIN = 10;
export const MISSIONS_SECRET_DATA_QTY_MAX = 100;

/**
 * Steal success floor for "slightly above peer" daily / weekly-multi targets.
 * Reuses the AI Agents mid-band floor (50%).
 */
export const MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE = AI_RISK_MID_MIN_CHANCE;

/**
 * Steal success floor for a strong weekly target.
 * Reuses the AI Agents hard-band floor (30%).
 */
export const MISSIONS_STRONG_MIN_CHANCE = AI_RISK_HARD_MIN_CHANCE;

/**
 * CHOICE: "multiple" weekly targets means two distinct targets.
 * Marco asked for multiple targets without a count.
 */
export const MISSIONS_WEEKLY_MULTI_COUNT = 2;

export type MissionKind = "daily" | "weekly" | "secret";
export type MissionStatus = "offered" | "completed" | "expired";
export type WeeklyMissionMode = "strong" | "multiple";
export type SecretMissionDifficulty = 1 | 2 | 3;
export type SecretPackKind = "standard" | "premium";

export type SecretStepKind =
  | "write"
  | "steal"
  | "apologize"
  | "friend"
  | "write_two";

export interface MissionTargetRef {
  kind: TargetKind;
  id: string;
  label: string;
  done: boolean;
}

export interface SecretMissionStep {
  kind: SecretStepKind;
  done: boolean;
  /** Player account id when the step names a person. */
  playerId?: string;
  playerLabel?: string;
  /** Second player for write_two. */
  playerIdB?: string;
  playerLabelB?: string;
}

export interface MissionView {
  id: string;
  kind: MissionKind;
  status: MissionStatus;
  title: string;
  brief: string;
  periodKey: string;
  rewardMoney: number;
  rewardPack: SecretPackKind | null;
  rewardDataQty: number | null;
  weeklyMode: WeeklyMissionMode | null;
  secretDifficulty: SecretMissionDifficulty | null;
  targets: MissionTargetRef[];
  steps: SecretMissionStep[];
  offeredAt: string;
  completedAt: string | null;
}

export interface MissionsStatusResponse {
  unlocked: boolean;
  daily: MissionView | null;
  weekly: MissionView | null;
  secret: MissionView | null;
  nextSecretOn: string | null;
  mostExpensiveUpgradePrice: number;
}

/**
 * Next list price for each ServerHub axis the player can still buy.
 * Data Yield is omitted at max level. Disk at level 0 is the first server.
 */
export function serverHubNextUpgradePrices(
  levels: ServerAxesLevels,
): { axis: ServerAxisId; price: number }[] {
  const out: { axis: ServerAxisId; price: number }[] = [
    { axis: "memory", price: memoryUpgradeCost(levels.memoryLevel) },
    { axis: "power", price: axisUpgradeCost(levels.powerLevel, "power") },
    { axis: "speed", price: axisUpgradeCost(levels.speedLevel, "speed") },
    {
      axis: "security",
      price: axisUpgradeCost(levels.securityLevel, "security"),
    },
  ];
  const loot = stealLootUpgradeCost(levels.lootLevel);
  if (loot != null) out.push({ axis: "loot", price: loot });
  return out;
}

/** Highest next ServerHub upgrade list price among buyable axes. */
export function mostExpensiveServerHubUpgradePrice(
  levels: ServerAxesLevels,
): number {
  const prices = serverHubNextUpgradePrices(levels);
  let max = 0;
  for (const row of prices) {
    if (row.price > max) max = row.price;
  }
  return max;
}

/** Daily Missions money: floor of one quarter of the top next upgrade. */
export function missionsDailyRewardMoney(topUpgradePrice: number): number {
  const price = Math.max(0, Math.floor(topUpgradePrice));
  return Math.floor(price / MISSIONS_DAILY_REWARD_DIVISOR);
}

/** Weekly Missions money: half of the top next upgrade, rounded. */
export function missionsWeeklyRewardMoney(topUpgradePrice: number): number {
  const price = Math.max(0, Math.floor(topUpgradePrice));
  return Math.round(price * MISSIONS_WEEKLY_REWARD_HALF);
}

/** UTC Monday (YYYY-MM-DD) of the week that contains `gameDayUtc`. */
export function missionsWeekStartUtc(gameDayUtc: string): string {
  const d = new Date(`${gameDayUtc}T00:00:00.000Z`);
  const weekday = d.getUTCDay();
  const back = weekday === 0 ? 6 : weekday - 1;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

export function secretPackForDifficulty(
  difficulty: SecretMissionDifficulty,
): SecretPackKind {
  return difficulty >= 3 ? "premium" : "standard";
}
