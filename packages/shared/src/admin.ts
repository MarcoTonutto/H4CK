/**
 * Admin role API types and confirmation helpers.
 * Powers: view players, adjust money / unlock apps, set ServerHub levels,
 * block or delete accounts, game stats. Does NOT include removing F.I.G.A. leaderboard scores.
 * Role is granted only via server CLI, never from a public page.
 */

import type { OsAppId } from "./os-apps.js";
import {
  SERVER_AXIS_LABELS,
  memoryCapForLevel,
  serverHubNextUpgradeCost,
  type ServerAxisId,
} from "./serverhub.js";
import { STEAL_LOOT_MAX_LEVEL } from "./steal-loot.js";
import type { StoreCatalogId } from "./store.js";

/** Phrase the admin must type to confirm permanent account deletion. */
export const ADMIN_DELETE_CONFIRM_PHRASE = "DELETE";

/** Ledger kind used when an admin credits or debits a player. */
export const ADMIN_MONEY_LEDGER_KIND = "admin_adjust";

export const ADMIN_AUDIT_ACTIONS = [
  "grant_admin",
  "revoke_admin",
  "adjust_money",
  "unlock_app",
  "block_account",
  "unblock_account",
  "delete_account",
  "mute_account",
  "unmute_account",
  "stock_grant",
  "stock_revoke",
  "syndicate_kick",
  "syndicate_dissolve",
  "syndicate_purge_chat",
  "syndicate_delete_chat_message",
  "syndicate_mute_chat",
  "create_invite",
  "consume_invite",
  "revoke_invite",
  "report_ignore",
  "report_warn",
  "report_mute",
  "report_block",
  "rename_nick",
  "enable_player_bot",
  "disable_player_bot",
  "ensure_player_bots",
  "set_server_levels",
] as const;

export const ADMIN_REPORT_STATUSES = [
  "pending",
  "ignored",
  "warned",
  "muted",
  "blocked",
] as const;

export type AdminReportStatus = (typeof ADMIN_REPORT_STATUSES)[number];

export const ADMIN_REPORT_SOURCES = [
  "userfaces",
  "direct_message",
  "syndicate_chat",
] as const;

export type AdminReportSource = (typeof ADMIN_REPORT_SOURCES)[number];

/** CHOICE: mute length presets in Admin. Custom hours still allowed 1 to 720. */
export const ADMIN_MUTE_PRESET_HOURS = [1, 6, 24, 168, 720] as const;
export const ADMIN_MUTE_HOURS_MIN = 1;
export const ADMIN_MUTE_HOURS_MAX = 720;

export type AdminAuditAction = (typeof ADMIN_AUDIT_ACTIONS)[number];

export interface AdminGameStats {
  playerCount: number;
  blockedCount: number;
  adminCount: number;
  moneyInCirculation: number;
  activeSessionCount: number;
  installedAppRows: number;
  pendingReportCount: number;
}

/** Sort keys for Admin player list (server-side). */
export const ADMIN_PLAYER_SORT_KEYS = [
  "createdAt",
  "money",
  "netWorth",
  "nick",
  "lastAccessAt",
  "reportCount",
  "playerLevel",
] as const;

export type AdminPlayerSortKey = (typeof ADMIN_PLAYER_SORT_KEYS)[number];

export type AdminPlayerSortOrder = "asc" | "desc";

/**
 * ServerHub + related upgrade levels shown in Admin.
 * Axis ids match ServerHub (Disk / CPU / Bandwidth / Firewall).
 */
export interface AdminPlayerServerLevels {
  hasServer: boolean;
  memoryLevel: number;
  powerLevel: number;
  speedLevel: number;
  securityLevel: number;
  /** ServerHub Data Yield (steal qty for personal / AI Agents). */
  lootLevel: number;
  parallelThreadsLevel: number;
  deadDropQuietKeysLevel: number;
  deadDropBotBlanketLevel: number;
  deadDropQuickCoolLevel: number;
  deadDropSoftRestartLevel: number;
  /** B.I.T.C.H. permanent continuous-delete upgrade; 0 if never opened. */
  bitchContinuousDeleteLevel: number;
}

/** Stock&Tonic portfolio rollup for Admin (listed holdings only). */
export interface AdminPlayerStockSummary {
  shareCount: number;
  positionCount: number;
  marketValue: number;
  costBasis: number;
  pnl: number;
}

/** One listed holding row for Admin detail / stock edit. */
export interface AdminPlayerStockHolding {
  listingId: string;
  companyName: string;
  shares: number;
  price: number;
  avgCost: number;
  marketValue: number;
  costBasis: number;
  pnl: number;
}

/** Listed company picker for Admin stock grant/revoke. */
export interface AdminListedCompany {
  listingId: string;
  companyName: string;
  price: number;
  bankInventory: number;
}

export interface AdminPlayerCompanySummary {
  companyId: string;
  name: string;
  role: "founder" | "employee";
}

export interface AdminPlayerListItem {
  accountId: string;
  nick: string | null;
  email: string | null;
  money: number;
  /**
   * CHOICE: wallet money + Stock&Tonic market value of listed holdings.
   * Does not include company cash, syndicate vault, or Amarket cards.
   */
  netWorth: number;
  /**
   * CHOICE: `player_state.memory_used` (data units on Disk).
   * Same proxy heat.ts calls "player levels" for company security.
   */
  playerLevel: number;
  serverLevels: AdminPlayerServerLevels;
  stock: AdminPlayerStockSummary;
  installedAppCount: number;
  company: AdminPlayerCompanySummary | null;
  syndicate: {
    name: string;
    role: "leader" | "vice" | "member";
  } | null;
  aiAgentCount: number;
  /** CHOICE: newest `sessions.created_at` (no dedicated last-seen column). */
  lastAccessAt: string | null;
  createdAt: string;
  isAdmin: boolean;
  blocked: boolean;
  muted: boolean;
  mutedUntil: string | null;
  /** Set when the account was closed via anonymize (row kept). */
  anonymizedAt: string | null;
  /** Admin-only: labeled player bot. Never sent on public player APIs. */
  isBot: boolean;
  /** Admin-only: worker activity for a labeled bot. Null when not a bot. */
  botEnabled: boolean | null;
  reportCount: number;
  /** F.I.G.A. personal best score string (levels cleared are not stored). */
  figaBestScore: string | null;
  figaHasSuspectRuns: boolean;
}

export interface AdminPlayerListResponse {
  players: AdminPlayerListItem[];
  total: number;
  query: string;
  limit: number;
  offset: number;
  sort: AdminPlayerSortKey;
  order: AdminPlayerSortOrder;
}

export interface AdminRecentMoneyAction {
  kind: "money";
  id: string;
  amount: number;
  balanceAfter: number;
  ledgerKind: string;
  memo: string;
  createdAt: string;
}

export interface AdminRecentHackAction {
  kind: "hack";
  id: string;
  hackType: string;
  targetLabel: string;
  status: string;
  createdAt: string;
  endedAt: string | null;
}

export type AdminRecentAction =
  | AdminRecentMoneyAction
  | AdminRecentHackAction;

export interface AdminAmarketAuditRow {
  id: string;
  kind: string;
  detail: unknown;
  createdAt: string;
}

/** Flagged F.I.G.A. submits (scores are not removed). */
export interface AdminFigaAuditRow {
  id: string;
  kind: string;
  score: string;
  levelsCleared: number;
  elapsedMs: number;
  ticksSimulated: number;
  detail: unknown;
  createdAt: string;
}

export interface AdminSyndicateSummary {
  syndicateId: string;
  name: string;
  role: "leader" | "vice" | "member";
  vaultMoney: number;
  memberCount: number;
  chatMessageCount: number;
}

export interface AdminPlayerDetail {
  accountId: string;
  nick: string | null;
  email: string | null;
  money: number;
  /** Same CHOICE as list: wallet + Stock&Tonic listed market value. */
  netWorth: number;
  /** Same CHOICE as list: Disk data units (`memory_used`). */
  playerLevel: number;
  serverLevels: AdminPlayerServerLevels;
  stock: AdminPlayerStockSummary;
  /** Per-listing holdings (listed only). */
  stockHoldings: AdminPlayerStockHolding[];
  /** All listed companies (for grant/revoke picker). */
  listedCompanies: AdminListedCompany[];
  isAdmin: boolean;
  blocked: boolean;
  blockedAt: string | null;
  muted: boolean;
  mutedUntil: string | null;
  /** Set when the account was closed via anonymize (row kept). */
  anonymizedAt: string | null;
  /** Admin-only: labeled player bot. Never sent on public player APIs. */
  isBot: boolean;
  /** Admin-only: worker activity for a labeled bot. Null when not a bot. */
  botEnabled: boolean | null;
  reportCount: number;
  /** CHOICE: newest session creation time. */
  lastAccessAt: string | null;
  createdAt: string;
  installedApps: OsAppId[];
  unlockableApps: StoreCatalogId[];
  company: AdminPlayerCompanySummary | null;
  aiAgentCount: number;
  /** F.I.G.A. best score; exact best level cleared is not persisted. */
  figaBestScore: string | null;
  figaHasSuspectRuns: boolean;
  figaSuspectRunCount: number;
  recentActions: AdminRecentAction[];
  /** Amarket card events (login, drop, pack, prize, trade) */
  amarketAudit: AdminAmarketAuditRow[];
  /** Flagged F.I.G.A. scores (kept on the board; prize may be withheld). */
  figaAudit: AdminFigaAuditRow[];
  /** Active syndicate membership, if any. */
  syndicate: AdminSyndicateSummary | null;
}

export function isAdminPlayerSortKey(value: string): value is AdminPlayerSortKey {
  return (ADMIN_PLAYER_SORT_KEYS as readonly string[]).includes(value);
}

export interface AdminAdjustMoneyRequest {
  amount: number;
  /** Required note for the money ledger / audit. */
  memo: string;
}

export interface AdminUnlockAppRequest {
  appId: StoreCatalogId;
}

export interface AdminMuteAccountRequest {
  hours: number;
  reason: string;
}

export interface AdminUnmuteAccountRequest {
  reason: string;
}

export interface AdminRenameNickRequest {
  nick: string;
}

/** Postgres INT ceiling of `player_state.memory_cap`. */
const MEMORY_CAP_COLUMN_MAX = 2_147_483_647;

function highestLevelWhile(ok: (level: number) => boolean): number {
  let level = 0;
  while (ok(level + 1)) level++;
  return level;
}

/**
 * Highest level Admin may set on each ServerHub axis.
 * Data Yield uses its design cap. Disk, CPU, Bandwidth and Firewall have no
 * design cap, so these are technical stops only: Disk while its memory cap
 * fits the database column, the others while the next upgrade price is still
 * a safe JavaScript integer (same rule as Parallel Threads).
 */
export const ADMIN_SERVER_AXIS_MAX_LEVEL = {
  memory: highestLevelWhile(
    (level) => memoryCapForLevel(level) <= MEMORY_CAP_COLUMN_MAX,
  ),
  power: highestLevelWhile(
    (level) =>
      serverHubNextUpgradeCost("power", level) <= Number.MAX_SAFE_INTEGER,
  ),
  speed: highestLevelWhile(
    (level) =>
      serverHubNextUpgradeCost("speed", level) <= Number.MAX_SAFE_INTEGER,
  ),
  security: highestLevelWhile(
    (level) =>
      serverHubNextUpgradeCost("security", level) <= Number.MAX_SAFE_INTEGER,
  ),
  loot: STEAL_LOOT_MAX_LEVEL,
} as const satisfies Record<ServerAxisId, number>;

/** Absolute ServerHub levels to store. Disk 0 means no server. */
export interface AdminSetServerLevelsRequest {
  memoryLevel: number;
  powerLevel: number;
  speedLevel: number;
  securityLevel: number;
  lootLevel: number;
}

export interface AdminSetServerLevelsResponse {
  ok: boolean;
  hasServer: boolean;
  memoryCap: number;
  previous: AdminSetServerLevelsRequest;
  levels: AdminSetServerLevelsRequest;
}

/** Null when valid, else an English error for Admin. */
export function adminServerLevelsError(
  levels: AdminSetServerLevelsRequest,
): string | null {
  const pairs: [ServerAxisId, number][] = [
    ["memory", levels.memoryLevel],
    ["power", levels.powerLevel],
    ["speed", levels.speedLevel],
    ["security", levels.securityLevel],
    ["loot", levels.lootLevel],
  ];
  for (const [axis, value] of pairs) {
    const max = ADMIN_SERVER_AXIS_MAX_LEVEL[axis];
    if (!Number.isInteger(value) || value < 0 || value > max) {
      return `${SERVER_AXIS_LABELS[axis]} level must be a whole number from 0 to ${max}`;
    }
  }
  if (
    levels.memoryLevel === 0 &&
    (levels.powerLevel > 0 ||
      levels.speedLevel > 0 ||
      levels.securityLevel > 0 ||
      levels.lootLevel > 0)
  ) {
    return "Disk level 0 means no server: CPU, Bandwidth, Firewall and Data Yield must be 0";
  }
  return null;
}

export interface AdminStockAdjustRequest {
  listingId: string;
  /** Positive whole number of shares. */
  qty: number;
  /** Required admin reason (also stored in audit). */
  reason: string;
}

export interface AdminDeleteAccountRequest {
  /** Must match the player's UserFaces nick exactly (or email if no nick). */
  confirmIdentity: string;
  /** Must equal ADMIN_DELETE_CONFIRM_PHRASE. */
  confirmPhrase: string;
}

export interface AdminStatusResponse {
  isAdmin: boolean;
  stats: AdminGameStats;
}

export type AdminInviteStatus = "unused" | "used" | "revoked";

export interface AdminInviteCodeListItem {
  id: string;
  prefix: string;
  status: AdminInviteStatus;
  createdAt: string;
  createdByLabel: string;
  usedAt: string | null;
  usedByAccountId: string | null;
  usedByNick: string | null;
  usedByEmail: string | null;
  revokedAt: string | null;
}

export interface AdminInviteListResponse {
  invites: AdminInviteCodeListItem[];
}

/** Returned only at creation. The full code is never stored or listed later. */
export interface AdminInviteCreatedResponse {
  invite: {
    id: string;
    code: string;
    prefix: string;
    createdAt: string;
  };
}

export interface AdminReportListItem {
  id: string;
  status: AdminReportStatus;
  source: AdminReportSource;
  reason: string;
  note: string;
  snapshotBody: string;
  snapshotNick: string;
  reporterId: string;
  reporterNick: string | null;
  reporterEmail: string;
  reportedId: string;
  reportedNick: string | null;
  reportedEmail: string;
  messageId: string | null;
  sourceMessageId: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolutionNote: string;
}

export interface AdminReportListResponse {
  reports: AdminReportListItem[];
  total: number;
  status: AdminReportStatus | "all";
}

export interface AdminMuteRequest {
  hours: number;
  note?: string;
}

export interface AdminWarnRequest {
  note?: string;
}

export function isAdminReportStatus(value: string): value is AdminReportStatus {
  return (ADMIN_REPORT_STATUSES as readonly string[]).includes(value);
}

export function isAdminMuteHours(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value >= ADMIN_MUTE_HOURS_MIN &&
    value <= ADMIN_MUTE_HOURS_MAX
  );
}

export function isAdminDeleteConfirmPhrase(value: string): boolean {
  return value.trim() === ADMIN_DELETE_CONFIRM_PHRASE;
}

export function isAdminAuditAction(value: string): value is AdminAuditAction {
  return (ADMIN_AUDIT_ACTIONS as readonly string[]).includes(value);
}
