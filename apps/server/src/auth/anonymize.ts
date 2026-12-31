/**
 * Close an account and strip personal data. The unique internal name
 * becomes "deleted" (or deleted2, deleted3). Other players do not see it.
 */
import { randomBytes } from "node:crypto";
import {
  ACCOUNT_DELETE_CONFIRM_PHRASE,
  GAMBERO_ACCOUNT_ID,
  isAccountDeleteConfirmPhrase,
  formatMoney,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { autoCloseCompanyInTransaction } from "../economy/entrepeniourActions.js";
import { clearRunFieldsSql } from "../economy/aiAgentsTypes.js";
import { clearHelperRunFieldsSql } from "../economy/aiHelpersTypes.js";
import { detachAccountForDeletion } from "../economy/syndicate.js";
import { recrownFigaChampionIfClosed } from "../economy/figa.js";
import { cancelRunningManualHacksInTransaction } from "../h4ck/jobs.js";
import { createNotification } from "../notifications/service.js";
import { closeAccountSockets } from "../realtime/hub.js";
import { forgetAuthEmailCounters } from "./rateLimit.js";
import { hashPassword, verifyPassword } from "./crypto.js";

export interface AnonymizeResult {
  publicName: string;
  company: "none" | "left" | "transferred" | "closed";
  syndicate: "none" | "left" | "succeeded" | "dissolved";
}

function httpError(message: string, statusCode: number, code?: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

async function nextDeletedNick(client: PoolClient): Promise<string> {
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtext('h4ck-anonymize-nick')::bigint)`,
  );
  const { rows } = await client.query<{ nick_lower: string }>(
    `SELECT nick_lower FROM userfaces_profiles
     WHERE nick_lower = 'deleted' OR nick_lower ~ '^deleted[0-9]+$'
     FOR UPDATE`,
  );
  const taken = new Set(rows.map((row) => row.nick_lower));
  if (!taken.has("deleted")) return "deleted";
  for (let n = 2; n < 100_000; n += 1) {
    const candidate = `deleted${n}`;
    if (candidate.length > 24) break;
    if (!taken.has(candidate)) return candidate;
  }
  throw httpError("No anonymous name left", 500);
}

async function releaseCompany(
  client: PoolClient,
  accountId: string,
): Promise<{
  outcome: AnonymizeResult["company"];
  heirAccountId: string | null;
  companyName: string | null;
}> {
  const { rows: owned } = await client.query<{
    id: string;
    name: string;
    cash: string;
  }>(
    `SELECT id, name, cash::text
     FROM player_companies
     WHERE owner_account_id = $1
     FOR UPDATE`,
    [accountId],
  );
  const company = owned[0];
  if (company) {
    const { rows: others } = await client.query<{ account_id: string }>(
      `SELECT account_id
       FROM company_employees
       WHERE company_id = $1 AND account_id <> $2
       ORDER BY joined_at ASC, account_id ASC`,
      [company.id, accountId],
    );
    const heir = others[0];
    if (!heir) {
      const gameDay = getGlobalClock(new Date()).gameDayUtc;
      await autoCloseCompanyInTransaction(
        client,
        {
          id: company.id,
          owner_account_id: accountId,
          name: company.name,
          cash: company.cash,
        },
        gameDay,
        // The red-cash notice does not describe an account close, and a
        // second connection would wait on this account row lock.
        false,
      );
      return { outcome: "closed", heirAccountId: null, companyName: company.name };
    }

    await client.query(
      `UPDATE player_companies
       SET owner_account_id = $2, updated_at = now()
       WHERE id = $1`,
      [company.id, heir.account_id],
    );
    await client.query(
      `DELETE FROM company_employees
       WHERE company_id = $1 AND account_id = $2`,
      [company.id, accountId],
    );
    await client.query(
      `UPDATE company_employees
       SET is_founder = TRUE, updated_at = now()
       WHERE company_id = $1 AND account_id = $2`,
      [company.id, heir.account_id],
    );
    return {
      outcome: "transferred",
      heirAccountId: heir.account_id,
      companyName: company.name,
    };
  }

  const { rows: jobs } = await client.query<{ company_id: string }>(
    `SELECT company_id FROM company_employees
     WHERE account_id = $1
     FOR UPDATE`,
    [accountId],
  );
  if (jobs[0]) {
    await client.query(
      `DELETE FROM company_employees WHERE account_id = $1`,
      [accountId],
    );
    return { outcome: "left", heirAccountId: null, companyName: null };
  }
  return { outcome: "none", heirAccountId: null, companyName: null };
}

async function cancelOpenListings(
  client: PoolClient,
  accountId: string,
): Promise<number> {
  const { rowCount } = await client.query(
    `UPDATE market_listings
     SET status = 'cancelled'
     WHERE seller_account_id = $1 AND status = 'active'`,
    [accountId],
  );
  return rowCount ?? 0;
}

async function cancelOpenBounties(
  client: PoolClient,
  accountId: string,
): Promise<number> {
  const { rows } = await client.query<{
    id: string;
    escrow_amount: string;
    subject_label: string;
    data_qty: number;
  }>(
    `SELECT id, escrow_amount::text, subject_label, data_qty
     FROM market_bounties
     WHERE poster_account_id = $1 AND status = 'active'
     FOR UPDATE`,
    [accountId],
  );
  for (const row of rows) {
    await client.query(
      `UPDATE market_bounties SET status = 'cancelled' WHERE id = $1`,
      [row.id],
    );
    const escrow = Number(row.escrow_amount);
    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        escrow,
        "bounty_refund",
        `BigBlackMarket bounty cancelled: ${row.subject_label} x${row.data_qty}`,
      );
    }
  }
  return rows.length;
}

async function cancelOpenAmarketOrders(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  const { rows: listings } = await client.query<{
    id: string;
    card_id: string;
    qty: number;
  }>(
    `SELECT id, card_id, qty
     FROM amarket_card_listings
     WHERE seller_account_id = $1 AND status = 'active'
     FOR UPDATE`,
    [accountId],
  );
  for (const row of listings) {
    await client.query(
      `UPDATE amarket_card_listings SET status = 'cancelled' WHERE id = $1`,
      [row.id],
    );
    await client.query(
      `UPDATE amarket_holdings
       SET listed_qty = GREATEST(0, listed_qty - $3)
       WHERE account_id = $1 AND card_id = $2`,
      [accountId, row.card_id, row.qty],
    );
  }

  const { rows: bounties } = await client.query<{
    id: string;
    escrow_amount: string;
    card_id: string;
    qty: number;
  }>(
    `SELECT id, escrow_amount::text, card_id, qty
     FROM amarket_card_bounties
     WHERE poster_account_id = $1 AND status = 'active'
     FOR UPDATE`,
    [accountId],
  );
  for (const row of bounties) {
    await client.query(
      `UPDATE amarket_card_bounties SET status = 'cancelled' WHERE id = $1`,
      [row.id],
    );
    const escrow = Number(row.escrow_amount);
    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        escrow,
        "amarket_bounty_refund",
        `BigBlackMarket bounty cancelled · ${row.card_id} ×${formatMoney(Number(row.qty))}`,
      );
    }
  }
}

async function stopAgents(client: PoolClient, accountId: string): Promise<number> {
  await client.query(
    `UPDATE hack_jobs
     SET status = 'failed',
         completed_at = now(),
         result_json = jsonb_build_object('ok', false, 'reason', 'agent_stopped')
     WHERE attacker_id = $1 AND agent_id IS NOT NULL AND status = 'running'`,
    [accountId],
  );
  const { rowCount } = await client.query(
    `UPDATE ai_agents
     SET ${clearRunFieldsSql()},
         stop_reason = 'account_closed'
     WHERE account_id = $1 AND status = 'active'`,
    [accountId],
  );
  await client.query(
    `UPDATE hack_jobs
     SET status = 'failed',
         completed_at = now(),
         result_json = jsonb_build_object('ok', false, 'reason', 'helper_stopped')
     WHERE attacker_id = $1 AND helper_id IS NOT NULL AND status = 'running'`,
    [accountId],
  );
  await client.query(
    `UPDATE ai_helpers
     SET ${clearHelperRunFieldsSql()},
         stop_reason = 'account_closed'
     WHERE account_id = $1 AND status = 'active'`,
    [accountId],
  );
  return rowCount ?? 0;
}

/**
 * Close a player account and wipe personal data in place.
 * Reused by Delete my account, Admin, and the CLI. NPC mailbox rows
 * (accounts.is_npc) are refused.
 */
export async function anonymizeAccount(opts: {
  accountId: string;
  actorAccountId: string | null;
  actorLabel: string;
}): Promise<AnonymizeResult> {
  if (opts.accountId === GAMBERO_ACCOUNT_ID) {
    throw httpError("This account cannot be closed", 400, "SYSTEM_ACCOUNT");
  }

  const replacementHash = await hashPassword(randomBytes(32).toString("hex"));
  const client = await pool.connect();
  let result: AnonymizeResult | null = null;
  let heirNotice: { accountId: string; companyName: string } | null = null;
  let previousEmail: string | null = null;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      email: string | null;
      is_npc: boolean;
      anonymized_at: Date | null;
      nick: string | null;
    }>(
      `SELECT a.id, a.email, a.is_npc, a.anonymized_at, p.nick
       FROM accounts a
       LEFT JOIN userfaces_profiles p ON p.account_id = a.id
       WHERE a.id = $1
       FOR UPDATE OF a`,
      [opts.accountId],
    );
    const account = rows[0];
    if (!account) {
      throw httpError("Player not found", 404);
    }
    if (account.is_npc) {
      throw httpError("This account cannot be closed", 400, "SYSTEM_ACCOUNT");
    }
    if (account.anonymized_at) {
      throw httpError("This account is already closed", 400, "ALREADY_CLOSED");
    }
    previousEmail = account.email;

    const syndicate = await detachAccountForDeletion(client, opts.accountId);
    const company = await releaseCompany(client, opts.accountId);
    if (company.heirAccountId && company.companyName) {
      heirNotice = {
        accountId: company.heirAccountId,
        companyName: company.companyName,
      };
    }

    await cancelOpenListings(client, opts.accountId);
    await cancelOpenBounties(client, opts.accountId);
    await cancelOpenAmarketOrders(client, opts.accountId);
    const { cancelClosedAccountVirusBounties } = await import(
      "../economy/virusBounty.js"
    );
    await cancelClosedAccountVirusBounties(client, opts.accountId);
    await client.query(
      `UPDATE viruses
       SET status = CASE
             WHEN camouflaged_at IS NOT NULL THEN 'camouflaged'
             ELSE 'ready'
           END,
           listing_price = NULL,
           listing_expires_at = NULL,
           updated_at = now()
       WHERE owner_account_id = $1
         AND status = 'listed_market'`,
      [opts.accountId],
    );
    await client.query(
      `UPDATE virus_infections
       SET active = FALSE, removed_at = now()
       WHERE active = TRUE
         AND (
           creator_account_id = $1
           OR infector_account_id = $1
           OR victim_account_id = $1
         )`,
      [opts.accountId],
    );
    await cancelRunningManualHacksInTransaction(client, opts.accountId);
    await stopAgents(client, opts.accountId);

    await client.query(
      `UPDATE figa_runs SET client_ip = 'removed'
       WHERE account_id = $1`,
      [opts.accountId],
    );
    await client.query(`DELETE FROM sessions WHERE account_id = $1`, [
      opts.accountId,
    ]);
    await client.query(
      `DELETE FROM account_email_tokens WHERE account_id = $1`,
      [opts.accountId],
    );
    await client.query(
      `UPDATE syndicate_invites
       SET status = 'revoked', resolved_at = now()
       WHERE status = 'pending'
         AND (invitee_account_id = $1 OR invited_by_account_id = $1)`,
      [opts.accountId],
    );
    await client.query(
      `UPDATE syndicate_join_requests
       SET status = 'revoked', resolved_at = now()
       WHERE applicant_account_id = $1 AND status = 'pending'`,
      [opts.accountId],
    );
    await client.query(
      `UPDATE company_job_applications
       SET status = 'cancelled', updated_at = now()
       WHERE applicant_account_id = $1 AND status = 'pending'`,
      [opts.accountId],
    );

    const publicName = await nextDeletedNick(client);
    await client.query(
      `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio, avatar_id)
       VALUES ($1, $2, lower($2), '', NULL)
       ON CONFLICT (account_id) DO UPDATE
       SET nick = EXCLUDED.nick,
           nick_lower = EXCLUDED.nick_lower,
           bio = '',
           avatar_id = NULL,
           updated_at = now()`,
      [opts.accountId, publicName],
    );

    await client.query(
      `UPDATE accounts
       SET email = NULL,
           password_hash = $2,
           google_sub = NULL,
           apple_sub = NULL,
           is_admin = FALSE,
           blocked_at = COALESCE(blocked_at, now()),
           anonymized_at = now(),
           updated_at = now()
       WHERE id = $1`,
      [opts.accountId, replacementHash],
    );
    await recrownFigaChampionIfClosed(client);
    await client.query(
      `DELETE FROM installed_apps
       WHERE account_id = $1 AND app_id = 'admin'`,
      [opts.accountId],
    );

    await client.query(
      `INSERT INTO admin_audit_log (
         actor_account_id, actor_label, action,
         target_account_id, target_nick, detail
       ) VALUES ($1, $2, 'delete_account', $3, $4, $5::jsonb)`,
      [
        opts.actorAccountId,
        opts.actorLabel,
        opts.accountId,
        account.nick,
        JSON.stringify({
          anonymized: true,
          previousNick: account.nick,
          publicName,
          company: company.outcome,
          syndicate,
        }),
      ],
    );

    await client.query("COMMIT");
    result = {
      publicName,
      company: company.outcome,
      syndicate,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  closeAccountSockets(opts.accountId);
  if (previousEmail) {
    await forgetAuthEmailCounters(previousEmail);
  }
  if (heirNotice) {
    try {
      await createNotification(heirNotice.accountId, {
        kind: "system",
        title: "You now own the company",
        body: `${heirNotice.companyName} is yours. The previous owner closed their account.`,
        href: { app: "entrepeniour" },
      });
    } catch {
      /* notice must not undo a closed account */
    }
  }
  if (!result) {
    throw httpError("Account close failed", 500);
  }
  return result;
}

export async function deleteOwnAccount(
  accountId: string,
  password: string,
  confirmPhrase: string,
): Promise<AnonymizeResult> {
  if (!isAccountDeleteConfirmPhrase(confirmPhrase)) {
    throw httpError(
      `Type ${ACCOUNT_DELETE_CONFIRM_PHRASE} to confirm.`,
      400,
      "CONFIRM_PHRASE",
    );
  }
  const { rows } = await pool.query<{
    password_hash: string;
    anonymized_at: Date | null;
  }>(
    `SELECT password_hash, anonymized_at FROM accounts WHERE id = $1`,
    [accountId],
  );
  const account = rows[0];
  if (!account || account.anonymized_at) {
    throw httpError("This account is already closed", 400, "ALREADY_CLOSED");
  }
  const ok = await verifyPassword(password, account.password_hash);
  if (!ok) {
    throw httpError("Password does not match.", 400, "BAD_PASSWORD");
  }
  return anonymizeAccount({
    accountId,
    actorAccountId: accountId,
    actorLabel: "self",
  });
}
