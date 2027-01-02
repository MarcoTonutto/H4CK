/**
 * Virus, Mail, and Antivirus: Store prices, craft times, siphon effects,
 * camouflage, scan, and API types. Numbers confirmed by Marco.
 */

import {
  axisUpgradeCost,
  memoryUpgradeCost,
  type ServerAxesLevels,
} from "./serverhub.js";
import {
  STEAL_LOOT_MAX_LEVEL,
  stealLootUpgradeCost,
} from "./steal-loot.js";
import { CHAT_MESSAGE_MAX } from "./userfaces.js";
import type { TargetKind } from "./hack-types.js";
import type { AmarketPackKind } from "./amarket.js";

export const MAIL_APP_ID = "mail" as const;
export const VIRUS_APP_ID = "virus" as const;
export const ANTIVIRUS_APP_ID = "antivirus" as const;

/** Store unlock: Mail is free, like MoneyBank. */
export const MAIL_PRICE = 0;
/** Store unlock: Virus. */
export const VIRUS_PRICE = 420_000;
/** Store unlock: Antivirus. */
export const ANTIVIRUS_PRICE = 123_000;

export const VIRUS_CREATE_DATA_COST = 5_000;
export const VIRUS_CAMOUFLAGE_COST = 100_000;
export const VIRUS_CAMOUFLAGE_MS = 4 * 60 * 60 * 1000;

export const VIRUS_MONEY_STEAL_FRACTION = 0.05;
export const VIRUS_DATA_STEAL_MIN = 10;
export const VIRUS_DATA_STEAL_MAX = 100;
export const VIRUS_HACK_DURATION_MULT = 1.1;
export const VIRUS_HACK_SUCCESS_DELTA_PP = 0.05;
export const VIRUS_STEAL_LOOT_KEEP = 0.95;
/** Cash Siphon and Data Siphon fire once in each 3 hour window on the game clock. */
export const VIRUS_SIPHON_INTERVAL_MS = 3 * 60 * 60 * 1000;

export const ANTIVIRUS_SCAN_BASE_MS = 24 * 60 * 60 * 1000;
export const ANTIVIRUS_SCAN_PER_VIRUS_MS = 12 * 60 * 60 * 1000;

/** Mail body uses the same length cap as UserFaces chat. */
export const MAIL_BODY_MAX = CHAT_MESSAGE_MAX;
/** Mail title uses the same existing cap as other Mail text. */
export const MAIL_TITLE_MAX = MAIL_BODY_MAX;

export const VIRUS_TYPE_IDS = [
  "cash_siphon",
  "data_siphon",
  "slow_hack",
  "dull_hack",
  "thin_loot",
] as const;

export type VirusTypeId = (typeof VIRUS_TYPE_IDS)[number];

export const VIRUS_TYPE_NAMES: Record<VirusTypeId, string> = {
  cash_siphon: "Cash Siphon",
  data_siphon: "Data Siphon",
  slow_hack: "Slow Hack",
  dull_hack: "Dull Hack",
  thin_loot: "Thin Loot",
};

export const VIRUS_TYPE_BLURBS: Record<VirusTypeId, string> = {
  cash_siphon: "Every 3 hours steals 5% of the infected player's money.",
  data_siphon:
    "Every 3 hours copies data from the infected player, like a steal. Their packets stay.",
  slow_hack: "Hacks launched by the infected player take 10% longer.",
  dull_hack:
    "Hacks launched by the infected player lose 5 percentage points of success.",
  thin_loot: "Data the infected player steals is reduced by 5%.",
};

/** USB stick colors chosen by Marco for each virus type. */
export const VIRUS_TYPE_COLORS: Record<VirusTypeId, string> = {
  cash_siphon: "#d4af37",
  data_siphon: "#3cbf6a",
  slow_hack: "#3d8fd6",
  dull_hack: "#9aa3ad",
  thin_loot: "#e08a3c",
};

const DAY_MS = 24 * 60 * 60 * 1000;

export const VIRUS_CREATE_MS: Record<VirusTypeId, number> = {
  cash_siphon: 15 * DAY_MS,
  data_siphon: 3 * DAY_MS,
  slow_hack: 9 * DAY_MS,
  dull_hack: 12 * DAY_MS,
  thin_loot: 6 * DAY_MS,
};

export function virusCreateDays(virusType: VirusTypeId): number {
  return VIRUS_CREATE_MS[virusType] / DAY_MS;
}

export function isVirusTypeId(value: string): value is VirusTypeId {
  return (VIRUS_TYPE_IDS as readonly string[]).includes(value);
}

export type VirusDisguiseKind =
  | "card"
  | "data"
  | "card_and_data"
  | "pack"
  | "component"
  | "special";

export type VirusItemStatus =
  | "crafting"
  | "ready"
  | "camouflaging"
  | "camouflaged"
  | "listed_amarket"
  | "listed_market"
  | "in_mail"
  | "consumed"
  | "showcased";

export interface VirusHackMods {
  durationMult: number;
  successDelta: number;
}

export const VIRUS_HACK_MODS_NONE: VirusHackMods = {
  durationMult: 1,
  successDelta: 0,
};

/** Stack duration and success hits from every active virus of those types. */
export function virusHackModsFromCounts(counts: {
  slowHack: number;
  dullHack: number;
}): VirusHackMods {
  const slow = Math.max(0, Math.floor(counts.slowHack));
  const dull = Math.max(0, Math.floor(counts.dullHack));
  return {
    durationMult: Math.pow(VIRUS_HACK_DURATION_MULT, slow),
    successDelta: -(VIRUS_HACK_SUCCESS_DELTA_PP * dull),
  };
}

export function applyVirusHackMods(
  base: { successChance: number; durationMs: number },
  mods: VirusHackMods | null | undefined,
): { successChance: number; durationMs: number } {
  if (!mods) return base;
  const durationMs = Math.max(
    1_000,
    Math.round(base.durationMs * mods.durationMult),
  );
  const successChance = Math.max(
    0,
    Math.min(1, base.successChance + mods.successDelta),
  );
  return {
    successChance: Math.round(successChance * 1000) / 1000,
    durationMs,
  };
}

/** Keep 95% of stolen qty per Thin Loot virus; floor, never below 0. */
export function applyVirusStealLootQty(
  qty: number,
  thinLootCount: number,
): number {
  let next = Math.max(0, Math.floor(qty));
  const n = Math.max(0, Math.floor(thinLootCount));
  for (let i = 0; i < n; i++) {
    next = Math.floor(next * VIRUS_STEAL_LOOT_KEEP);
  }
  return next;
}

export function virusMoneyStealAmount(balance: number): number {
  const money = Math.max(0, Math.floor(balance));
  return Math.floor(money * VIRUS_MONEY_STEAL_FRACTION);
}

export function rollVirusDataStealQty(
  random: () => number = Math.random,
): number {
  const span = VIRUS_DATA_STEAL_MAX - VIRUS_DATA_STEAL_MIN + 1;
  return VIRUS_DATA_STEAL_MIN + Math.floor(random() * span);
}

/**
 * Lowest next-upgrade list price among Disk, CPU, Bandwidth, Firewall,
 * and Data Yield that the player can buy now. Null if none is available.
 */
export function cheapestAvailableServerHubUpgrade(
  hasServer: boolean,
  levels: ServerAxesLevels,
): number | null {
  const costs: number[] = [];
  costs.push(memoryUpgradeCost(hasServer ? levels.memoryLevel : 0));
  if (hasServer) {
    costs.push(axisUpgradeCost(levels.powerLevel, "power"));
    costs.push(axisUpgradeCost(levels.speedLevel, "speed"));
    costs.push(axisUpgradeCost(levels.securityLevel, "security"));
    if (levels.lootLevel < STEAL_LOOT_MAX_LEVEL) {
      const loot = stealLootUpgradeCost(levels.lootLevel);
      if (loot != null) costs.push(loot);
    }
  }
  if (costs.length === 0) return null;
  return Math.min(...costs);
}

/** Scan costs half of the cheapest available ServerHub upgrade, floored. */
export function antivirusScanCost(
  hasServer: boolean,
  levels: ServerAxesLevels,
): number | null {
  const cheapest = cheapestAvailableServerHubUpgrade(hasServer, levels);
  if (cheapest == null) return null;
  return Math.floor(cheapest / 2);
}

/** Removing one virus costs the same as a scan. */
export function antivirusRemoveCost(
  hasServer: boolean,
  levels: ServerAxesLevels,
): number | null {
  return antivirusScanCost(hasServer, levels);
}

/**
 * Start of the current 3 hour siphon window on the shared UTC game clock.
 * Windows begin at 00:00, 03:00, 06:00, 09:00, 12:00, 15:00, 18:00, and 21:00.
 */
export function virusSiphonSlotUtc(now: Date = new Date()): string {
  const slotStartMs =
    Math.floor(now.getTime() / VIRUS_SIPHON_INTERVAL_MS) *
    VIRUS_SIPHON_INTERVAL_MS;
  return new Date(slotStartMs).toISOString();
}

export function antivirusScanDurationMs(virusCount: number): number {
  const n = Math.max(0, Math.floor(virusCount));
  return ANTIVIRUS_SCAN_BASE_MS + n * ANTIVIRUS_SCAN_PER_VIRUS_MS;
}

export interface VirusItemView {
  id: string;
  virusType: VirusTypeId;
  name: string;
  status: VirusItemStatus;
  creatorAccountId: string;
  ownerAccountId: string;
  /** True when the viewer is the creator (only they see a camouflaged virus). */
  youAreCreator: boolean;
  camouflaged: boolean;
  disguiseKind: VirusDisguiseKind | null;
  disguiseCardId: string | null;
  disguiseCardName: string | null;
  disguiseDataQty: number;
  /** Subject kind of the chosen data, for the camouflage mutation art. */
  disguiseSubjectKind: string | null;
  craftStartedAt: string | null;
  craftEndsAt: string | null;
  camouflageStartedAt: string | null;
  camouflageEndsAt: string | null;
  createdAt: string;
  /** True when the owner locked this virus from BigBlackMarket inventory. */
  locked?: boolean;
}

export interface VirusInfectionView {
  id: string;
  virusType: VirusTypeId;
  name: string;
  victimAccountId: string;
  victimNick: string;
  infectedAt: string;
}

/** One free-data row the player can spend to create a virus. */
export interface VirusCraftDataChoice {
  subjectKind: TargetKind;
  subjectId: string;
  qty: number;
}

export interface VirusCraftDataRow {
  subjectKind: TargetKind;
  subjectId: string;
  subjectLabel: string;
  qty: number;
}

export interface VirusStatusResponse {
  installed: boolean;
  money: number;
  dataHeld: number;
  createDataCost: number;
  /** Free data grouped by target, same usable rules as virus creation. */
  craftData: VirusCraftDataRow[];
  camouflageCost: number;
  camouflageCostNow: number;
  types: Array<{
    id: VirusTypeId;
    name: string;
    blurb: string;
    createMs: number;
    createDays: number;
  }>;
  inventory: VirusItemView[];
  crafting: VirusItemView[];
  outgoingInfections: VirusInfectionView[];
  cards: Array<{ cardId: string; name: string; availableQty: number }>;
  packs: Array<{ id: string; name: string }>;
  components: Array<{ id: string; name: string }>;
  specials: Array<{ id: string; name: string }>;
  packets: Array<{
    id: string;
    subjectLabel: string;
    qty: number;
  }>;
  /** Camouflager-only: infected groups this player still holds. */
  infectedObjects: Array<{
    kind: "data" | "card" | "pack" | "component" | "special";
    label: string;
    qty: number;
  }>;
  accountantDiscount: boolean;
  gameDayUtc: string;
}

export interface MailAttachmentView {
  money: number;
  dataQty: number;
  dataLabel: string | null;
  cardId: string | null;
  cardName: string | null;
  cardQty: number;
  packId: string | null;
  packName: string | null;
  componentId: string | null;
  componentName: string | null;
  specialId: string | null;
  specialName: string | null;
  /** Visible virus only. Camouflaged viruses omit this for the recipient. */
  virusId: string | null;
  virusName: string | null;
  virusVisible: boolean;
  /** Sent only to the sender of a camouflaged object. */
  hasVirus?: boolean;
}

export interface MailMessageView {
  id: string;
  fromAccountId: string;
  fromNick: string;
  toAccountId: string;
  toNick: string;
  title: string;
  body: string;
  attachment: MailAttachmentView;
  createdAt: string;
  readAt: string | null;
  attachmentsDownloadedAt: string | null;
  attachmentsPending: boolean;
  mine: boolean;
}

export interface MailStatusResponse {
  installed: boolean;
  money: number;
  inbox: MailMessageView[];
  sent: MailMessageView[];
  unreadCount: number;
  packets: Array<{
    subjectKind: TargetKind;
    subjectId: string;
    subjectLabel: string;
    qty: number;
    packetId?: string;
    infected?: boolean;
  }>;
  cards: Array<{
    cardId: string;
    name: string;
    availableQty: number;
    infected?: boolean;
    groupId?: string;
  }>;
  viruses: VirusItemView[];
  packs: Array<{
    id: string;
    kind: AmarketPackKind;
    name: string;
    infected?: boolean;
  }>;
  components: Array<{ id: string; name: string; infected?: boolean }>;
  specials: Array<{ id: string; name: string; infected?: boolean }>;
  gamberoMission: {
    active: boolean;
    mailInstalled: boolean;
    cardSent: boolean;
    done: boolean;
    hint: string;
  };
  gameDayUtc: string;
}

export interface AntivirusFindingView {
  infectionId: string;
  virusType: VirusTypeId;
  name: string;
  /** Nick of the player who camouflaged or delivered the trap. */
  creatorNick: string;
  infectedAt: string;
  activeForMs: number;
}

export interface AntivirusStatusResponse {
  installed: boolean;
  money: number;
  scanCost: number | null;
  scanCostNow: number | null;
  cheapestUpgrade: number | null;
  removeCost: number | null;
  removeCostNow: number | null;
  scan: {
    id: string;
    startedAt: string;
    endsAt: string;
    status: "running" | "done";
    virusCountAtStart: number;
  } | null;
  findings: AntivirusFindingView[] | null;
  accountantDiscount: boolean;
  gameDayUtc: string;
}
