/**
 * Syndicate Coordinator: hacker groups (roster, vault, group attacks, upgrades).
 * Store unlock and numbers live here; server applies them. Tunables marked
 * for easy balance passes stay as named constants.
 */

import type { HackType, TargetKind } from "./hack-types.js";
import { roundUpgradeListPrice } from "./upgrade-price.js";
import {
  CHAT_MESSAGE_MAX,
  CHAT_SEND_MIN_INTERVAL_MS,
  type ReportReason,
} from "./userfaces.js";

/** Store unlock — Syndicate Coordinator */
export const SYNDICATE_COORDINATOR_PRICE = 25_000;

/**
 * Player money to found a new syndicate (after Store unlock).
 * Paid from the founder's wallet, not the vault.
 */
export const SYNDICATE_CREATE_COST = 100_000;

/** App / Store id (concatenated, same pattern as other catalog ids). */
export const SYNDICATE_COORDINATOR_APP_ID = "syndicatecoordinator" as const;

/** Max members per active syndicate (leader + Vice + members). */
export const SYNDICATE_MAX_MEMBERS = 20;

/** Display name length bounds (implementation detail; easy to retune). */
export const SYNDICATE_NAME_MIN = 3;
export const SYNDICATE_NAME_MAX = 32;
export const SYNDICATE_NAME_PATTERN = /^[A-Za-z0-9 _.-]+$/;

/** Pending invites per syndicate (implementation detail). */
export const SYNDICATE_MAX_PENDING_INVITES = 20;

/** Pending join requests per syndicate (same ceiling as invites). */
export const SYNDICATE_MAX_PENDING_JOIN_REQUESTS = SYNDICATE_MAX_PENDING_INVITES;

/** Invite / join-request TTL in real milliseconds (implementation detail). */
export const SYNDICATE_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Leave / kick cooldown before joining another syndicate (game UTC hours). */
export const SYNDICATE_LEAVE_COOLDOWN_MS = 48 * 60 * 60 * 1000;

/** Leader absence before succession check (real time). */
export const SYNDICATE_LEADER_ABSENCE_MS = 30 * 24 * 60 * 60 * 1000;

/** Member must have logged in within this window to inherit leadership. */
export const SYNDICATE_SUCCESSION_ACTIVE_MS = 30 * 24 * 60 * 60 * 1000;

/** Concurrent group attacks per syndicate. */
export const SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS = 10;

/**
 * Slot counts by target kind (day-1: company / nation only).
 * Initial provisional values (easy to retune): company 3, nation 5.
 * Design doc originally locked 5 / 10; Marco set these starters 2026-12-12.
 */
export const SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY = 3;
export const SYNDICATE_GROUP_ATTACK_SLOTS_NATION = 5;

/** Preparation lock after slots fill (real time). */
export const SYNDICATE_GROUP_ATTACK_PREP_MS = 24 * 60 * 60 * 1000;

/** Group steal packet roll (inventory common; not personal Disk). */
export const SYNDICATE_GROUP_STEAL_QTY_MIN = 50;
export const SYNDICATE_GROUP_STEAL_QTY_MAX = 250;

/** Vault loot share choices the leader may set (percent of money take). */
export const SYNDICATE_VAULT_LOOT_SHARE_OPTIONS = [0, 25, 50] as const;
export type SyndicateVaultLootShare =
  (typeof SYNDICATE_VAULT_LOOT_SHARE_OPTIONS)[number];

/** Global purchase discount cap: syndicate lines + Accountant together. */
export const SYNDICATE_DISCOUNT_CAP = 0.15;

/** Combat / discount upgrade first level cost from vault. */
export const SYNDICATE_UPGRADE_COMBAT_BASE_COST = 500_000;
/** Cosmetic upgrade first level cost from vault. */
export const SYNDICATE_UPGRADE_COSMETIC_BASE_COST = 50_000;
/** Cost multiplier per further level (combat and cosmetic). */
export const SYNDICATE_UPGRADE_COST_MULT = 5;
/** Max level per upgrade line. */
export const SYNDICATE_UPGRADE_MAX_LEVEL = 10;

/**
 * Per-level bonuses (starting values; retune in playtests).
 * Combined Odds: +1 percentage point success chance.
 * Combined Bandwidth: −2% hack duration.
 * Shared Firewall: +3% effective player security.
 * Purchase discounts: −2% on the gated price.
 */
export const SYNDICATE_BONUS_SUCCESS_PP_PER_LEVEL = 1;
export const SYNDICATE_BONUS_DURATION_CUT_PER_LEVEL = 0.02;
export const SYNDICATE_BONUS_SECURITY_PER_LEVEL = 0.03;
export const SYNDICATE_BONUS_DISCOUNT_PER_LEVEL = 0.02;

/** Heat Blanket: cut personal Interception gain on individual fail (retune). */
export const SYNDICATE_HEAT_BLANKET_CUT_PER_LEVEL = 0.02;

/** Vault Interest: daily fraction of vault at midnight (retune; may drop). */
export const SYNDICATE_VAULT_INTEREST_PER_LEVEL = 0.001;

/** Rally Slot: preparation time cut per level (retune). */
export const SYNDICATE_RALLY_PREP_CUT_PER_LEVEL = 0.02;

/** Quiet Channel: chat history retention bump (messages kept). */
export const SYNDICATE_CHAT_HISTORY_BASE = 200;
export const SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL = 50;

/** Quiet Channel: mute duration the leader may apply (retune). */
export const SYNDICATE_CHAT_MUTE_BASE_MS = 24 * 60 * 60 * 1000;
export const SYNDICATE_CHAT_MUTE_PER_LEVEL_MS = 12 * 60 * 60 * 1000;

/** Group chat reuses DM body / rate limits. */
export const SYNDICATE_CHAT_MESSAGE_MAX = CHAT_MESSAGE_MAX;
export const SYNDICATE_CHAT_SEND_MIN_INTERVAL_MS = CHAT_SEND_MIN_INTERVAL_MS;

export const SYNDICATE_ROLES = ["leader", "vice", "member"] as const;
export type SyndicateRole = (typeof SYNDICATE_ROLES)[number];

export const SYNDICATE_GROUP_ATTACK_STATUSES = [
  "recruiting",
  "preparing",
  "running",
  "succeeded",
  "failed",
  "cancelled",
] as const;
export type SyndicateGroupAttackStatus =
  (typeof SYNDICATE_GROUP_ATTACK_STATUSES)[number];

/** Day-1 group attack target kinds. */
export const SYNDICATE_GROUP_ATTACK_TARGET_KINDS = [
  "company",
  "state",
] as const;
export type SyndicateGroupAttackTargetKind =
  (typeof SYNDICATE_GROUP_ATTACK_TARGET_KINDS)[number];

/**
 * Every hack type a stored group attack may carry. Only the types in
 * {@link SYNDICATE_GROUP_ATTACK_AVAILABLE_HACK_TYPES} can be opened.
 */
export const SYNDICATE_GROUP_ATTACK_HACK_TYPES = [
  "steal_data",
  "scam",
  "disinfo",
  "spy",
  "hidden_port",
  "sabotage",
  "block_services",
  "electoral_interference",
] as const satisfies readonly HackType[];

export type SyndicateGroupAttackHackType =
  (typeof SYNDICATE_GROUP_ATTACK_HACK_TYPES)[number];

/**
 * Group attacks players can open. The other types stay hidden and blocked
 * because a group success applies no effect for them.
 */
export const SYNDICATE_GROUP_ATTACK_AVAILABLE_HACK_TYPES = [
  "steal_data",
  "scam",
] as const satisfies readonly SyndicateGroupAttackHackType[];

export const SYNDICATE_COMBAT_UPGRADE_IDS = [
  "combined_odds",
  "combined_bandwidth",
  "shared_firewall",
  "agent_bulk_deal",
  "scrub_discount",
  "hub_subsidy",
  "thread_pool",
  "donut_rebate",
  "backup_pool",
  "op_cashback",
  "heat_blanket",
  "vault_interest",
  "rally_slot",
  "run_fuel",
  "market_bit",
  "pack_subsidy",
] as const;

export const SYNDICATE_COSMETIC_UPGRADE_IDS = [
  "quiet_channel",
  "badge_rack",
] as const;

export const SYNDICATE_UPGRADE_IDS = [
  ...SYNDICATE_COMBAT_UPGRADE_IDS,
  ...SYNDICATE_COSMETIC_UPGRADE_IDS,
] as const;

export type SyndicateCombatUpgradeId =
  (typeof SYNDICATE_COMBAT_UPGRADE_IDS)[number];
export type SyndicateCosmeticUpgradeId =
  (typeof SYNDICATE_COSMETIC_UPGRADE_IDS)[number];
export type SyndicateUpgradeId = (typeof SYNDICATE_UPGRADE_IDS)[number];

/**
 * Upgrade lines hidden and blocked because the game applies no effect for
 * them. Levels bought earlier stay stored and are not refunded.
 */
export const SYNDICATE_DISABLED_UPGRADE_IDS = [
  "run_fuel",
  "market_bit",
  "pack_subsidy",
  "vault_interest",
  "badge_rack",
] as const satisfies readonly SyndicateUpgradeId[];

export const SYNDICATE_AVAILABLE_UPGRADE_IDS: readonly SyndicateUpgradeId[] =
  SYNDICATE_UPGRADE_IDS.filter(
    (id) =>
      !(SYNDICATE_DISABLED_UPGRADE_IDS as readonly string[]).includes(id),
  );

export const SYNDICATE_UPGRADE_NAMES: Record<SyndicateUpgradeId, string> = {
  combined_odds: "Combined Odds",
  combined_bandwidth: "Combined Bandwidth",
  shared_firewall: "Shared Firewall",
  agent_bulk_deal: "Agent Bulk Deal",
  scrub_discount: "Scrub Discount",
  hub_subsidy: "Hub Subsidy",
  thread_pool: "Thread Pool",
  donut_rebate: "Donut Rebate",
  backup_pool: "Backup Pool",
  op_cashback: "Op Cashback",
  heat_blanket: "Heat Blanket",
  vault_interest: "Vault Interest",
  rally_slot: "Rally Slot",
  run_fuel: "Run Fuel",
  market_bit: "Market Bit",
  pack_subsidy: "Pack Subsidy",
  quiet_channel: "Quiet Channel",
  badge_rack: "Badge Rack",
};

export const SYNDICATE_UPGRADE_BLURBS: Record<SyndicateUpgradeId, string> = {
  combined_odds: "Raises hack success chance for every member.",
  combined_bandwidth: "Shortens hack duration for every member.",
  shared_firewall: "Raises effective defense when others hack you.",
  agent_bulk_deal: "Cuts the price of buying DataCrawlers slots.",
  scrub_discount: "Cuts prepaid continuous-delete hourly fees.",
  hub_subsidy: "Cuts ServerHub upgrade and first-server costs.",
  thread_pool: "Cuts Parallel Threads upgrade costs.",
  donut_rebate: "Cuts Dead Drop Donut upgrade costs.",
  backup_pool: "Cuts Backup cost.",
  op_cashback: "Cuts money costs of paid H4CK types.",
  heat_blanket: "Softens Interception when your own hacks fail.",
  vault_interest: "Adds a small midnight interest on the vault.",
  rally_slot: "Shortens group-attack preparation time.",
  run_fuel: "Cuts DataCrawlers prepaid run cost.",
  market_bit: "Cuts BigBlackMarket fees.",
  pack_subsidy: "Cuts Amarket pack prices.",
  quiet_channel: "Keeps more group chat history and longer mutes.",
  badge_rack: "Cosmetic roster flair for members.",
};

export function isSyndicateUpgradeId(value: string): value is SyndicateUpgradeId {
  return (SYNDICATE_UPGRADE_IDS as readonly string[]).includes(value);
}

export function isSyndicateCombatUpgradeId(
  value: string,
): value is SyndicateCombatUpgradeId {
  return (SYNDICATE_COMBAT_UPGRADE_IDS as readonly string[]).includes(value);
}

export function isSyndicateGroupAttackHackType(
  value: string,
): value is SyndicateGroupAttackHackType {
  return (SYNDICATE_GROUP_ATTACK_HACK_TYPES as readonly string[]).includes(
    value,
  );
}

export function isSyndicateGroupAttackHackTypeAvailable(
  value: string,
): boolean {
  return (
    SYNDICATE_GROUP_ATTACK_AVAILABLE_HACK_TYPES as readonly string[]
  ).includes(value);
}

export function isSyndicateUpgradeAvailable(value: string): boolean {
  return (SYNDICATE_AVAILABLE_UPGRADE_IDS as readonly string[]).includes(
    value,
  );
}

export function isSyndicateVaultLootShare(
  value: number,
): value is SyndicateVaultLootShare {
  return (SYNDICATE_VAULT_LOOT_SHARE_OPTIONS as readonly number[]).includes(
    value,
  );
}

export function syndicateUpgradeIsCosmetic(id: SyndicateUpgradeId): boolean {
  return (SYNDICATE_COSMETIC_UPGRADE_IDS as readonly string[]).includes(id);
}

export function clampSyndicateUpgradeLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(
    0,
    Math.min(SYNDICATE_UPGRADE_MAX_LEVEL, Math.floor(level)),
  );
}

/** Vault cost of next level (current → current+1), or null at max. */
export function syndicateUpgradeNextCost(
  upgradeId: SyndicateUpgradeId,
  currentLevel: number,
): number | null {
  const lv = clampSyndicateUpgradeLevel(currentLevel);
  if (lv >= SYNDICATE_UPGRADE_MAX_LEVEL) return null;
  const base = syndicateUpgradeIsCosmetic(upgradeId)
    ? SYNDICATE_UPGRADE_COSMETIC_BASE_COST
    : SYNDICATE_UPGRADE_COMBAT_BASE_COST;
  return roundUpgradeListPrice(
    Math.round(base * SYNDICATE_UPGRADE_COST_MULT ** lv),
  );
}

export function emptySyndicateUpgradeLevels(): Record<
  SyndicateUpgradeId,
  number
> {
  const out = {} as Record<SyndicateUpgradeId, number>;
  for (const id of SYNDICATE_UPGRADE_IDS) out[id] = 0;
  return out;
}

export function syndicateGroupAttackSlotsForTarget(
  kind: TargetKind | SyndicateGroupAttackTargetKind,
): number | null {
  if (kind === "company") return SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY;
  if (kind === "state") return SYNDICATE_GROUP_ATTACK_SLOTS_NATION;
  return null;
}

export function rollSyndicateGroupStealQty(rng: () => number = Math.random): number {
  const span =
    SYNDICATE_GROUP_STEAL_QTY_MAX - SYNDICATE_GROUP_STEAL_QTY_MIN + 1;
  return (
    SYNDICATE_GROUP_STEAL_QTY_MIN + Math.floor(rng() * span)
  );
}

/**
 * Stack purchase discount with Accountant, never past {@link SYNDICATE_DISCOUNT_CAP}.
 * `syndicateFraction` is already level × per-level (e.g. 0.02 * levels).
 */
/** @deprecated Prefer {@link purchasePrice} from economy.ts (same cap, floor). */
export function applySyndicatePurchaseDiscount(
  basePrice: number,
  syndicateFraction: number,
  accountantDiscount: boolean,
  accountantFraction: number,
): number {
  if (!Number.isFinite(basePrice) || basePrice <= 0) return 0;
  const syn = Math.max(0, syndicateFraction);
  const acc = accountantDiscount ? Math.max(0, accountantFraction) : 0;
  const total = Math.min(SYNDICATE_DISCOUNT_CAP, syn + acc);
  if (total <= 0) return Math.floor(basePrice);
  return Math.floor(basePrice * (1 - total));
}

export function syndicateSuccessChanceBonus(levels: number): number {
  return (
    clampSyndicateUpgradeLevel(levels) *
    (SYNDICATE_BONUS_SUCCESS_PP_PER_LEVEL / 100)
  );
}

export function syndicateDurationMult(levels: number): number {
  const cut =
    clampSyndicateUpgradeLevel(levels) * SYNDICATE_BONUS_DURATION_CUT_PER_LEVEL;
  return Math.max(0, 1 - cut);
}

export function syndicateSecurityMult(levels: number): number {
  return (
    1 +
    clampSyndicateUpgradeLevel(levels) * SYNDICATE_BONUS_SECURITY_PER_LEVEL
  );
}

export function syndicateDiscountFraction(levels: number): number {
  return (
    clampSyndicateUpgradeLevel(levels) * SYNDICATE_BONUS_DISCOUNT_PER_LEVEL
  );
}

export function syndicateHeatBlanketKeep(levels: number): number {
  const cut =
    clampSyndicateUpgradeLevel(levels) * SYNDICATE_HEAT_BLANKET_CUT_PER_LEVEL;
  return Math.max(0, 1 - cut);
}

export function syndicateVaultInterestRate(levels: number): number {
  return (
    clampSyndicateUpgradeLevel(levels) * SYNDICATE_VAULT_INTEREST_PER_LEVEL
  );
}

export function syndicatePrepDurationMs(rallyLevels: number): number {
  const cut =
    clampSyndicateUpgradeLevel(rallyLevels) *
    SYNDICATE_RALLY_PREP_CUT_PER_LEVEL;
  return Math.max(
    60_000,
    Math.round(SYNDICATE_GROUP_ATTACK_PREP_MS * (1 - cut)),
  );
}

export function syndicateChatHistoryLimit(quietLevels: number): number {
  return (
    SYNDICATE_CHAT_HISTORY_BASE +
    clampSyndicateUpgradeLevel(quietLevels) *
      SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL
  );
}

export function syndicateChatMuteMs(quietLevels: number): number {
  return (
    SYNDICATE_CHAT_MUTE_BASE_MS +
    clampSyndicateUpgradeLevel(quietLevels) * SYNDICATE_CHAT_MUTE_PER_LEVEL_MS
  );
}

export function validateSyndicateName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < SYNDICATE_NAME_MIN || name.length > SYNDICATE_NAME_MAX) {
    throw Object.assign(
      new Error(
        `Syndicate name must be ${SYNDICATE_NAME_MIN}-${SYNDICATE_NAME_MAX} characters`,
      ),
      { statusCode: 400, code: "SYNDICATE_NAME_LENGTH" },
    );
  }
  if (!SYNDICATE_NAME_PATTERN.test(name)) {
    throw Object.assign(
      new Error(
        "Syndicate name may use letters, numbers, spaces, underscore, dot, hyphen",
      ),
      { statusCode: 400, code: "SYNDICATE_NAME_CHARS" },
    );
  }
  return name;
}

export function splitGroupAttackMoney(
  total: number,
  vaultSharePct: SyndicateVaultLootShare,
  participantCount: number,
): { vault: number; each: number; remainder: number } {
  if (!Number.isInteger(total) || total < 0) {
    throw new Error("Money take must be a non-negative integer");
  }
  if (!Number.isInteger(participantCount) || participantCount < 1) {
    throw new Error("Need at least one participant");
  }
  const vault = Math.floor((total * vaultSharePct) / 100);
  const rest = total - vault;
  const each = Math.floor(rest / participantCount);
  const remainder = rest - each * participantCount;
  return { vault, each, remainder };
}

/* ---------- API view types ---------- */

export interface SyndicateMemberView {
  accountId: string;
  nick: string;
  role: SyndicateRole;
  joinedAt: string;
  lastSeenAt: string;
}

export interface SyndicateInviteView {
  id: string;
  inviteeNick: string;
  inviteeAccountId: string;
  invitedByNick: string;
  createdAt: string;
  expiresAt: string;
}

export interface SyndicateJoinRequestView {
  id: string;
  applicantNick: string;
  applicantAccountId: string;
  createdAt: string;
  expiresAt: string;
}

export interface SyndicateSearchHit {
  id: string;
  name: string;
  memberCount: number;
}

export interface SyndicateDataStackView {
  subjectKind: TargetKind;
  subjectId: string;
  subjectLabel: string;
  qty: number;
}

export interface SyndicateUpgradeView {
  id: SyndicateUpgradeId;
  name: string;
  blurb: string;
  level: number;
  maxLevel: number;
  nextCost: number | null;
  cosmetic: boolean;
}

export interface SyndicateStatusResponse {
  installed: boolean;
  money: number;
  inSyndicate: boolean;
  /** Unread Cipher messages (0 when not in a syndicate). */
  chatUnreadCount: number;
  cooldownUntil: string | null;
  pendingInvite: {
    id: string;
    syndicateId: string;
    syndicateName: string;
    invitedByNick: string;
    expiresAt: string;
  } | null;
  /** Outgoing join request when the player has no syndicate. */
  pendingJoinRequest: {
    id: string;
    syndicateId: string;
    syndicateName: string;
    expiresAt: string;
  } | null;
  syndicate: SyndicateView | null;
  constants: {
    price: number;
    createCost: number;
    maxMembers: number;
    leaveCooldownMs: number;
    vaultLootShareOptions: readonly SyndicateVaultLootShare[];
    maxConcurrentGroupAttacks: number;
    groupAttackSlotsCompany: number;
    groupAttackSlotsNation: number;
    groupStealQtyMin: number;
    groupStealQtyMax: number;
    discountCap: number;
  };
}

export interface SyndicateView {
  id: string;
  name: string;
  leaderAccountId: string;
  viceAccountId: string | null;
  vaultMoney: number;
  vaultLootSharePct: SyndicateVaultLootShare;
  memberCount: number;
  myRole: SyndicateRole;
  members: SyndicateMemberView[];
  invites: SyndicateInviteView[];
  /** Visible to leader and Vice. */
  joinRequests: SyndicateJoinRequestView[];
  dataInventory: SyndicateDataStackView[];
  upgrades: SyndicateUpgradeView[];
  createdAt: string;
}

export interface SyndicateCreateRequest {
  name: string;
}

export interface SyndicateInviteRequest {
  nick: string;
}

export interface SyndicateDepositRequest {
  amount: number;
}

export interface SyndicateSetLootShareRequest {
  vaultLootSharePct: SyndicateVaultLootShare;
}

export interface SyndicateTransferLeadershipRequest {
  accountId: string;
}

export interface SyndicateSetViceRequest {
  /** Null clears the Vice. */
  accountId: string | null;
}

export interface SyndicateGroupAttackSlotView {
  accountId: string;
  nick: string;
  slotIndex: number;
}

export interface SyndicateGroupAttackView {
  id: string;
  targetKind: SyndicateGroupAttackTargetKind;
  targetId: string;
  targetLabel: string;
  hackType: SyndicateGroupAttackHackType;
  status: SyndicateGroupAttackStatus;
  slotCapacity: number;
  slotsFilled: number;
  slots: SyndicateGroupAttackSlotView[];
  /**
   * Group success chance vs the target from current joined axes while
   * recruiting, or the locked snapshot after preparation starts.
   */
  groupSuccessChance: number | null;
  /**
   * Group duration in minutes vs the target from current joined axes while
   * recruiting, or the locked snapshot after preparation starts.
   */
  groupDurationMin: number | null;
  snapshotPower: number | null;
  snapshotSpeed: number | null;
  snapshotSuccessChance: number | null;
  snapshotDurationMin: number | null;
  prepStartedAt: string | null;
  prepEndsAt: string | null;
  startedAt: string | null;
  endsAt: string | null;
  settledAt: string | null;
  moneyTake: number | null;
  vaultSharePct: SyndicateVaultLootShare | null;
  dataQty: number | null;
  cancelReason: string | null;
  createdByAccountId: string;
  iAmJoined: boolean;
  createdAt: string;
}

export interface SyndicateCreateGroupAttackRequest {
  targetKind: SyndicateGroupAttackTargetKind;
  targetId: string;
  hackType: SyndicateGroupAttackHackType;
}

export interface SyndicateChatMessage {
  id: string;
  syndicateId: string;
  senderId: string;
  senderNick: string;
  /** Resolved UserFaces avatar URL for the sender. */
  senderAvatarUrl: string;
  body: string;
  createdAt: string;
}

export interface SyndicateChatHistoryResponse {
  messages: SyndicateChatMessage[];
  historyLimit: number;
  /** When the caller is muted by the leader; null if free to speak. */
  myMutedUntil: string | null;
}

export interface SyndicateSendChatRequest {
  body: string;
}

export interface SyndicateChatMuteRequest {
  accountId: string;
}

export interface SyndicateChatReportRequest {
  messageId: string;
  reason: ReportReason;
  note?: string;
}

/** Hack types a group attack may open against a target kind. */
export function syndicateGroupAttackHackTypesForTarget(
  _kind: SyndicateGroupAttackTargetKind,
): SyndicateGroupAttackHackType[] {
  return [...SYNDICATE_GROUP_ATTACK_AVAILABLE_HACK_TYPES];
}
