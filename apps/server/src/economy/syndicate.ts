/**
 * Syndicate Coordinator: roster, invites, vault deposits, succession, dissolve.
 * Group attacks / upgrades / chat land in follow-up modules on the same tables.
 */
import {
  SYNDICATE_COORDINATOR_APP_ID,
  SYNDICATE_COORDINATOR_PRICE,
  SYNDICATE_CREATE_COST,
  SYNDICATE_DISCOUNT_CAP,
  SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY,
  SYNDICATE_GROUP_ATTACK_SLOTS_NATION,
  SYNDICATE_GROUP_STEAL_QTY_MAX,
  SYNDICATE_GROUP_STEAL_QTY_MIN,
  SYNDICATE_INVITE_TTL_MS,
  SYNDICATE_LEAVE_COOLDOWN_MS,
  SYNDICATE_LEADER_ABSENCE_MS,
  SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS,
  SYNDICATE_MAX_MEMBERS,
  SYNDICATE_MAX_PENDING_INVITES,
  SYNDICATE_MAX_PENDING_JOIN_REQUESTS,
  SYNDICATE_SUCCESSION_ACTIVE_MS,
  SYNDICATE_AVAILABLE_UPGRADE_IDS,
  SYNDICATE_UPGRADE_BLURBS,
  SYNDICATE_UPGRADE_MAX_LEVEL,
  SYNDICATE_UPGRADE_NAMES,
  SYNDICATE_VAULT_LOOT_SHARE_OPTIONS,
  emptySyndicateUpgradeLevels,
  isSyndicateVaultLootShare,
  syndicateUpgradeIsCosmetic,
  syndicateUpgradeNextCost,
  validateSyndicateName,
  type SyndicateInviteView,
  type SyndicateJoinRequestView,
  type SyndicateMemberView,
  type SyndicateRole,
  type SyndicateSearchHit,
  type SyndicateStatusResponse,
  type SyndicateUpgradeView,
  type SyndicateVaultLootShare,
  type SyndicateView,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { createNotification } from "../notifications/service.js";
import { isGamberoNick } from "../gambero/service.js";
import { getProfileByAccountId, getProfileByNick } from "../social/profile.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyLessThan } from "./moneySafe.js";
import { isAppInstalled } from "./store.js";

function fail(message: string, statusCode: number, code: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

async function requireInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(
    accountId,
    SYNDICATE_COORDINATOR_APP_ID,
  );
  if (!installed) {
    fail(
      "Install Syndicate Coordinator from the Store first",
      403,
      "SYNDICATE_NOT_INSTALLED",
    );
  }
}

interface MemberRow {
  syndicate_id: string;
  account_id: string;
  role: SyndicateRole;
  joined_at: Date;
  last_seen_at: Date;
  chat_last_read_at: Date | null;
  nick: string | null;
}

interface SyndicateRow {
  id: string;
  name: string;
  leader_account_id: string;
  vice_account_id: string | null;
  vault_money: string;
  vault_loot_share_pct: number;
  status: string;
  leader_last_seen_at: Date;
  created_at: Date;
}

async function membershipOf(
  client: PoolClient,
  accountId: string,
): Promise<MemberRow | null> {
  const { rows } = await client.query<MemberRow>(
    `SELECT m.syndicate_id, m.account_id, m.role, m.joined_at, m.last_seen_at,
            m.chat_last_read_at, p.nick
     FROM syndicate_members m
     JOIN syndicates s ON s.id = m.syndicate_id AND s.status = 'active'
     LEFT JOIN userfaces_profiles p ON p.account_id = m.account_id
     WHERE m.account_id = $1`,
    [accountId],
  );
  return rows[0] ?? null;
}

async function loadSyndicate(
  client: PoolClient,
  syndicateId: string,
): Promise<SyndicateRow> {
  const { rows } = await client.query<SyndicateRow>(
    `SELECT id, name, leader_account_id, vice_account_id,
            vault_money::text AS vault_money, vault_loot_share_pct, status,
            leader_last_seen_at, created_at
     FROM syndicates
     WHERE id = $1`,
    [syndicateId],
  );
  const row = rows[0];
  if (!row || row.status !== "active") {
    fail("Syndicate not found", 404, "SYNDICATE_NOT_FOUND");
  }
  return row;
}

async function countOpenGroupAttacks(
  client: PoolClient,
  syndicateId: string,
): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM syndicate_group_attacks
     WHERE syndicate_id = $1
       AND status IN ('recruiting', 'preparing', 'running')`,
    [syndicateId],
  );
  return Number(rows[0]?.n ?? 0);
}

async function hasPrepLock(
  client: PoolClient,
  syndicateId: string,
): Promise<boolean> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM syndicate_group_attacks
     WHERE syndicate_id = $1 AND status = 'preparing'`,
    [syndicateId],
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

async function hasRunningLock(
  client: PoolClient,
  syndicateId: string,
): Promise<boolean> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM syndicate_group_attacks
     WHERE syndicate_id = $1 AND status = 'running'`,
    [syndicateId],
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

async function applyVaultDelta(
  client: PoolClient,
  syndicateId: string,
  amount: number,
  kind: string,
  memo: string,
  accountId: string | null,
): Promise<number> {
  if (!Number.isInteger(amount) || amount === 0) {
    fail("Vault delta must be a non-zero integer", 400, "INVALID_AMOUNT");
  }
  const { rows: beforeRows } = await client.query<{ vault_money: string }>(
    `SELECT vault_money::text AS vault_money
     FROM syndicates
     WHERE id = $1 AND status = 'active'
     FOR UPDATE`,
    [syndicateId],
  );
  const before = beforeRows[0];
  if (!before) fail("Syndicate not found", 404, "SYNDICATE_NOT_FOUND");
  if (amount < 0 && moneyLessThan(before.vault_money, -amount)) {
    fail("Syndicate vault cannot go negative", 400, "INSUFFICIENT_VAULT");
  }
  const { rows } = await client.query<{ vault_money: string }>(
    `UPDATE syndicates
     SET vault_money = vault_money + $2,
         updated_at = now()
     WHERE id = $1 AND status = 'active'
     RETURNING vault_money::text AS vault_money`,
    [syndicateId, amount],
  );
  const row = rows[0];
  if (!row) fail("Syndicate not found", 404, "SYNDICATE_NOT_FOUND");
  await client.query(
    `INSERT INTO syndicate_ledger
       (syndicate_id, account_id, amount, balance_after, kind, memo)
     VALUES ($1, $2, $3, $4::bigint, $5, $6)`,
    [syndicateId, accountId, amount, row.vault_money, kind, memo],
  );
  return Number(row.vault_money);
}

async function loadUpgradeViews(
  client: PoolClient,
  syndicateId: string,
): Promise<SyndicateUpgradeView[]> {
  const { rows } = await client.query<{ upgrade_id: string; level: number }>(
    `SELECT upgrade_id, level FROM syndicate_upgrades WHERE syndicate_id = $1`,
    [syndicateId],
  );
  const levels = emptySyndicateUpgradeLevels();
  for (const row of rows) {
    if (row.upgrade_id in levels) {
      levels[row.upgrade_id as keyof typeof levels] = row.level;
    }
  }
  return SYNDICATE_AVAILABLE_UPGRADE_IDS.map((id) => ({
    id,
    name: SYNDICATE_UPGRADE_NAMES[id],
    blurb: SYNDICATE_UPGRADE_BLURBS[id],
    level: levels[id],
    maxLevel: SYNDICATE_UPGRADE_MAX_LEVEL,
    nextCost: syndicateUpgradeNextCost(id, levels[id]),
    cosmetic: syndicateUpgradeIsCosmetic(id),
  }));
}

async function buildSyndicateView(
  client: PoolClient,
  syndicate: SyndicateRow,
  myRole: SyndicateRole,
): Promise<SyndicateView> {
  const { rows: members } = await client.query<MemberRow>(
    `SELECT m.syndicate_id, m.account_id, m.role, m.joined_at, m.last_seen_at,
            p.nick
     FROM syndicate_members m
     LEFT JOIN userfaces_profiles p ON p.account_id = m.account_id
     JOIN accounts a ON a.id = m.account_id
       AND a.anonymized_at IS NULL
     WHERE m.syndicate_id = $1
     ORDER BY
       CASE m.role WHEN 'leader' THEN 0 WHEN 'vice' THEN 1 ELSE 2 END,
       m.joined_at ASC`,
    [syndicate.id],
  );

  const memberViews: SyndicateMemberView[] = members.map((m) => ({
    accountId: m.account_id,
    nick: m.nick ?? "unknown",
    role: m.role,
    joinedAt: m.joined_at.toISOString(),
    lastSeenAt: m.last_seen_at.toISOString(),
  }));

  const { rows: invites } = await client.query<{
    id: string;
    invitee_account_id: string;
    invitee_nick: string | null;
    invited_by_nick: string | null;
    created_at: Date;
    expires_at: Date;
  }>(
    `SELECT i.id, i.invitee_account_id, i.created_at, i.expires_at,
            pe.nick AS invitee_nick, pb.nick AS invited_by_nick
     FROM syndicate_invites i
     LEFT JOIN userfaces_profiles pe ON pe.account_id = i.invitee_account_id
     LEFT JOIN userfaces_profiles pb ON pb.account_id = i.invited_by_account_id
     WHERE i.syndicate_id = $1
       AND i.status = 'pending'
       AND i.expires_at > now()
       AND EXISTS (
         SELECT 1 FROM accounts ia
         WHERE ia.id = i.invitee_account_id AND ia.anonymized_at IS NULL
       )
       AND EXISTS (
         SELECT 1 FROM accounts ib
         WHERE ib.id = i.invited_by_account_id AND ib.anonymized_at IS NULL
       )
     ORDER BY i.created_at ASC`,
    [syndicate.id],
  );

  const inviteViews: SyndicateInviteView[] = invites.map((i) => ({
    id: i.id,
    inviteeNick: i.invitee_nick ?? "unknown",
    inviteeAccountId: i.invitee_account_id,
    invitedByNick: i.invited_by_nick ?? "unknown",
    createdAt: i.created_at.toISOString(),
    expiresAt: i.expires_at.toISOString(),
  }));

  let joinRequestViews: SyndicateJoinRequestView[] = [];
  if (myRole === "leader" || myRole === "vice") {
    const { rows: joinRows } = await client.query<{
      id: string;
      applicant_account_id: string;
      applicant_nick: string | null;
      created_at: Date;
      expires_at: Date;
    }>(
      `SELECT r.id, r.applicant_account_id, r.created_at, r.expires_at,
              p.nick AS applicant_nick
       FROM syndicate_join_requests r
       LEFT JOIN userfaces_profiles p ON p.account_id = r.applicant_account_id
       WHERE r.syndicate_id = $1
         AND r.status = 'pending'
         AND r.expires_at > now()
         AND EXISTS (
           SELECT 1 FROM accounts aa
           WHERE aa.id = r.applicant_account_id AND aa.anonymized_at IS NULL
         )
       ORDER BY r.created_at ASC`,
      [syndicate.id],
    );
    joinRequestViews = joinRows.map((r) => ({
      id: r.id,
      applicantNick: r.applicant_nick ?? "unknown",
      applicantAccountId: r.applicant_account_id,
      createdAt: r.created_at.toISOString(),
      expiresAt: r.expires_at.toISOString(),
    }));
  }

  const { rows: dataRows } = await client.query<{
    subject_kind: string;
    subject_id: string;
    subject_label: string;
    qty: number;
  }>(
    `SELECT subject_kind, subject_id, subject_label, qty
     FROM syndicate_data_inventory
     WHERE syndicate_id = $1 AND qty > 0
     ORDER BY qty DESC, subject_label ASC`,
    [syndicate.id],
  );

  const upgrades = await loadUpgradeViews(client, syndicate.id);
  const share = syndicate.vault_loot_share_pct;
  const vaultLootSharePct: SyndicateVaultLootShare = isSyndicateVaultLootShare(
    share,
  )
    ? share
    : 0;

  return {
    id: syndicate.id,
    name: syndicate.name,
    leaderAccountId: syndicate.leader_account_id,
    viceAccountId: syndicate.vice_account_id,
    vaultMoney: Number(syndicate.vault_money),
    vaultLootSharePct,
    memberCount: memberViews.length,
    myRole,
    members: memberViews,
    invites: inviteViews,
    joinRequests: joinRequestViews,
    dataInventory: dataRows.map((d) => ({
      subjectKind: d.subject_kind as SyndicateView["dataInventory"][number]["subjectKind"],
      subjectId: d.subject_id,
      subjectLabel: d.subject_label,
      qty: d.qty,
    })),
    upgrades,
    createdAt: syndicate.created_at.toISOString(),
  };
}

async function touchSeen(
  client: PoolClient,
  accountId: string,
  syndicateId: string,
  isLeader: boolean,
): Promise<void> {
  await client.query(
    `UPDATE syndicate_members
     SET last_seen_at = now()
     WHERE syndicate_id = $1 AND account_id = $2`,
    [syndicateId, accountId],
  );
  if (isLeader) {
    await client.query(
      `UPDATE syndicates
       SET leader_last_seen_at = now(), updated_at = now()
       WHERE id = $1`,
      [syndicateId],
    );
  }
}

async function cooldownUntil(
  client: PoolClient,
  accountId: string,
): Promise<Date | null> {
  const { rows } = await client.query<{
    syndicate_leave_cooldown_until: Date | null;
  }>(
    `SELECT syndicate_leave_cooldown_until
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const until = rows[0]?.syndicate_leave_cooldown_until ?? null;
  if (until && until.getTime() > Date.now()) return until;
  return null;
}

async function setLeaveCooldown(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  await client.query(
    `UPDATE player_state
     SET syndicate_leave_cooldown_until = now() + ($2::text || ' milliseconds')::interval,
         updated_at = now()
     WHERE account_id = $1`,
    [accountId, String(SYNDICATE_LEAVE_COOLDOWN_MS)],
  );
}

async function dissolveSyndicate(
  client: PoolClient,
  syndicateId: string,
  reason: string,
): Promise<void> {
  const members = await client.query<{ account_id: string }>(
    `SELECT account_id FROM syndicate_members WHERE syndicate_id = $1`,
    [syndicateId],
  );

  await client.query(
    `UPDATE syndicate_group_attacks
     SET status = 'cancelled',
         cancel_reason = $2,
         settled_at = now(),
         updated_at = now()
     WHERE syndicate_id = $1
       AND status IN ('recruiting', 'preparing', 'running')`,
    [syndicateId, reason],
  );

  await client.query(
    `DELETE FROM syndicate_data_inventory WHERE syndicate_id = $1`,
    [syndicateId],
  );
  await client.query(`DELETE FROM syndicate_upgrades WHERE syndicate_id = $1`, [
    syndicateId,
  ]);
  await client.query(
    `DELETE FROM syndicate_chat_messages WHERE syndicate_id = $1`,
    [syndicateId],
  );
  await client.query(`DELETE FROM syndicate_chat_mutes WHERE syndicate_id = $1`, [
    syndicateId,
  ]);
  await client.query(
    `UPDATE syndicate_invites
     SET status = 'revoked', resolved_at = now()
     WHERE syndicate_id = $1 AND status = 'pending'`,
    [syndicateId],
  );

  await client.query(
    `UPDATE syndicates
     SET status = 'dissolved',
         vault_money = 0,
         dissolved_at = now(),
         updated_at = now(),
         vice_account_id = NULL
     WHERE id = $1`,
    [syndicateId],
  );

  await client.query(`DELETE FROM syndicate_members WHERE syndicate_id = $1`, [
    syndicateId,
  ]);

  for (const m of members.rows) {
    await setLeaveCooldown(client, m.account_id);
    await client.query("SAVEPOINT syndicate_dissolve_notify");
    try {
      await createNotification(
        m.account_id,
        {
          kind: "syndicate_dissolve",
          title: "Syndicate dissolved",
          body: "Your syndicate closed. Vault money and shared data were burned.",
          href: { app: SYNDICATE_COORDINATOR_APP_ID },
          meta: { syndicateId, reason },
        },
        client,
      );
      await client.query("RELEASE SAVEPOINT syndicate_dissolve_notify");
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT syndicate_dissolve_notify");
    }
  }
}

/**
 * Succession / dissolve check for a syndicate whose leader may be absent.
 * Safe to call from status and a periodic worker.
 */
export async function maybeSucceedOrDissolve(
  client: PoolClient,
  syndicateId: string,
): Promise<"ok" | "succeeded" | "dissolved"> {
  const syndicate = await loadSyndicate(client, syndicateId);
  const absentMs = Date.now() - syndicate.leader_last_seen_at.getTime();
  if (absentMs < SYNDICATE_LEADER_ABSENCE_MS) return "ok";

  if (await hasPrepLock(client, syndicateId)) {
    // Voluntary succession blocked in prep; absence succession waits.
    return "ok";
  }

  if (syndicate.vice_account_id) {
    await client.query(
      `UPDATE syndicate_members SET role = 'member'
       WHERE syndicate_id = $1 AND role = 'leader'`,
      [syndicateId],
    );
    await client.query(
      `UPDATE syndicate_members SET role = 'leader'
       WHERE syndicate_id = $1 AND account_id = $2`,
      [syndicateId, syndicate.vice_account_id],
    );
    await client.query(
      `UPDATE syndicates
       SET leader_account_id = $2,
           vice_account_id = NULL,
           leader_last_seen_at = now(),
           updated_at = now()
       WHERE id = $1`,
      [syndicateId, syndicate.vice_account_id],
    );
    await client.query("SAVEPOINT syndicate_succession_notify");
    try {
      await createNotification(syndicate.vice_account_id, {
        kind: "syndicate_succession",
        title: "You are the new leader",
        body: "The previous leader was inactive. You now lead the syndicate.",
        href: { app: SYNDICATE_COORDINATOR_APP_ID },
        meta: { syndicateId },
      });
      await client.query("RELEASE SAVEPOINT syndicate_succession_notify");
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT syndicate_succession_notify");
    }
    return "succeeded";
  }

  const { rows: candidates } = await client.query<{ account_id: string }>(
    `SELECT account_id
     FROM syndicate_members
     WHERE syndicate_id = $1
       AND role = 'member'
       AND last_seen_at > now() - ($2::text || ' milliseconds')::interval
     ORDER BY joined_at ASC
     LIMIT 1`,
    [syndicateId, String(SYNDICATE_SUCCESSION_ACTIVE_MS)],
  );
  const next = candidates[0];
  if (!next) {
    await dissolveSyndicate(client, syndicateId, "leader_absence_no_heir");
    return "dissolved";
  }

  await client.query(
    `UPDATE syndicate_members SET role = 'member'
     WHERE syndicate_id = $1 AND role = 'leader'`,
    [syndicateId],
  );
  await client.query(
    `UPDATE syndicate_members SET role = 'leader'
     WHERE syndicate_id = $1 AND account_id = $2`,
    [syndicateId, next.account_id],
  );
  await client.query(
    `UPDATE syndicates
     SET leader_account_id = $2,
         vice_account_id = NULL,
         leader_last_seen_at = now(),
         updated_at = now()
     WHERE id = $1`,
    [syndicateId, next.account_id],
  );
  await client.query("SAVEPOINT syndicate_succession_notify2");
  try {
    await createNotification(next.account_id, {
      kind: "syndicate_succession",
      title: "You are the new leader",
      body: "The previous leader was inactive. You now lead the syndicate.",
      href: { app: SYNDICATE_COORDINATOR_APP_ID },
      meta: { syndicateId },
    });
    await client.query("RELEASE SAVEPOINT syndicate_succession_notify2");
  } catch {
    await client.query("ROLLBACK TO SAVEPOINT syndicate_succession_notify2");
  }
  return "succeeded";
}

export async function getSyndicateStatus(
  accountId: string,
): Promise<SyndicateStatusResponse> {
  const installed = await isAppInstalled(
    accountId,
    SYNDICATE_COORDINATOR_APP_ID,
  );
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const money = Number(moneyRows[0]?.money ?? 0);
    const cool = await cooldownUntil(client, accountId);

    let membership = await membershipOf(client, accountId);
    if (membership) {
      const outcome = await maybeSucceedOrDissolve(
        client,
        membership.syndicate_id,
      );
      if (outcome === "dissolved") {
        membership = null;
      } else {
        membership = await membershipOf(client, accountId);
      }
    }

    let syndicate: SyndicateView | null = null;
    if (membership) {
      await touchSeen(
        client,
        accountId,
        membership.syndicate_id,
        membership.role === "leader",
      );
      const row = await loadSyndicate(client, membership.syndicate_id);
      syndicate = await buildSyndicateView(client, row, membership.role);
    }

    const { rows: pendingInviteRows } = await client.query<{
      id: string;
      syndicate_id: string;
      syndicate_name: string;
      invited_by_nick: string | null;
      expires_at: Date;
    }>(
      `SELECT i.id, i.syndicate_id, s.name AS syndicate_name, i.expires_at,
              p.nick AS invited_by_nick
       FROM syndicate_invites i
       JOIN syndicates s ON s.id = i.syndicate_id AND s.status = 'active'
       LEFT JOIN userfaces_profiles p ON p.account_id = i.invited_by_account_id
       WHERE i.invitee_account_id = $1
         AND i.status = 'pending'
         AND i.expires_at > now()
         AND EXISTS (
           SELECT 1 FROM accounts ia
           WHERE ia.id = i.invited_by_account_id AND ia.anonymized_at IS NULL
         )
       ORDER BY i.created_at ASC
       LIMIT 1`,
      [accountId],
    );

    const { rows: pendingJoinRows } = await client.query<{
      id: string;
      syndicate_id: string;
      syndicate_name: string;
      expires_at: Date;
    }>(
      `SELECT r.id, r.syndicate_id, s.name AS syndicate_name, r.expires_at
       FROM syndicate_join_requests r
       JOIN syndicates s ON s.id = r.syndicate_id AND s.status = 'active'
       WHERE r.applicant_account_id = $1
         AND r.status = 'pending'
         AND r.expires_at > now()
       ORDER BY r.created_at ASC
       LIMIT 1`,
      [accountId],
    );

    await client.query("COMMIT");

    let chatUnreadCount = 0;
    if (membership && syndicate) {
      const cursor = membership.chat_last_read_at ?? membership.joined_at;
      const { rows: unreadRows } = await pool.query<{ n: string }>(
        `SELECT COUNT(*)::text AS n
         FROM syndicate_chat_messages
         WHERE syndicate_id = $1
           AND sender_id <> $2
           AND created_at > $3`,
        [membership.syndicate_id, accountId, cursor],
      );
      chatUnreadCount = Number(unreadRows[0]?.n ?? 0);
    }

    const pending = pendingInviteRows[0];
    const pendingJoin = pendingJoinRows[0];
    return {
      installed,
      money,
      inSyndicate: syndicate !== null,
      chatUnreadCount,
      cooldownUntil: cool ? cool.toISOString() : null,
      pendingInvite: pending
        ? {
            id: pending.id,
            syndicateId: pending.syndicate_id,
            syndicateName: pending.syndicate_name,
            invitedByNick: pending.invited_by_nick ?? "unknown",
            expiresAt: pending.expires_at.toISOString(),
          }
        : null,
      pendingJoinRequest:
        !syndicate && pendingJoin
          ? {
              id: pendingJoin.id,
              syndicateId: pendingJoin.syndicate_id,
              syndicateName: pendingJoin.syndicate_name,
              expiresAt: pendingJoin.expires_at.toISOString(),
            }
          : null,
      syndicate,
      constants: {
        price: SYNDICATE_COORDINATOR_PRICE,
        createCost: SYNDICATE_CREATE_COST,
        maxMembers: SYNDICATE_MAX_MEMBERS,
        leaveCooldownMs: SYNDICATE_LEAVE_COOLDOWN_MS,
        vaultLootShareOptions: SYNDICATE_VAULT_LOOT_SHARE_OPTIONS,
        maxConcurrentGroupAttacks: SYNDICATE_MAX_CONCURRENT_GROUP_ATTACKS,
        groupAttackSlotsCompany: SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY,
        groupAttackSlotsNation: SYNDICATE_GROUP_ATTACK_SLOTS_NATION,
        groupStealQtyMin: SYNDICATE_GROUP_STEAL_QTY_MIN,
        groupStealQtyMax: SYNDICATE_GROUP_STEAL_QTY_MAX,
        discountCap: SYNDICATE_DISCOUNT_CAP,
      },
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function createSyndicate(
  accountId: string,
  nameRaw: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const name = validateSyndicateName(nameRaw);
  const profile = await getProfileByAccountId(accountId);
  if (!profile) {
    fail(
      "Set a UserFaces nick before creating a syndicate",
      400,
      "NICK_REQUIRED",
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cool = await cooldownUntil(client, accountId);
    if (cool) {
      fail(
        "Leave cooldown is still active",
        409,
        "SYNDICATE_LEAVE_COOLDOWN",
      );
    }
    const existing = await membershipOf(client, accountId);
    if (existing) {
      fail("Already in a syndicate", 409, "ALREADY_IN_SYNDICATE");
    }

    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text AS money FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const wallet = Number(moneyRows[0]?.money ?? 0);
    if (moneyLessThan(wallet, SYNDICATE_CREATE_COST)) {
      fail(
        "Not enough money to found a syndicate",
        409,
        "INSUFFICIENT_FUNDS",
      );
    }

    await applyMoneyDelta(
      client,
      accountId,
      -SYNDICATE_CREATE_COST,
      "syndicate_create",
      "Found syndicate",
    );

    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO syndicates (name, name_lower, leader_account_id)
       VALUES ($1, lower($1), $2)
       RETURNING id`,
      [name, accountId],
    );
    const syndicateId = rows[0]!.id;
    await client.query(
      `INSERT INTO syndicate_members (syndicate_id, account_id, role)
       VALUES ($1, $2, 'leader')`,
      [syndicateId, accountId],
    );
    await client.query(
      `UPDATE syndicate_join_requests
       SET status = 'revoked', resolved_at = now()
       WHERE applicant_account_id = $1 AND status = 'pending'`,
      [accountId],
    );
    await client.query(
      `UPDATE syndicate_invites
       SET status = 'revoked', resolved_at = now()
       WHERE invitee_account_id = $1 AND status = 'pending'`,
      [accountId],
    );
    await client.query("COMMIT");
  } catch (err: unknown) {
    await client.query("ROLLBACK");
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "23505"
    ) {
      fail("Syndicate name already taken", 409, "SYNDICATE_NAME_TAKEN");
    }
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function inviteToSyndicate(
  accountId: string,
  nickRaw: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  if (isGamberoNick(nickRaw)) {
    fail("Cannot invite an NPC into a syndicate", 400, "NPC_NOT_INVITABLE");
  }
  const invitee = await getProfileByNick(nickRaw);
  if (!invitee) {
    fail("No player with that UserFaces nick", 404, "NICK_NOT_FOUND");
  }
  if (invitee.accountId === accountId) {
    fail("Cannot invite yourself", 400, "CANNOT_INVITE_SELF");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || (me.role !== "leader" && me.role !== "vice")) {
      fail("Only the leader or Vice can invite", 403, "SYNDICATE_FORBIDDEN");
    }

    const { rows: countRows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM syndicate_members WHERE syndicate_id = $1`,
      [me.syndicate_id],
    );
    if (Number(countRows[0]?.n ?? 0) >= SYNDICATE_MAX_MEMBERS) {
      fail("Syndicate is full", 409, "SYNDICATE_FULL");
    }

    const { rows: pendingCount } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n
       FROM syndicate_invites
       WHERE syndicate_id = $1 AND status = 'pending' AND expires_at > now()`,
      [me.syndicate_id],
    );
    if (Number(pendingCount[0]?.n ?? 0) >= SYNDICATE_MAX_PENDING_INVITES) {
      fail("Too many pending invites", 409, "TOO_MANY_INVITES");
    }

    const other = await membershipOf(client, invitee.accountId);
    if (other) {
      fail("That player is already in a syndicate", 409, "ALREADY_IN_SYNDICATE");
    }

    const cool = await cooldownUntil(client, invitee.accountId);
    if (cool) {
      fail(
        "That player is on leave cooldown",
        409,
        "SYNDICATE_LEAVE_COOLDOWN",
      );
    }

    const expires = new Date(Date.now() + SYNDICATE_INVITE_TTL_MS);
    await client.query(
      `INSERT INTO syndicate_invites
         (syndicate_id, invitee_account_id, invited_by_account_id, expires_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [me.syndicate_id, invitee.accountId, accountId, expires.toISOString()],
    );

    // If unique pending exists, refresh it
    await client.query(
      `UPDATE syndicate_invites
       SET invited_by_account_id = $3,
           expires_at = $4,
           created_at = now(),
           status = 'pending',
           resolved_at = NULL
       WHERE syndicate_id = $1
         AND invitee_account_id = $2
         AND status = 'pending'`,
      [me.syndicate_id, invitee.accountId, accountId, expires.toISOString()],
    );

    // Ensure a pending row exists (insert if update hit 0)
    const { rows: existingInvite } = await client.query<{ id: string }>(
      `SELECT id FROM syndicate_invites
       WHERE syndicate_id = $1 AND invitee_account_id = $2 AND status = 'pending'`,
      [me.syndicate_id, invitee.accountId],
    );
    if (existingInvite.length === 0) {
      await client.query(
        `INSERT INTO syndicate_invites
           (syndicate_id, invitee_account_id, invited_by_account_id, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [me.syndicate_id, invitee.accountId, accountId, expires.toISOString()],
      );
    }

    const syn = await loadSyndicate(client, me.syndicate_id);
    await client.query("SAVEPOINT syndicate_invite_notify");
    try {
      await createNotification(invitee.accountId, {
        kind: "syndicate_invite",
        title: "Syndicate invite",
        body: `You were invited to join ${syn.name}.`,
        href: { app: SYNDICATE_COORDINATOR_APP_ID },
        meta: { syndicateId: me.syndicate_id },
      });
      await client.query("RELEASE SAVEPOINT syndicate_invite_notify");
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT syndicate_invite_notify");
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function acceptSyndicateInvite(
  accountId: string,
  inviteId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cool = await cooldownUntil(client, accountId);
    if (cool) {
      fail("Leave cooldown is still active", 409, "SYNDICATE_LEAVE_COOLDOWN");
    }
    if (await membershipOf(client, accountId)) {
      fail("Already in a syndicate", 409, "ALREADY_IN_SYNDICATE");
    }

    const { rows } = await client.query<{
      id: string;
      syndicate_id: string;
    }>(
      `SELECT id, syndicate_id FROM syndicate_invites
       WHERE id = $1
         AND invitee_account_id = $2
         AND status = 'pending'
         AND expires_at > now()
       FOR UPDATE`,
      [inviteId, accountId],
    );
    const invite = rows[0];
    if (!invite) fail("Invite not found", 404, "INVITE_NOT_FOUND");

    const { rows: countRows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM syndicate_members WHERE syndicate_id = $1`,
      [invite.syndicate_id],
    );
    if (Number(countRows[0]?.n ?? 0) >= SYNDICATE_MAX_MEMBERS) {
      fail("Syndicate is full", 409, "SYNDICATE_FULL");
    }

    await client.query(
      `INSERT INTO syndicate_members (syndicate_id, account_id, role)
       VALUES ($1, $2, 'member')`,
      [invite.syndicate_id, accountId],
    );
    await client.query(
      `UPDATE syndicate_invites
       SET status = 'accepted', resolved_at = now()
       WHERE id = $1`,
      [invite.id],
    );
    await client.query(
      `UPDATE syndicate_invites
       SET status = 'revoked', resolved_at = now()
       WHERE invitee_account_id = $1
         AND status = 'pending'
         AND id <> $2`,
      [accountId, invite.id],
    );
    await client.query(
      `UPDATE syndicate_join_requests
       SET status = 'revoked', resolved_at = now()
       WHERE applicant_account_id = $1 AND status = 'pending'`,
      [accountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function declineSyndicateInvite(
  accountId: string,
  inviteId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  await pool.query(
    `UPDATE syndicate_invites
     SET status = 'declined', resolved_at = now()
     WHERE id = $1 AND invitee_account_id = $2 AND status = 'pending'`,
    [inviteId, accountId],
  );
  return getSyndicateStatus(accountId);
}

async function removeFromRecruitingAttacks(
  client: PoolClient,
  syndicateId: string,
  accountId: string,
): Promise<void> {
  await client.query(
    `DELETE FROM syndicate_group_attack_slots s
     USING syndicate_group_attacks a
     WHERE s.attack_id = a.id
       AND a.syndicate_id = $1
       AND a.status = 'recruiting'
       AND s.account_id = $2`,
    [syndicateId, accountId],
  );
}

export async function leaveSyndicate(
  accountId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me) fail("Not in a syndicate", 404, "NOT_IN_SYNDICATE");

    if (await hasPrepLock(client, me.syndicate_id)) {
      fail(
        "Cannot leave during group-attack preparation",
        409,
        "SYNDICATE_PREP_LOCK",
      );
    }
    if (await hasRunningLock(client, me.syndicate_id)) {
      // Check if this account is in a running attack
      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n
         FROM syndicate_group_attack_slots s
         JOIN syndicate_group_attacks a ON a.id = s.attack_id
         WHERE a.syndicate_id = $1
           AND a.status = 'running'
           AND s.account_id = $2`,
        [me.syndicate_id, accountId],
      );
      if (Number(rows[0]?.n ?? 0) > 0) {
        fail(
          "Cannot leave while a group attack you joined is running",
          409,
          "SYNDICATE_ATTACK_LOCK",
        );
      }
    }

    if (me.role === "leader") {
      fail(
        "Transfer leadership before leaving, or wait for absence succession",
        409,
        "LEADER_MUST_TRANSFER",
      );
    }

    await removeFromRecruitingAttacks(client, me.syndicate_id, accountId);

    const syn = await loadSyndicate(client, me.syndicate_id);
    if (syn.vice_account_id === accountId) {
      await client.query(
        `UPDATE syndicates SET vice_account_id = NULL, updated_at = now()
         WHERE id = $1`,
        [me.syndicate_id],
      );
    }

    await client.query(
      `DELETE FROM syndicate_members
       WHERE syndicate_id = $1 AND account_id = $2`,
      [me.syndicate_id, accountId],
    );
    await setLeaveCooldown(client, accountId);

    const { rows: remain } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM syndicate_members WHERE syndicate_id = $1`,
      [me.syndicate_id],
    );
    if (Number(remain[0]?.n ?? 0) === 0) {
      await dissolveSyndicate(client, me.syndicate_id, "empty_roster");
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function kickSyndicateMember(
  accountId: string,
  targetAccountId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  if (accountId === targetAccountId) {
    fail("Use leave to exit yourself", 400, "USE_LEAVE");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || (me.role !== "leader" && me.role !== "vice")) {
      fail("Only the leader or Vice can kick", 403, "SYNDICATE_FORBIDDEN");
    }
    if (await hasPrepLock(client, me.syndicate_id)) {
      fail(
        "Cannot kick during group-attack preparation",
        409,
        "SYNDICATE_PREP_LOCK",
      );
    }

    const target = await membershipOf(client, targetAccountId);
    if (!target || target.syndicate_id !== me.syndicate_id) {
      fail("Target is not in this syndicate", 404, "NOT_IN_SYNDICATE");
    }
    if (target.role === "leader") {
      fail("Cannot kick the leader", 403, "CANNOT_KICK_LEADER");
    }
    if (me.role === "vice" && target.role === "vice") {
      fail("Vice cannot kick the Vice", 403, "SYNDICATE_FORBIDDEN");
    }

    await removeFromRecruitingAttacks(client, me.syndicate_id, targetAccountId);
    const syn = await loadSyndicate(client, me.syndicate_id);
    if (syn.vice_account_id === targetAccountId) {
      await client.query(
        `UPDATE syndicates SET vice_account_id = NULL, updated_at = now()
         WHERE id = $1`,
        [me.syndicate_id],
      );
    }
    await client.query(
      `DELETE FROM syndicate_members
       WHERE syndicate_id = $1 AND account_id = $2`,
      [me.syndicate_id, targetAccountId],
    );
    await setLeaveCooldown(client, targetAccountId);

    await client.query("SAVEPOINT syndicate_kick_notify");
    try {
      await createNotification(targetAccountId, {
        kind: "syndicate_kick",
        title: "Removed from syndicate",
        body: `You were removed from ${syn.name}.`,
        href: { app: SYNDICATE_COORDINATOR_APP_ID },
        meta: { syndicateId: me.syndicate_id },
      });
      await client.query("RELEASE SAVEPOINT syndicate_kick_notify");
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT syndicate_kick_notify");
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function setSyndicateVice(
  accountId: string,
  viceAccountId: string | null,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || me.role !== "leader") {
      fail("Only the leader can set the Vice", 403, "SYNDICATE_FORBIDDEN");
    }
    if (await hasPrepLock(client, me.syndicate_id)) {
      fail(
        "Cannot change Vice during group-attack preparation",
        409,
        "SYNDICATE_PREP_LOCK",
      );
    }

    if (viceAccountId === null) {
      await client.query(
        `UPDATE syndicate_members SET role = 'member'
         WHERE syndicate_id = $1 AND role = 'vice'`,
        [me.syndicate_id],
      );
      await client.query(
        `UPDATE syndicates SET vice_account_id = NULL, updated_at = now()
         WHERE id = $1`,
        [me.syndicate_id],
      );
    } else {
      if (viceAccountId === accountId) {
        fail("Leader cannot be Vice", 400, "INVALID_VICE");
      }
      const target = await membershipOf(client, viceAccountId);
      if (!target || target.syndicate_id !== me.syndicate_id) {
        fail("Target is not in this syndicate", 404, "NOT_IN_SYNDICATE");
      }
      await client.query(
        `UPDATE syndicate_members SET role = 'member'
         WHERE syndicate_id = $1 AND role = 'vice'`,
        [me.syndicate_id],
      );
      await client.query(
        `UPDATE syndicate_members SET role = 'vice'
         WHERE syndicate_id = $1 AND account_id = $2`,
        [me.syndicate_id, viceAccountId],
      );
      await client.query(
        `UPDATE syndicates
         SET vice_account_id = $2, updated_at = now()
         WHERE id = $1`,
        [me.syndicate_id, viceAccountId],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function transferSyndicateLeadership(
  accountId: string,
  newLeaderAccountId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || me.role !== "leader") {
      fail("Only the leader can transfer leadership", 403, "SYNDICATE_FORBIDDEN");
    }
    if (await hasPrepLock(client, me.syndicate_id)) {
      fail(
        "Cannot transfer leadership during preparation",
        409,
        "SYNDICATE_PREP_LOCK",
      );
    }
    if (newLeaderAccountId === accountId) {
      fail("Already the leader", 400, "ALREADY_LEADER");
    }
    const target = await membershipOf(client, newLeaderAccountId);
    if (!target || target.syndicate_id !== me.syndicate_id) {
      fail("Target is not in this syndicate", 404, "NOT_IN_SYNDICATE");
    }

    await client.query(
      `UPDATE syndicate_members SET role = 'member'
       WHERE syndicate_id = $1 AND account_id = $2`,
      [me.syndicate_id, accountId],
    );
    await client.query(
      `UPDATE syndicate_members SET role = 'leader'
       WHERE syndicate_id = $1 AND account_id = $2`,
      [me.syndicate_id, newLeaderAccountId],
    );
    // Clear prior vice if they became leader
    await client.query(
      `UPDATE syndicate_members SET role = 'member'
       WHERE syndicate_id = $1 AND role = 'vice' AND account_id <> $2`,
      [me.syndicate_id, newLeaderAccountId],
    );
    await client.query(
      `UPDATE syndicates
       SET leader_account_id = $2,
           vice_account_id = NULL,
           leader_last_seen_at = now(),
           updated_at = now()
       WHERE id = $1`,
      [me.syndicate_id, newLeaderAccountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function depositToSyndicateVault(
  accountId: string,
  amount: number,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  if (!Number.isInteger(amount) || amount < 1) {
    fail("Deposit amount must be a positive integer", 400, "INVALID_AMOUNT");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me) fail("Not in a syndicate", 404, "NOT_IN_SYNDICATE");

    await applyMoneyDelta(
      client,
      accountId,
      -amount,
      "syndicate_vault_deposit",
      "Syndicate vault deposit",
    );
    await applyVaultDelta(
      client,
      me.syndicate_id,
      amount,
      "deposit",
      "Member deposit",
      accountId,
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function setSyndicateVaultLootShare(
  accountId: string,
  share: number,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  if (!isSyndicateVaultLootShare(share)) {
    fail("Vault loot share must be 0, 25, or 50", 400, "INVALID_LOOT_SHARE");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || me.role !== "leader") {
      fail("Only the leader can set vault loot share", 403, "SYNDICATE_FORBIDDEN");
    }
    await client.query(
      `UPDATE syndicates
       SET vault_loot_share_pct = $2, updated_at = now()
       WHERE id = $1`,
      [me.syndicate_id, share],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function dissolveSyndicateAsLeader(
  accountId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || me.role !== "leader") {
      fail("Only the leader can dissolve the syndicate", 403, "SYNDICATE_FORBIDDEN");
    }
    if (await hasPrepLock(client, me.syndicate_id)) {
      fail(
        "Cannot dissolve during group-attack preparation",
        409,
        "SYNDICATE_PREP_LOCK",
      );
    }
    await dissolveSyndicate(client, me.syndicate_id, "leader_dissolve");
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function searchActiveSyndicates(
  accountId: string,
  queryRaw: string,
  limit = 12,
): Promise<SyndicateSearchHit[]> {
  await requireInstalled(accountId);
  const q = queryRaw.trim();
  if (q.length < 1) return [];
  const max = Math.min(Math.max(limit, 1), 20);
  const { rows } = await pool.query<{
    id: string;
    name: string;
    member_count: string;
  }>(
    `SELECT s.id, s.name, count(m.account_id)::text AS member_count
     FROM syndicates s
     LEFT JOIN syndicate_members m ON m.syndicate_id = s.id
     WHERE s.status = 'active'
       AND s.name_lower LIKE '%' || lower($1) || '%'
     GROUP BY s.id, s.name
     ORDER BY s.name_lower ASC
     LIMIT $2`,
    [q, max],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    memberCount: Number(r.member_count),
  }));
}

export async function requestSyndicateJoin(
  accountId: string,
  syndicateId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const profile = await getProfileByAccountId(accountId);
  if (!profile) {
    fail(
      "Set a UserFaces nick before requesting to join",
      400,
      "NICK_REQUIRED",
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cool = await cooldownUntil(client, accountId);
    if (cool) {
      fail("Leave cooldown is still active", 409, "SYNDICATE_LEAVE_COOLDOWN");
    }
    if (await membershipOf(client, accountId)) {
      fail("Already in a syndicate", 409, "ALREADY_IN_SYNDICATE");
    }

    const syn = await loadSyndicate(client, syndicateId);
    if (!syn || syn.status !== "active") {
      fail("Syndicate not found", 404, "SYNDICATE_NOT_FOUND");
    }

    const { rows: countRows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM syndicate_members WHERE syndicate_id = $1`,
      [syndicateId],
    );
    if (Number(countRows[0]?.n ?? 0) >= SYNDICATE_MAX_MEMBERS) {
      fail("Syndicate is full", 409, "SYNDICATE_FULL");
    }

    const { rows: pendingCount } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n
       FROM syndicate_join_requests
       WHERE syndicate_id = $1 AND status = 'pending' AND expires_at > now()`,
      [syndicateId],
    );
    if (Number(pendingCount[0]?.n ?? 0) >= SYNDICATE_MAX_PENDING_JOIN_REQUESTS) {
      fail("Too many pending join requests", 409, "TOO_MANY_JOIN_REQUESTS");
    }

    const expires = new Date(Date.now() + SYNDICATE_INVITE_TTL_MS);
    await client.query(
      `UPDATE syndicate_join_requests
       SET status = 'revoked', resolved_at = now()
       WHERE applicant_account_id = $1 AND status = 'pending'`,
      [accountId],
    );
    await client.query(
      `INSERT INTO syndicate_join_requests
         (syndicate_id, applicant_account_id, expires_at)
       VALUES ($1, $2, $3)`,
      [syndicateId, accountId, expires.toISOString()],
    );

    const officers = [syn.leader_account_id, syn.vice_account_id].filter(
      (id): id is string => Boolean(id),
    );
    for (const officerId of officers) {
      await client.query("SAVEPOINT syndicate_join_notify");
      try {
        await createNotification(officerId, {
          kind: "syndicate_join_request",
          title: "Syndicate join request",
          body: `@${profile.nick} asked to join ${syn.name}.`,
          href: { app: SYNDICATE_COORDINATOR_APP_ID },
          meta: { syndicateId, applicantAccountId: accountId },
        });
        await client.query("RELEASE SAVEPOINT syndicate_join_notify");
      } catch {
        await client.query("ROLLBACK TO SAVEPOINT syndicate_join_notify");
      }
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}

export async function cancelSyndicateJoinRequest(
  accountId: string,
  requestId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  await pool.query(
    `UPDATE syndicate_join_requests
     SET status = 'revoked', resolved_at = now()
     WHERE id = $1 AND applicant_account_id = $2 AND status = 'pending'`,
    [requestId, accountId],
  );
  return getSyndicateStatus(accountId);
}

export async function acceptSyndicateJoinRequest(
  accountId: string,
  requestId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  let applicantId: string | null = null;
  let syndicateName = "";
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || (me.role !== "leader" && me.role !== "vice")) {
      fail(
        "Only the leader or Vice can accept join requests",
        403,
        "SYNDICATE_FORBIDDEN",
      );
    }

    const { rows } = await client.query<{
      id: string;
      syndicate_id: string;
      applicant_account_id: string;
    }>(
      `SELECT id, syndicate_id, applicant_account_id
       FROM syndicate_join_requests
       WHERE id = $1
         AND syndicate_id = $2
         AND status = 'pending'
         AND expires_at > now()
       FOR UPDATE`,
      [requestId, me.syndicate_id],
    );
    const req = rows[0];
    if (!req) fail("Join request not found", 404, "JOIN_REQUEST_NOT_FOUND");

    const cool = await cooldownUntil(client, req.applicant_account_id);
    if (cool) {
      fail(
        "Applicant is still on leave cooldown",
        409,
        "SYNDICATE_LEAVE_COOLDOWN",
      );
    }
    if (await membershipOf(client, req.applicant_account_id)) {
      fail("Applicant already joined a syndicate", 409, "ALREADY_IN_SYNDICATE");
    }

    const { rows: countRows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM syndicate_members WHERE syndicate_id = $1`,
      [me.syndicate_id],
    );
    if (Number(countRows[0]?.n ?? 0) >= SYNDICATE_MAX_MEMBERS) {
      fail("Syndicate is full", 409, "SYNDICATE_FULL");
    }

    const syn = await loadSyndicate(client, me.syndicate_id);
    syndicateName = syn.name;
    applicantId = req.applicant_account_id;

    await client.query(
      `INSERT INTO syndicate_members (syndicate_id, account_id, role)
       VALUES ($1, $2, 'member')`,
      [me.syndicate_id, req.applicant_account_id],
    );
    await client.query(
      `UPDATE syndicate_join_requests
       SET status = 'accepted',
           resolved_at = now(),
           resolved_by_account_id = $2
       WHERE id = $1`,
      [req.id, accountId],
    );
    await client.query(
      `UPDATE syndicate_join_requests
       SET status = 'revoked', resolved_at = now()
       WHERE applicant_account_id = $1
         AND status = 'pending'
         AND id <> $2`,
      [req.applicant_account_id, req.id],
    );
    await client.query(
      `UPDATE syndicate_invites
       SET status = 'revoked', resolved_at = now()
       WHERE invitee_account_id = $1 AND status = 'pending'`,
      [req.applicant_account_id],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (applicantId) {
    try {
      await createNotification(applicantId, {
        kind: "syndicate_join_accepted",
        title: "Join request accepted",
        body: `You joined ${syndicateName}.`,
        href: { app: SYNDICATE_COORDINATOR_APP_ID },
      });
    } catch {
      // Non-fatal: membership already committed.
    }
  }
  return getSyndicateStatus(accountId);
}

export async function declineSyndicateJoinRequest(
  accountId: string,
  requestId: string,
): Promise<SyndicateStatusResponse> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  let applicantId: string | null = null;
  let syndicateName = "";
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || (me.role !== "leader" && me.role !== "vice")) {
      fail(
        "Only the leader or Vice can decline join requests",
        403,
        "SYNDICATE_FORBIDDEN",
      );
    }

    const { rows } = await client.query<{
      id: string;
      applicant_account_id: string;
    }>(
      `SELECT id, applicant_account_id
       FROM syndicate_join_requests
       WHERE id = $1
         AND syndicate_id = $2
         AND status = 'pending'
       FOR UPDATE`,
      [requestId, me.syndicate_id],
    );
    const req = rows[0];
    if (!req) fail("Join request not found", 404, "JOIN_REQUEST_NOT_FOUND");

    const syn = await loadSyndicate(client, me.syndicate_id);
    syndicateName = syn.name;
    applicantId = req.applicant_account_id;

    await client.query(
      `UPDATE syndicate_join_requests
       SET status = 'declined',
           resolved_at = now(),
           resolved_by_account_id = $2
       WHERE id = $1`,
      [req.id, accountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (applicantId) {
    try {
      await createNotification(applicantId, {
        kind: "syndicate_join_rejected",
        title: "Join request declined",
        body: `${syndicateName} declined your join request.`,
        href: { app: SYNDICATE_COORDINATOR_APP_ID },
      });
    } catch {
      // Non-fatal.
    }
  }
  return getSyndicateStatus(accountId);
}

async function dropMemberForDeletion(
  client: PoolClient,
  syndicateId: string,
  accountId: string,
): Promise<void> {
  await removeFromRecruitingAttacks(client, syndicateId, accountId);
  const syn = await loadSyndicate(client, syndicateId);
  if (syn.vice_account_id === accountId) {
    await client.query(
      `UPDATE syndicates SET vice_account_id = NULL, updated_at = now()
       WHERE id = $1`,
      [syndicateId],
    );
  }
  await client.query(
    `DELETE FROM syndicate_members
     WHERE syndicate_id = $1 AND account_id = $2`,
    [syndicateId, accountId],
  );
  await setLeaveCooldown(client, accountId);
  const { rows: remain } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM syndicate_members WHERE syndicate_id = $1`,
    [syndicateId],
  );
  if (Number(remain[0]?.n ?? 0) === 0) {
    await dissolveSyndicate(client, syndicateId, "empty_roster");
  }
}

/**
 * Immediate heir rule (Vice, then a member active in the last 30 days,
 * otherwise dissolve). Caller already rejected a preparation lock.
 */
async function succeedOrDissolveNow(
  client: PoolClient,
  syndicateId: string,
): Promise<"succeeded" | "dissolved"> {
  const syndicate = await loadSyndicate(client, syndicateId);
  if (syndicate.vice_account_id) {
    await client.query(
      `UPDATE syndicate_members SET role = 'member'
       WHERE syndicate_id = $1 AND role = 'leader'`,
      [syndicateId],
    );
    await client.query(
      `UPDATE syndicate_members SET role = 'leader'
       WHERE syndicate_id = $1 AND account_id = $2`,
      [syndicateId, syndicate.vice_account_id],
    );
    await client.query(
      `UPDATE syndicates
       SET leader_account_id = $2,
           vice_account_id = NULL,
           leader_last_seen_at = now(),
           updated_at = now()
       WHERE id = $1`,
      [syndicateId, syndicate.vice_account_id],
    );
    return "succeeded";
  }

  const { rows: candidates } = await client.query<{ account_id: string }>(
    `SELECT account_id
     FROM syndicate_members
     WHERE syndicate_id = $1
       AND role = 'member'
       AND last_seen_at > now() - ($2::text || ' milliseconds')::interval
     ORDER BY joined_at ASC
     LIMIT 1`,
    [syndicateId, String(SYNDICATE_SUCCESSION_ACTIVE_MS)],
  );
  const next = candidates[0];
  if (!next) {
    await dissolveSyndicate(client, syndicateId, "leader_absence_no_heir");
    return "dissolved";
  }

  await client.query(
    `UPDATE syndicate_members SET role = 'member'
     WHERE syndicate_id = $1 AND role = 'leader'`,
    [syndicateId],
  );
  await client.query(
    `UPDATE syndicate_members SET role = 'leader'
     WHERE syndicate_id = $1 AND account_id = $2`,
    [syndicateId, next.account_id],
  );
  await client.query(
    `UPDATE syndicates
     SET leader_account_id = $2,
         vice_account_id = NULL,
         leader_last_seen_at = now(),
         updated_at = now()
     WHERE id = $1`,
    [syndicateId, next.account_id],
  );
  return "succeeded";
}

/**
 * Remove an account from its syndicate during account closure.
 * Preparation blocks the close. A non-leader in a running attack also waits.
 * A leader is replaced immediately by the same heir rule as a long absence.
 */
export async function detachAccountForDeletion(
  client: PoolClient,
  accountId: string,
): Promise<"none" | "left" | "succeeded" | "dissolved"> {
  const me = await membershipOf(client, accountId);
  if (!me) return "none";

  if (await hasPrepLock(client, me.syndicate_id)) {
    fail(
      "Account deletion is waiting. A syndicate group attack is in preparation. Try again when preparation ends.",
      409,
      "SYNDICATE_PREP_LOCK",
    );
  }

  if (me.role !== "leader" && (await hasRunningLock(client, me.syndicate_id))) {
    const { rows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n
       FROM syndicate_group_attack_slots s
       JOIN syndicate_group_attacks a ON a.id = s.attack_id
       WHERE a.syndicate_id = $1
         AND a.status = 'running'
         AND s.account_id = $2`,
      [me.syndicate_id, accountId],
    );
    if (Number(rows[0]?.n ?? 0) > 0) {
      fail(
        "Account deletion is waiting. A group attack you joined is still running. Try again when it ends.",
        409,
        "SYNDICATE_ATTACK_LOCK",
      );
    }
  }

  if (me.role === "leader") {
    const outcome = await succeedOrDissolveNow(client, me.syndicate_id);
    if (outcome === "dissolved") return "dissolved";
    await dropMemberForDeletion(client, me.syndicate_id, accountId);
    return "succeeded";
  }

  await dropMemberForDeletion(client, me.syndicate_id, accountId);
  return "left";
}

/** Exposed for later group-attack / upgrade modules. */
export const syndicateInternal = {
  membershipOf,
  loadSyndicate,
  applyVaultDelta,
  hasPrepLock,
  countOpenGroupAttacks,
  fail,
  requireInstalled,
  dissolveSyndicate,
};
