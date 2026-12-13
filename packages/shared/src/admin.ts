/**
 * Admin role API types and confirmation helpers.
 * Powers: view players, adjust money / unlock apps, block or delete accounts,
 * game stats. Does NOT include removing F.I.G.A. leaderboard scores.
 * Role is granted only via server CLI, never from a public page.
 */

import type { OsAppId } from "./os-apps.js";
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

export interface AdminPlayerListItem {
  accountId: string;
  nick: string | null;
  email: string;
  money: number;
  isAdmin: boolean;
  blocked: boolean;
  createdAt: string;
}

export interface AdminPlayerListResponse {
  players: AdminPlayerListItem[];
  total: number;
  query: string;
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
  email: string;
  money: number;
  isAdmin: boolean;
  blocked: boolean;
  blockedAt: string | null;
  createdAt: string;
  installedApps: OsAppId[];
  unlockableApps: StoreCatalogId[];
  recentActions: AdminRecentAction[];
  /** Amarket card events (login, drop, pack, prize, trade) */
  amarketAudit: AdminAmarketAuditRow[];
  /** Flagged F.I.G.A. scores (kept on the board; prize may be withheld). */
  figaAudit: AdminFigaAuditRow[];
  /** Active syndicate membership, if any. */
  syndicate: AdminSyndicateSummary | null;
}

export interface AdminAdjustMoneyRequest {
  amount: number;
  memo?: string;
}

export interface AdminUnlockAppRequest {
  appId: StoreCatalogId;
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
