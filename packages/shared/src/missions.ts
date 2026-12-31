/**
 * Missions app: daily and weekly jobs after Gambero tutorial.
 * Reward math uses live ServerHub next-upgrade list prices.
 */

import {
  axisUpgradeCost,
  memoryUpgradeCost,
  type ServerAxisId,
  type ServerAxesLevels,
} from "./serverhub.js";
import { stealLootUpgradeCost } from "./steal-loot.js";
import {
  AMARKET_PREMIUM_PACK_CARDS,
  AMARKET_STANDARD_PACK_CARDS,
  type AmarketPackKind,
} from "./amarket.js";
import type { HackType, TargetKind } from "./hack-types.js";
import { formatMoney } from "./format-number.js";
import {
  BLOCK_SERVICES_COST,
  ELECTORAL_INTERFERENCE_COST,
  HIDDEN_PORT_COST,
  SABOTAGE_COST,
  SABOTAGE_PACKETS_CONSUMED,
} from "./hack.js";
import { AI_RISK_HARD_MIN_CHANCE, AI_RISK_MID_MIN_CHANCE } from "./ai-risk.js";

/** Store unlock for Missions (free; Gambero enables it at tutorial end). */
export const MISSIONS_PRICE = 0;

export const MISSIONS_APP_ID = "missions" as const;

/**
 * Reward of each daily job: one quarter of the cheapest next ServerHub upgrade
 * the player can buy now (Disk, CPU, Bandwidth, Firewall, Data Yield).
 */
export const MISSIONS_DAILY_REWARD_DIVISOR = 4;

/** Reward of each weekly job: two thirds of that same cheapest next upgrade, rounded. */
export const MISSIONS_WEEKLY_REWARD_NUMERATOR = 2;
export const MISSIONS_WEEKLY_REWARD_DENOMINATOR = 3;

/** Jobs offered in one day and in one week. */
export const MISSIONS_DAILY_COUNT = 3;
export const MISSIONS_WEEKLY_COUNT = 3;

/** Card pack granted once every job of the day, or of the week, is done. */
export const MISSIONS_DAILY_BONUS_PACK: AmarketPackKind = "standard";
export const MISSIONS_WEEKLY_BONUS_PACK: AmarketPackKind = "premium";

/**
 * Steal success floor for "slightly above peer" daily / weekly-multi targets.
 * Inclusive lower bound of the 50% to 80% window (same floor as AI Agents mid).
 */
export const MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE = AI_RISK_MID_MIN_CHANCE;

/**
 * Steal success ceiling for "slightly above peer" daily / weekly-multi targets.
 * Inclusive: rounded H4CK percent may be 80.
 */
export const MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE = 0.8;

/**
 * Steal success floor for a strong weekly target.
 * Inclusive lower bound of the 30% to 50% window (same floor as AI Agents hard).
 */
export const MISSIONS_STRONG_MIN_CHANCE = AI_RISK_HARD_MIN_CHANCE;

/**
 * Steal success ceiling for a strong weekly target.
 * Inclusive: rounded H4CK percent may be 50.
 */
export const MISSIONS_STRONG_MAX_CHANCE = MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE;

/** Weekly "multiple" jobs ask for two distinct targets. */
export const MISSIONS_WEEKLY_MULTI_COUNT = 2;

/** Hack types Missions may assign on daily / weekly jobs. Counter-hack stays out. */
export const MISSIONS_ASSIGNABLE_HACK_TYPES: readonly HackType[] = [
  "steal_data",
  "scam",
  "spy",
  "disinfo",
  "hidden_port",
  "sabotage",
  "block_services",
  "electoral_interference",
] as const;

export type MissionKind = "daily" | "weekly";
export type MissionStatus = "offered" | "completed" | "expired";
export type WeeklyMissionMode = "strong" | "multiple";

/** Daily jobs done in Mail or BigBlackMarket instead of H4CK. */
export const MISSIONS_TRADE_KINDS = [
  "mail_card",
  "mail_data",
  "buy_data",
  "buy_card",
] as const;

export type MissionTradeKind = (typeof MISSIONS_TRADE_KINDS)[number];

/** Data needed in one single Mail or one single purchase. */
export const MISSIONS_TRADE_DATA_MIN = 10;

/** Cards needed in one single Mail or one single purchase. */
export const MISSIONS_TRADE_CARDS_MIN = 1;

export type MissionTradeApp = "mail" | "bigblackmarket";

export function isMissionTradeKind(kind: unknown): kind is MissionTradeKind {
  return (MISSIONS_TRADE_KINDS as readonly unknown[]).includes(kind);
}

export function missionsTradeMinQty(kind: MissionTradeKind): number {
  return kind === "mail_data" || kind === "buy_data"
    ? MISSIONS_TRADE_DATA_MIN
    : MISSIONS_TRADE_CARDS_MIN;
}

export function missionsTradeApp(kind: MissionTradeKind): MissionTradeApp {
  return kind === "mail_card" || kind === "mail_data"
    ? "mail"
    : "bigblackmarket";
}

/** Short English line for one trade job. */
export function missionsTradeLabel(
  kind: MissionTradeKind,
  qty: number,
): string {
  if (kind === "mail_card") return "Send any card";
  if (kind === "mail_data") return `Send ${formatMoney(qty)} data or more`;
  if (kind === "buy_data") return `Buy ${formatMoney(qty)} data or more`;
  return "Buy any card";
}

/** English brief for one trade job. */
export function missionsTradeBrief(
  kind: MissionTradeKind,
  qty: number,
): string {
  if (kind === "mail_card") {
    return "Send any card to any player with Mail.";
  }
  if (kind === "mail_data") {
    return `Send at least ${formatMoney(qty)} data to any player in a single Mail.`;
  }
  if (kind === "buy_data") {
    return `Buy at least ${formatMoney(qty)} data in a single purchase on BigBlackMarket. Bounties do not count.`;
  }
  return "Buy any card on BigBlackMarket. Bounties do not count.";
}

export interface MissionTargetRef {
  kind: TargetKind;
  id: string;
  label: string;
  done: boolean;
  /** Assigned H4CK action. Missing on older rows means Steal data. */
  hackType?: HackType;
}

/** Rounded steal success percent, same rounding as the H4CK interface. */
export function missionsStealSuccessPercent(chance: number): number {
  return Math.round(Math.max(0, Math.min(1, chance)) * 100);
}

/** Daily / weekly-multi band: steal success from 50% to 80%, inclusive. */
export function isMissionsSlightlyAboveChance(chance: number): boolean {
  const pct = missionsStealSuccessPercent(chance);
  return (
    pct >= MISSIONS_SLIGHTLY_ABOVE_MIN_CHANCE * 100 &&
    pct <= MISSIONS_SLIGHTLY_ABOVE_MAX_CHANCE * 100
  );
}

/** Weekly strong band: steal success from 30% to 50%, inclusive. */
export function isMissionsStrongChance(chance: number): boolean {
  const pct = missionsStealSuccessPercent(chance);
  return (
    pct >= MISSIONS_STRONG_MIN_CHANCE * 100 &&
    pct <= MISSIONS_STRONG_MAX_CHANCE * 100
  );
}

export function missionTargetHackType(target: MissionTargetRef): HackType {
  return target.hackType ?? "steal_data";
}

/** English action name shown in Missions briefs. */
export function missionsHackTypeLabel(hackType: HackType): string {
  if (hackType === "steal_data") return "Steal data";
  if (hackType === "scam") return "Scam";
  if (hackType === "spy") return "Spy";
  if (hackType === "hidden_port") return "Hidden Port";
  if (hackType === "sabotage") return "Sabotage";
  if (hackType === "block_services") return "Block Services";
  if (hackType === "electoral_interference") return "Electoral Interference";
  if (hackType === "counter_hack") return "Counter-hack";
  return "Disinformation";
}

/**
 * Actions the player can start now on this target.
 * Steal stays available as the always-on fallback. Counter-hack is never assigned.
 */
export function missionsFeasibleHackTypes(opts: {
  targetKind: TargetKind;
  money: number;
  heldData: number;
  /** Nation Disinformation, Block Services, and Electoral Interference need FakeNewser. */
  fakeNewserInstalled?: boolean;
}): HackType[] {
  const money = Math.max(0, opts.money);
  const held = Math.max(0, Math.floor(opts.heldData));
  const out: HackType[] = ["steal_data"];
  if (held >= 1) out.push("scam");
  if (opts.targetKind === "npc" || opts.targetKind === "player") {
    out.push("spy");
  }
  if (opts.targetKind === "state" && opts.fakeNewserInstalled === true) {
    out.push("disinfo");
    if (money >= BLOCK_SERVICES_COST) out.push("block_services");
    if (money >= ELECTORAL_INTERFERENCE_COST) {
      out.push("electoral_interference");
    }
  }
  if (money >= HIDDEN_PORT_COST) out.push("hidden_port");
  if (
    opts.targetKind === "company" &&
    money >= SABOTAGE_COST &&
    held >= SABOTAGE_PACKETS_CONSUMED
  ) {
    out.push("sabotage");
  }
  return out;
}

/** The single action of a daily trade job. */
export interface MissionTradeStep {
  kind: MissionTradeKind;
  done: boolean;
  /** Least data or cards in one single action. */
  qty?: number;
}

export interface MissionView {
  id: string;
  kind: MissionKind;
  /** Position inside the day or week, starting at 1. */
  slot: number;
  status: MissionStatus;
  title: string;
  brief: string;
  periodKey: string;
  rewardMoney: number;
  weeklyMode: WeeklyMissionMode | null;
  targets: MissionTargetRef[];
  steps: MissionTradeStep[];
  offeredAt: string;
  completedAt: string | null;
}

/** Card pack for finishing every job of one day or one week. */
export interface MissionBonusView {
  pack: AmarketPackKind;
  cards: number;
  completed: number;
  required: number;
  granted: boolean;
}

export interface MissionsStatusResponse {
  unlocked: boolean;
  dailyMissions: MissionView[];
  weeklyMissions: MissionView[];
  dailyBonus: MissionBonusView | null;
  weeklyBonus: MissionBonusView | null;
  cheapestUpgradePrice: number;
}

export function missionsCount(kind: MissionKind): number {
  return kind === "daily" ? MISSIONS_DAILY_COUNT : MISSIONS_WEEKLY_COUNT;
}

export function missionsBonusPack(kind: MissionKind): AmarketPackKind {
  return kind === "daily"
    ? MISSIONS_DAILY_BONUS_PACK
    : MISSIONS_WEEKLY_BONUS_PACK;
}

export function missionsPackCards(pack: AmarketPackKind): number {
  return pack === "premium"
    ? AMARKET_PREMIUM_PACK_CARDS
    : AMARKET_STANDARD_PACK_CARDS;
}

export function missionsPackLabel(pack: AmarketPackKind): string {
  return pack === "premium" ? "Premium pack" : "Standard pack";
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

/** Lowest next ServerHub upgrade list price among buyable axes. */
export function cheapestServerHubUpgradePrice(
  levels: ServerAxesLevels,
): number {
  const prices = serverHubNextUpgradePrices(levels);
  let min = Number.POSITIVE_INFINITY;
  for (const row of prices) {
    if (row.price < min) min = row.price;
  }
  return Number.isFinite(min) ? min : 0;
}

/** Daily Missions money: floor of one quarter of the cheapest next upgrade. */
export function missionsDailyRewardMoney(cheapestUpgradePrice: number): number {
  const price = Math.max(0, Math.floor(cheapestUpgradePrice));
  return Math.floor(price / MISSIONS_DAILY_REWARD_DIVISOR);
}

/** Weekly Missions money: two thirds of the cheapest next upgrade, rounded. */
export function missionsWeeklyRewardMoney(cheapestUpgradePrice: number): number {
  const price = Math.max(0, Math.floor(cheapestUpgradePrice));
  return Math.round(
    (price * MISSIONS_WEEKLY_REWARD_NUMERATOR) /
      MISSIONS_WEEKLY_REWARD_DENOMINATOR,
  );
}

/** UTC Monday (YYYY-MM-DD) of the week that contains `gameDayUtc`. */
export function missionsWeekStartUtc(gameDayUtc: string): string {
  const d = new Date(`${gameDayUtc}T00:00:00.000Z`);
  const weekday = d.getUTCDay();
  const back = weekday === 0 ? 6 : weekday - 1;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}
