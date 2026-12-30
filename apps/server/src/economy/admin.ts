/**
 * Admin tools: player lookup, money/app edits, block/delete, game stats.
 * Every mutating call must go through assertAdminAccount (or CLI helpers).
 * Does not touch F.I.G.A. leaderboard scores.
 */
import {
  ADMIN_DELETE_CONFIRM_PHRASE,
  ADMIN_MONEY_LEDGER_KIND,
  GAMBERO_ACCOUNT_ID,
  OS_APPS,
  adminServerLevelsError,
  isAdminDeleteConfirmPhrase,
  isAdminMuteHours,
  memoryCapForLevel,
  sanitizePlayerText,
  syndicateChatMuteMs,
  type AdminGameStats,
  type AdminPlayerDetail,
  type AdminPlayerListItem,
  type AdminAuditAction,
  type AdminSetServerLevelsRequest,
  type AdminSetServerLevelsResponse,
  type OsAppId,
  type StoreCatalogId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { endNewbieShieldForServerLevels } from "../h4ck/newbie.js";
import { applyMoneyDelta } from "./ledger.js";
import { isStoreCatalogId } from "./store.js";
import { syndicateInternal } from "./syndicate.js";
import {
  createInviteCode,
  listInviteCodes,
  revokeInviteCode,
} from "../auth/invites.js";
import { anonymizeAccount } from "../auth/anonymize.js";
import { SocialError } from "../social/errors.js";
import {
  getProfileByAccountId,
  validateNick,
  validatePlayerBotNick,
} from "../social/profile.js";
import { sendToAccount } from "../realtime/hub.js";
import {
  queryAdminPlayerDetail,
  queryAdminPlayerList,
  type AdminPlayerListOpts,
} from "./adminPlayers.js";
import {
  adminAdjustStockSharesInTx,
  type AdminStockSide,
} from "./adminStock.js";

const ADMIN_APP_ID: OsAppId = "admin";

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

/** Refuse Admin mutations on NPC mailbox rows (Gambero). */
async function assertPlayerTarget(accountId: string): Promise<void> {
  const { rows } = await pool.query<{ is_npc: boolean }>(
    `SELECT is_npc FROM accounts WHERE id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw httpError("Player not found", 404);
  }
  if (row.is_npc || accountId === GAMBERO_ACCOUNT_ID) {
    throw httpError("NPC accounts cannot be managed as players", 400);
  }
}

export async function assertAdminAccount(accountId: string): Promise<void> {
  const { rows } = await pool.query<{ is_admin: boolean; blocked_at: Date | null }>(
    `SELECT is_admin, blocked_at FROM accounts WHERE id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw httpError("Unauthorized", 401);
  }
  if (row.blocked_at) {
    throw httpError("Account blocked", 403);
  }
  if (!row.is_admin) {
    throw httpError("Admin access required", 403);
  }
}

async function writeAudit(
  client: PoolClient,
  opts: {
    actorAccountId: string | null;
    actorLabel: string;
    action: AdminAuditAction;
    targetAccountId: string | null;
    targetNick: string | null;
    detail?: Record<string, unknown>;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO admin_audit_log (
       actor_account_id, actor_label, action,
       target_account_id, target_nick, detail
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      opts.actorAccountId,
      opts.actorLabel,
      opts.action,
      opts.targetAccountId,
      opts.targetNick,
      JSON.stringify(opts.detail ?? {}),
    ],
  );
}

async function resolveNick(accountId: string): Promise<string | null> {
  const { rows } = await pool.query<{ nick: string }>(
    `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.nick ?? null;
}

async function findAccountByNick(
  nick: string,
): Promise<{ id: string; email: string; nick: string } | null> {
  const normalized = nick.trim();
  if (!normalized) return null;
  const { rows } = await pool.query<{
    id: string;
    email: string;
    nick: string;
  }>(
    `SELECT a.id, a.email, p.nick
     FROM userfaces_profiles p
     JOIN accounts a ON a.id = p.account_id
     WHERE p.nick_lower = lower($1)
       AND a.is_npc = FALSE
     LIMIT 1`,
    [normalized],
  );
  return rows[0] ?? null;
}

async function installAdminApp(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, $2, 0)
     ON CONFLICT DO NOTHING`,
    [accountId, ADMIN_APP_ID],
  );
}

async function uninstallAdminApp(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  await client.query(
    `DELETE FROM installed_apps WHERE account_id = $1 AND app_id = $2`,
    [accountId, ADMIN_APP_ID],
  );
}

async function destroyAllSessions(
  client: PoolClient,
  accountId: string,
): Promise<number> {
  const { rowCount } = await client.query(
    `DELETE FROM sessions WHERE account_id = $1`,
    [accountId],
  );
  return rowCount ?? 0;
}

/** CLI: grant admin by UserFaces nick and install the Admin app. */
export async function grantAdminByNick(nick: string): Promise<{
  accountId: string;
  nick: string;
  email: string;
}> {
  const found = await findAccountByNick(nick);
  if (!found) {
    throw httpError(`No player with UserFaces name "${nick.trim()}"`, 404);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE accounts
       SET is_admin = TRUE, updated_at = now()
       WHERE id = $1`,
      [found.id],
    );
    await installAdminApp(client, found.id);
    await writeAudit(client, {
      actorAccountId: null,
      actorLabel: "cli",
      action: "grant_admin",
      targetAccountId: found.id,
      targetNick: found.nick,
      detail: { via: "admin:grant" },
    });
    await client.query("COMMIT");
    return { accountId: found.id, nick: found.nick, email: found.email };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** CLI: revoke admin by UserFaces nick and remove the Admin app. */
export async function revokeAdminByNick(nick: string): Promise<{
  accountId: string;
  nick: string;
  email: string;
}> {
  const found = await findAccountByNick(nick);
  if (!found) {
    throw httpError(`No player with UserFaces name "${nick.trim()}"`, 404);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE accounts
       SET is_admin = FALSE, updated_at = now()
       WHERE id = $1`,
      [found.id],
    );
    await uninstallAdminApp(client, found.id);
    await writeAudit(client, {
      actorAccountId: null,
      actorLabel: "cli",
      action: "revoke_admin",
      targetAccountId: found.id,
      targetNick: found.nick,
      detail: { via: "admin:revoke" },
    });
    await client.query("COMMIT");
    return { accountId: found.id, nick: found.nick, email: found.email };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminCreateInvite(actorAccountId: string): Promise<{
  id: string;
  code: string;
  prefix: string;
  createdAt: string;
}> {
  await assertAdminAccount(actorAccountId);
  return createInviteCode({
    actorAccountId,
    actorLabel: "admin",
  });
}

export async function adminListInvites(actorAccountId: string) {
  await assertAdminAccount(actorAccountId);
  return listInviteCodes();
}

export async function adminRevokeInvite(
  actorAccountId: string,
  inviteId: string,
): Promise<{ id: string; status: "unused" | "used" | "revoked" }> {
  await assertAdminAccount(actorAccountId);
  return revokeInviteCode(inviteId, {
    actorAccountId,
    actorLabel: "admin",
  });
}

export async function getAdminGameStats(): Promise<AdminGameStats> {
  const { rows } = await pool.query<{
    player_count: string;
    blocked_count: string;
    admin_count: string;
    money_sum: string | null;
    session_count: string;
    installed_rows: string;
    pending_reports: string;
  }>(
    `SELECT
       (SELECT COUNT(*)::text FROM accounts WHERE is_npc = FALSE) AS player_count,
       (SELECT COUNT(*)::text FROM accounts
         WHERE is_npc = FALSE AND blocked_at IS NOT NULL) AS blocked_count,
       (SELECT COUNT(*)::text FROM accounts
         WHERE is_npc = FALSE AND is_admin = TRUE) AS admin_count,
       (SELECT COALESCE(SUM(ps.money), 0)::text
          FROM player_state ps
          JOIN accounts a ON a.id = ps.account_id
         WHERE a.is_npc = FALSE) AS money_sum,
       (SELECT COUNT(*)::text FROM sessions s
          JOIN accounts a ON a.id = s.account_id
         WHERE a.is_npc = FALSE AND s.expires_at > now()) AS session_count,
       (SELECT COUNT(*)::text FROM installed_apps ia
          JOIN accounts a ON a.id = ia.account_id
         WHERE a.is_npc = FALSE) AS installed_rows,
       (SELECT COUNT(*)::text FROM userfaces_reports WHERE status = 'pending') AS pending_reports`,
  );
  const row = rows[0]!;
  return {
    playerCount: Number(row.player_count),
    blockedCount: Number(row.blocked_count),
    adminCount: Number(row.admin_count),
    moneyInCirculation: Number(row.money_sum ?? 0),
    activeSessionCount: Number(row.session_count),
    installedAppRows: Number(row.installed_rows),
    pendingReportCount: Number(row.pending_reports),
  };
}

export async function listAdminPlayers(
  actorAccountId: string,
  queryOrOpts: string | AdminPlayerListOpts,
  limit = 40,
): Promise<{
  players: AdminPlayerListItem[];
  total: number;
  query: string;
  limit: number;
  offset: number;
  sort: import("@h4ck/shared").AdminPlayerSortKey;
  order: import("@h4ck/shared").AdminPlayerSortOrder;
}> {
  await assertAdminAccount(actorAccountId);
  const opts: AdminPlayerListOpts =
    typeof queryOrOpts === "string"
      ? { query: queryOrOpts, limit }
      : queryOrOpts;
  return queryAdminPlayerList(opts);
}

export async function getAdminPlayerDetail(
  actorAccountId: string,
  targetAccountId: string,
): Promise<AdminPlayerDetail> {
  await assertAdminAccount(actorAccountId);
  return queryAdminPlayerDetail(targetAccountId);
}

export async function adminAdjustMoney(
  actorAccountId: string,
  targetAccountId: string,
  amount: number,
  memo: string,
): Promise<{ balanceAfter: number }> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);

  if (!Number.isInteger(amount) || amount === 0) {
    throw httpError("Amount must be a non-zero whole number", 400);
  }
  if (Math.abs(amount) > 1_000_000_000_000) {
    throw httpError("Amount too large", 400);
  }
  const cleanMemo = sanitizePlayerText(memo, 160);
  if (!cleanMemo) {
    throw httpError("A reason is required", 400);
  }

  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query<{ id: string }>(
      `SELECT id FROM accounts WHERE id = $1 FOR UPDATE`,
      [targetAccountId],
    );
    if (!target.rows[0]) {
      throw httpError("Player not found", 404);
    }
    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [targetAccountId],
    );
    const result = await applyMoneyDelta(
      client,
      targetAccountId,
      amount,
      ADMIN_MONEY_LEDGER_KIND,
      cleanMemo,
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "adjust_money",
      targetAccountId,
      targetNick: nick,
      detail: { amount, memo: cleanMemo, balanceAfter: result.balanceAfter },
    });
    await client.query("COMMIT");
    return { balanceAfter: result.balanceAfter };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminUnlockApp(
  actorAccountId: string,
  targetAccountId: string,
  appId: string,
): Promise<{ appId: StoreCatalogId }> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);

  if (!isStoreCatalogId(appId)) {
    throw httpError("That app cannot be unlocked this way", 400);
  }
  if (!(appId in OS_APPS)) {
    throw httpError("That app cannot be unlocked this way", 400);
  }

  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query<{ id: string }>(
      `SELECT id FROM accounts WHERE id = $1 FOR UPDATE`,
      [targetAccountId],
    );
    if (!target.rows[0]) {
      throw httpError("Player not found", 404);
    }
    await client.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, $2, 0)
       ON CONFLICT DO NOTHING`,
      [targetAccountId, appId],
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "unlock_app",
      targetAccountId,
      targetNick: nick,
      detail: { appId },
    });
    await client.query("COMMIT");
    return { appId };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminMuteAccount(
  actorAccountId: string,
  targetAccountId: string,
  hours: number,
  reasonRaw: string,
): Promise<{ mutedUntil: string }> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);
  if (actorAccountId === targetAccountId) {
    throw httpError("You cannot mute your own account", 400);
  }
  if (!isAdminMuteHours(hours)) {
    throw httpError(
      "Mute duration must be a whole number of hours from 1 to 720",
      400,
    );
  }
  const reason = sanitizePlayerText(reasonRaw, 500);
  if (!reason) {
    throw httpError("A reason is required", 400);
  }
  const mutedUntil = new Date(Date.now() + hours * 60 * 60 * 1000);
  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO account_moderation (account_id, muted_until, mute_reason, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (account_id) DO UPDATE
         SET muted_until = EXCLUDED.muted_until,
             mute_reason = EXCLUDED.mute_reason,
             updated_at = now()`,
      [targetAccountId, mutedUntil, reason],
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "mute_account",
      targetAccountId,
      targetNick: nick,
      detail: {
        hours,
        mutedUntil: mutedUntil.toISOString(),
        reason,
      },
    });
    await client.query("COMMIT");
    return { mutedUntil: mutedUntil.toISOString() };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminUnmuteAccount(
  actorAccountId: string,
  targetAccountId: string,
  reasonRaw: string,
): Promise<{ ok: true }> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);
  const reason = sanitizePlayerText(reasonRaw, 500);
  if (!reason) {
    throw httpError("A reason is required", 400);
  }
  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO account_moderation (account_id, muted_until, mute_reason, updated_at)
       VALUES ($1, NULL, $2, now())
       ON CONFLICT (account_id) DO UPDATE
         SET muted_until = NULL,
             mute_reason = EXCLUDED.mute_reason,
             updated_at = now()`,
      [targetAccountId, reason],
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "unmute_account",
      targetAccountId,
      targetNick: nick,
      detail: { reason },
    });
    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminAdjustStockShares(
  actorAccountId: string,
  targetAccountId: string,
  opts: {
    listingId: string;
    side: AdminStockSide;
    qty: number;
    reason: string;
  },
): Promise<{
  listingId: string;
  companyName: string;
  side: AdminStockSide;
  qty: number;
  price: number;
  sharesAfter: number;
  avgCostAfter: number;
  bankInventoryAfter: number;
}> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);
  const reason = sanitizePlayerText(opts.reason, 500);
  if (!reason) {
    throw httpError("A reason is required", 400);
  }
  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await adminAdjustStockSharesInTx(client, {
      accountId: targetAccountId,
      listingId: opts.listingId,
      side: opts.side,
      qty: opts.qty,
      reason,
    });
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: opts.side === "grant" ? "stock_grant" : "stock_revoke",
      targetAccountId,
      targetNick: nick,
      detail: {
        listingId: result.listingId,
        companyName: result.companyName,
        qty: result.qty,
        price: result.price,
        sharesAfter: result.sharesAfter,
        avgCostAfter: result.avgCostAfter,
        bankInventoryAfter: result.bankInventoryAfter,
        reason,
        marketPriceUnchanged: true,
      },
    });
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminBlockAccount(
  actorAccountId: string,
  targetAccountId: string,
): Promise<{ sessionsClosed: number }> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);
  if (actorAccountId === targetAccountId) {
    throw httpError("You cannot block your own account", 400);
  }

  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string; is_admin: boolean }>(
      `SELECT id, is_admin FROM accounts WHERE id = $1 FOR UPDATE`,
      [targetAccountId],
    );
    if (!rows[0]) {
      throw httpError("Player not found", 404);
    }
    await client.query(
      `UPDATE accounts
       SET blocked_at = COALESCE(blocked_at, now()), updated_at = now()
       WHERE id = $1`,
      [targetAccountId],
    );
    const sessionsClosed = await destroyAllSessions(client, targetAccountId);
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "block_account",
      targetAccountId,
      targetNick: nick,
      detail: { sessionsClosed },
    });
    await client.query("COMMIT");
    return { sessionsClosed };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminUnblockAccount(
  actorAccountId: string,
  targetAccountId: string,
): Promise<void> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);

  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      anonymized_at: Date | null;
    }>(
      `SELECT id, anonymized_at FROM accounts WHERE id = $1 FOR UPDATE`,
      [targetAccountId],
    );
    if (!rows[0]) {
      throw httpError("Player not found", 404);
    }
    if (rows[0].anonymized_at) {
      throw httpError("A closed account cannot be unblocked", 400);
    }
    await client.query(
      `UPDATE accounts
       SET blocked_at = NULL, updated_at = now()
       WHERE id = $1`,
      [targetAccountId],
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "unblock_account",
      targetAccountId,
      targetNick: nick,
      detail: {},
    });
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminDeleteAccount(
  actorAccountId: string,
  targetAccountId: string,
  confirmIdentity: string,
  confirmPhrase: string,
): Promise<void> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);
  if (actorAccountId === targetAccountId) {
    throw httpError("You cannot close your own account", 400);
  }
  if (!isAdminDeleteConfirmPhrase(confirmPhrase)) {
    throw httpError(
      `Type ${ADMIN_DELETE_CONFIRM_PHRASE} to confirm closing the account`,
      400,
    );
  }

  const { rows } = await pool.query<{
    id: string;
    email: string | null;
    nick: string | null;
  }>(
    `SELECT a.id, a.email, p.nick
     FROM accounts a
     LEFT JOIN userfaces_profiles p ON p.account_id = a.id
     WHERE a.id = $1`,
    [targetAccountId],
  );
  const target = rows[0];
  if (!target) {
    throw httpError("Player not found", 404);
  }

  const identity = confirmIdentity.trim();
  const expected = target.nick ?? target.email;
  if (!expected || identity !== expected) {
    throw httpError(
      "Confirmation name does not match this player",
      400,
    );
  }

  // Shared close path (also used by Delete my account and the CLI).
  await anonymizeAccount({
    accountId: targetAccountId,
    actorAccountId,
    actorLabel: "admin",
  });
}

/** Admin kick: bypasses group-attack preparation lock. */
export async function adminKickFromSyndicate(
  actorAccountId: string,
  targetAccountId: string,
): Promise<{ ok: true; syndicateId: string }> {
  await assertAdminAccount(actorAccountId);
  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mem = await syndicateInternal.membershipOf(client, targetAccountId);
    if (!mem) {
      throw httpError("Player is not in a syndicate", 404);
    }
    if (mem.role === "leader") {
      throw httpError(
        "Cannot kick the leader; dissolve or transfer first",
        400,
      );
    }
    const syn = await syndicateInternal.loadSyndicate(client, mem.syndicate_id);
    if (syn.vice_account_id === targetAccountId) {
      await client.query(
        `UPDATE syndicates SET vice_account_id = NULL, updated_at = now()
         WHERE id = $1`,
        [mem.syndicate_id],
      );
    }
    await client.query(
      `DELETE FROM syndicate_group_attack_slots
       WHERE account_id = $1
         AND attack_id IN (
           SELECT id FROM syndicate_group_attacks
           WHERE syndicate_id = $2 AND status = 'recruiting'
         )`,
      [targetAccountId, mem.syndicate_id],
    );
    await client.query(
      `DELETE FROM syndicate_members
       WHERE syndicate_id = $1 AND account_id = $2`,
      [mem.syndicate_id, targetAccountId],
    );
    await client.query(
      `UPDATE player_state
       SET syndicate_leave_cooldown_until = now() + interval '48 hours',
           updated_at = now()
       WHERE account_id = $1`,
      [targetAccountId],
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "syndicate_kick",
      targetAccountId,
      targetNick: nick,
      detail: { syndicateId: mem.syndicate_id, syndicateName: syn.name },
    });
    await client.query("COMMIT");
    return { ok: true, syndicateId: mem.syndicate_id };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Admin dissolve: burns vault/data even during preparation. */
export async function adminDissolveSyndicate(
  actorAccountId: string,
  targetAccountId: string,
): Promise<{ ok: true; syndicateId: string }> {
  await assertAdminAccount(actorAccountId);
  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mem = await syndicateInternal.membershipOf(client, targetAccountId);
    if (!mem) {
      throw httpError("Player is not in a syndicate", 404);
    }
    await syndicateInternal.dissolveSyndicate(
      client,
      mem.syndicate_id,
      "admin_dissolve",
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "syndicate_dissolve",
      targetAccountId,
      targetNick: nick,
      detail: { syndicateId: mem.syndicate_id },
    });
    await client.query("COMMIT");
    return { ok: true, syndicateId: mem.syndicate_id };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminPurgeSyndicateChat(
  actorAccountId: string,
  targetAccountId: string,
): Promise<{ ok: true; deleted: number }> {
  await assertAdminAccount(actorAccountId);
  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mem = await syndicateInternal.membershipOf(client, targetAccountId);
    if (!mem) {
      throw httpError("Player is not in a syndicate", 404);
    }
    const deleted = await client.query(
      `DELETE FROM syndicate_chat_messages WHERE syndicate_id = $1`,
      [mem.syndicate_id],
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "syndicate_purge_chat",
      targetAccountId,
      targetNick: nick,
      detail: {
        syndicateId: mem.syndicate_id,
        deleted: deleted.rowCount ?? 0,
      },
    });
    await client.query("COMMIT");
    return { ok: true, deleted: deleted.rowCount ?? 0 };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminDeleteSyndicateChatMessage(
  actorAccountId: string,
  messageId: string,
): Promise<{ ok: true }> {
  await assertAdminAccount(actorAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      syndicate_id: string;
      sender_id: string;
    }>(
      `SELECT id, syndicate_id, sender_id FROM syndicate_chat_messages
       WHERE id = $1`,
      [messageId],
    );
    const msg = rows[0];
    if (!msg) {
      throw httpError("Chat message not found", 404);
    }
    await client.query(`DELETE FROM syndicate_chat_messages WHERE id = $1`, [
      messageId,
    ]);
    const nick = await resolveNick(msg.sender_id);
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "syndicate_delete_chat_message",
      targetAccountId: msg.sender_id,
      targetNick: nick,
      detail: { messageId, syndicateId: msg.syndicate_id },
    });
    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminMuteSyndicateChat(
  actorAccountId: string,
  targetAccountId: string,
): Promise<{ ok: true; mutedUntil: string }> {
  await assertAdminAccount(actorAccountId);
  const nick = await resolveNick(targetAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mem = await syndicateInternal.membershipOf(client, targetAccountId);
    if (!mem) {
      throw httpError("Player is not in a syndicate", 404);
    }
    const quiet = await client.query<{ level: number }>(
      `SELECT level FROM syndicate_upgrades
       WHERE syndicate_id = $1 AND upgrade_id = 'quiet_channel'`,
      [mem.syndicate_id],
    );
    const mutedUntil = new Date(
      Date.now() + syndicateChatMuteMs(quiet.rows[0]?.level ?? 0),
    );
    await client.query(
      `INSERT INTO syndicate_chat_mutes (
         syndicate_id, muted_account_id, muted_by_account_id, muted_until
       ) VALUES ($1, $2, $3, $4)
       ON CONFLICT (syndicate_id, muted_account_id) DO UPDATE
         SET muted_by_account_id = EXCLUDED.muted_by_account_id,
             muted_until = EXCLUDED.muted_until,
             created_at = now()`,
      [mem.syndicate_id, targetAccountId, actorAccountId, mutedUntil],
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "syndicate_mute_chat",
      targetAccountId,
      targetNick: nick,
      detail: {
        syndicateId: mem.syndicate_id,
        mutedUntil: mutedUntil.toISOString(),
      },
    });
    await client.query("COMMIT");
    return { ok: true, mutedUntil: mutedUntil.toISOString() };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Set absolute ServerHub levels for a player or labeled bot. No money moves.
 * Keeps the purchase invariants: Disk at least 1 means a server, and the
 * memory cap never shrinks below data already stored.
 */
export async function adminSetServerLevels(
  actorAccountId: string,
  targetAccountId: string,
  levels: AdminSetServerLevelsRequest,
): Promise<AdminSetServerLevelsResponse> {
  await assertAdminAccount(actorAccountId);
  await assertPlayerTarget(targetAccountId);
  const invalid = adminServerLevelsError(levels);
  if (invalid) {
    throw httpError(invalid, 400);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      anonymized_at: Date | null;
      memory_used: number;
      memory_level: number;
      power_level: number;
      speed_level: number;
      security_level: number;
      loot_level: number;
    }>(
      `SELECT a.anonymized_at, ps.memory_used, ps.memory_level, ps.power_level,
              ps.speed_level, ps.security_level, ps.loot_level
       FROM player_state ps
       JOIN accounts a ON a.id = ps.account_id
       WHERE ps.account_id = $1
       FOR UPDATE OF ps`,
      [targetAccountId],
    );
    const row = rows[0];
    if (!row) {
      throw httpError("Player state missing", 404);
    }
    if (row.anonymized_at) {
      throw httpError("Closed accounts cannot be edited", 400);
    }

    const previous: AdminSetServerLevelsRequest = {
      memoryLevel: row.memory_level,
      powerLevel: row.power_level,
      speedLevel: row.speed_level,
      securityLevel: row.security_level,
      lootLevel: row.loot_level,
    };
    const next: AdminSetServerLevelsRequest = {
      memoryLevel: levels.memoryLevel,
      powerLevel: levels.powerLevel,
      speedLevel: levels.speedLevel,
      securityLevel: levels.securityLevel,
      lootLevel: levels.lootLevel,
    };
    const hasServer = next.memoryLevel >= 1;
    const memoryCap = Math.max(
      memoryCapForLevel(next.memoryLevel),
      row.memory_used,
    );

    await client.query(
      `UPDATE player_state
       SET has_server = $2,
           memory_level = $3,
           memory_cap = $4,
           power_level = $5,
           speed_level = $6,
           security_level = $7,
           loot_level = $8,
           updated_at = now()
       WHERE account_id = $1`,
      [
        targetAccountId,
        hasServer,
        next.memoryLevel,
        memoryCap,
        next.powerLevel,
        next.speedLevel,
        next.securityLevel,
        next.lootLevel,
      ],
    );
    // A level reached before this edit may not have been recorded yet.
    await endNewbieShieldForServerLevels(targetAccountId, previous, client);
    await endNewbieShieldForServerLevels(targetAccountId, next, client);
    await writeAudit(client, {
      actorAccountId,
      actorLabel: "admin",
      action: "set_server_levels",
      targetAccountId,
      targetNick: await resolveNick(targetAccountId),
      detail: { previous, levels: next, hasServer, memoryCap },
    });
    await client.query("COMMIT");
    return { ok: true, hasServer, memoryCap, previous, levels: next };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Change a living player's or labeled bot's UserFaces name.
 * Players keep the normal nick rules. Bots may keep the `-bot` suffix or
 * drop it for a normal name; `accounts.is_bot` stays the bot label.
 */
export async function adminRenameNick(
  actorAccountId: string,
  targetAccountId: string,
  nickRaw: string,
): Promise<{ nick: string }> {
  await assertAdminAccount(actorAccountId);
  return renameNick(actorAccountId, "admin", targetAccountId, nickRaw);
}

/** Server command line rename (no admin session); audited as `cli`. */
export async function cliRenameNick(
  targetAccountId: string,
  nickRaw: string,
): Promise<{ nick: string }> {
  return renameNick(null, "cli", targetAccountId, nickRaw);
}

async function renameNick(
  actorAccountId: string | null,
  actorLabel: "admin" | "cli",
  targetAccountId: string,
  nickRaw: string,
): Promise<{ nick: string }> {
  await assertPlayerTarget(targetAccountId);

  const { rows: accRows } = await pool.query<{
    anonymized_at: Date | null;
    is_bot: boolean;
  }>(
    `SELECT anonymized_at, is_bot FROM accounts WHERE id = $1`,
    [targetAccountId],
  );
  const acc = accRows[0];
  if (!acc) {
    throw httpError("Player not found", 404);
  }
  if (acc.anonymized_at) {
    throw httpError("Closed accounts cannot be renamed", 400);
  }

  let nick: string;
  try {
    nick =
      acc.is_bot && /-bot$/i.test(nickRaw.trim())
        ? validatePlayerBotNick(nickRaw)
        : validateNick(nickRaw);
  } catch (err) {
    if (err instanceof SocialError) {
      throw httpError(err.message, err.statusCode);
    }
    throw err;
  }

  const previous = await resolveNick(targetAccountId);
  if (!previous) {
    throw httpError("Player has no UserFaces profile", 400);
  }
  if (previous === nick) {
    return { nick };
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: taken } = await client.query<{ account_id: string }>(
      `SELECT account_id FROM userfaces_profiles
       WHERE nick_lower = lower($1) AND account_id <> $2
       FOR UPDATE`,
      [nick, targetAccountId],
    );
    if (taken.length > 0) {
      throw httpError("Nick already taken", 409);
    }
    await client.query(
      `UPDATE userfaces_profiles
       SET nick = $2, nick_lower = lower($2), updated_at = now()
       WHERE account_id = $1`,
      [targetAccountId, nick],
    );
    await writeAudit(client, {
      actorAccountId,
      actorLabel,
      action: "rename_nick",
      targetAccountId,
      targetNick: nick,
      detail: { previousNick: previous, nick },
    });
    await client.query("COMMIT");
  } catch (err: unknown) {
    await client.query("ROLLBACK");
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : "";
    if (code === "23505") {
      throw httpError("Nick already taken", 409);
    }
    throw err;
  } finally {
    client.release();
  }

  const profile = await getProfileByAccountId(targetAccountId);
  if (profile) {
    sendToAccount(targetAccountId, {
      type: "userfaces.profile",
      nick: profile.nick,
      avatarUrl: profile.avatarUrl ?? "",
      avatarId: profile.avatarId ?? null,
    });
  }
  return { nick };
}
