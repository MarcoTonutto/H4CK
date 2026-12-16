/**
 * Syndicate Coordinator group chat: history, send, leader mute, report.
 */
import {
  REPORT_REASONS,
  SYNDICATE_CHAT_MESSAGE_MAX,
  resolvePlayerAvatarUrl,
  sanitizePlayerText,
  syndicateChatHistoryLimit,
  syndicateChatMuteMs,
  type ReportReason,
  type SyndicateChatHistoryResponse,
  type SyndicateChatMessage,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getProfileByAccountId } from "../social/profile.js";
import {
  assertActionRateLimit,
  resetAllActionRateLimitsForTests,
} from "../security/actionRateLimit.js";
import { assertAccountCanSpeak } from "../security/moderation.js";
import { syndicateInternal } from "./syndicate.js";

const { membershipOf, requireInstalled } = syndicateInternal;

function fail(message: string, statusCode: number, code: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}


interface MessageRow {
  id: string;
  syndicate_id: string;
  sender_id: string;
  sender_nick: string;
  sender_avatar_id: string | null;
  body: string;
  created_at: Date;
}

function toMessage(row: MessageRow): SyndicateChatMessage {
  const nick = row.sender_nick;
  return {
    id: row.id,
    syndicateId: row.syndicate_id,
    senderId: row.sender_id,
    senderNick: nick,
    senderAvatarUrl: resolvePlayerAvatarUrl(nick, row.sender_avatar_id),
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };
}


async function quietLevel(
  client: PoolClient,
  syndicateId: string,
): Promise<number> {
  const { rows } = await client.query<{ level: number }>(
    `SELECT level FROM syndicate_upgrades
     WHERE syndicate_id = $1 AND upgrade_id = 'quiet_channel'`,
    [syndicateId],
  );
  return rows[0]?.level ?? 0;
}

async function myMutedUntil(
  client: PoolClient,
  syndicateId: string,
  accountId: string,
): Promise<string | null> {
  const { rows } = await client.query<{ muted_until: Date }>(
    `SELECT muted_until FROM syndicate_chat_mutes
     WHERE syndicate_id = $1 AND muted_account_id = $2
       AND muted_until > now()`,
    [syndicateId, accountId],
  );
  return rows[0] ? rows[0].muted_until.toISOString() : null;
}

async function listMemberAccountIds(
  client: PoolClient,
  syndicateId: string,
): Promise<string[]> {
  const { rows } = await client.query<{ account_id: string }>(
    `SELECT account_id FROM syndicate_members WHERE syndicate_id = $1`,
    [syndicateId],
  );
  return rows.map((r) => r.account_id);
}

async function pruneHistory(
  client: PoolClient,
  syndicateId: string,
  limit: number,
): Promise<void> {
  await client.query(
    `DELETE FROM syndicate_chat_messages
     WHERE syndicate_id = $1
       AND id NOT IN (
         SELECT id FROM syndicate_chat_messages
         WHERE syndicate_id = $1
         ORDER BY created_at DESC
         LIMIT $2
       )`,
    [syndicateId, limit],
  );
}

export async function listSyndicateChat(
  accountId: string,
  opts: { before?: string; limit?: number } = {},
): Promise<SyndicateChatHistoryResponse> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    const me = await membershipOf(client, accountId);
    if (!me) {
      fail("Join a syndicate to use group chat", 403, "SYNDICATE_NOT_MEMBER");
    }
    const quiet = await quietLevel(client, me.syndicate_id);
    const historyLimit = syndicateChatHistoryLimit(quiet);
    const pageLimit = Math.min(
      historyLimit,
      Math.max(1, opts.limit ?? historyLimit),
    );

    const params: unknown[] = [me.syndicate_id, pageLimit];
    let beforeClause = "";
    if (opts.before) {
      params.push(opts.before);
      beforeClause = `AND m.created_at < (
        SELECT created_at FROM syndicate_chat_messages WHERE id = $${params.length}
      )`;
    }

    const { rows } = await client.query<MessageRow>(
      `SELECT m.id, m.syndicate_id, m.sender_id,
              COALESCE(p.nick, 'unknown') AS sender_nick,
              p.avatar_id AS sender_avatar_id,
              m.body, m.created_at
       FROM syndicate_chat_messages m
       LEFT JOIN userfaces_profiles p ON p.account_id = m.sender_id
       JOIN accounts sender ON sender.id = m.sender_id
         AND sender.anonymized_at IS NULL
       WHERE m.syndicate_id = $1
         ${beforeClause}
       ORDER BY m.created_at DESC
       LIMIT $2`,
      params,
    );

    await client.query(
      `UPDATE syndicate_members
       SET chat_last_read_at = now()
       WHERE syndicate_id = $1 AND account_id = $2`,
      [me.syndicate_id, accountId],
    );

    return {
      messages: rows.map(toMessage).reverse(),
      historyLimit,
      myMutedUntil: await myMutedUntil(client, me.syndicate_id, accountId),
    };
  } finally {
    client.release();
  }
}

export async function sendSyndicateChatMessage(
  accountId: string,
  bodyRaw: string,
): Promise<{
  message: SyndicateChatMessage;
  recipientIds: string[];
}> {
  await requireInstalled(accountId);
  const profile = await getProfileByAccountId(accountId);
  if (!profile) {
    fail(
      "Claim a UserFaces nick before chatting",
      400,
      "NICK_REQUIRED",
    );
  }

  await assertAccountCanSpeak(accountId);
  await assertActionRateLimit("chatSyndicate", accountId);
  const body = sanitizePlayerText(bodyRaw, SYNDICATE_CHAT_MESSAGE_MAX);
  if (body.length < 1) {
    fail(
      `Message must be 1 to ${SYNDICATE_CHAT_MESSAGE_MAX} characters`,
      400,
      "INVALID_BODY",
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me) {
      fail("Join a syndicate to use group chat", 403, "SYNDICATE_NOT_MEMBER");
    }

    const muted = await myMutedUntil(client, me.syndicate_id, accountId);
    if (muted) {
      fail("You are muted in this syndicate chat", 403, "SYNDICATE_CHAT_MUTED");
    }

    const quiet = await quietLevel(client, me.syndicate_id);
    const historyLimit = syndicateChatHistoryLimit(quiet);

    const { rows } = await client.query<MessageRow>(
      `WITH inserted AS (
         INSERT INTO syndicate_chat_messages (syndicate_id, sender_id, body)
         VALUES ($1, $2, $3)
         RETURNING id, syndicate_id, sender_id, body, created_at
       )
       SELECT i.id, i.syndicate_id, i.sender_id,
              COALESCE(p.nick, 'unknown') AS sender_nick,
              p.avatar_id AS sender_avatar_id,
              i.body, i.created_at
       FROM inserted i
       LEFT JOIN userfaces_profiles p ON p.account_id = i.sender_id`,
      [me.syndicate_id, accountId, body],
    );
    const message = toMessage(rows[0]!);
    await pruneHistory(client, me.syndicate_id, historyLimit);
    await client.query(
      `UPDATE syndicate_members
       SET chat_last_read_at = now()
       WHERE syndicate_id = $1 AND account_id = $2`,
      [me.syndicate_id, accountId],
    );

    const recipients = (await listMemberAccountIds(client, me.syndicate_id)).filter(
      (id) => id !== accountId,
    );
    await client.query("COMMIT");
    return { message, recipientIds: recipients };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function muteSyndicateChatMember(
  leaderAccountId: string,
  targetAccountId: string,
): Promise<SyndicateChatHistoryResponse> {
  await requireInstalled(leaderAccountId);
  if (targetAccountId === leaderAccountId) {
    fail("Cannot mute yourself", 400, "SELF_MUTE");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, leaderAccountId);
    if (!me || me.role !== "leader") {
      fail("Only the leader can mute chat", 403, "SYNDICATE_FORBIDDEN");
    }
    const target = await membershipOf(client, targetAccountId);
    if (!target || target.syndicate_id !== me.syndicate_id) {
      fail("Target is not in your syndicate", 404, "SYNDICATE_MEMBER_MISSING");
    }
    if (target.role === "leader") {
      fail("Cannot mute the leader", 400, "SYNDICATE_MUTE_LEADER");
    }

    const quiet = await quietLevel(client, me.syndicate_id);
    const mutedUntil = new Date(Date.now() + syndicateChatMuteMs(quiet));
    await client.query(
      `INSERT INTO syndicate_chat_mutes (
         syndicate_id, muted_account_id, muted_by_account_id, muted_until
       ) VALUES ($1, $2, $3, $4)
       ON CONFLICT (syndicate_id, muted_account_id) DO UPDATE
         SET muted_by_account_id = EXCLUDED.muted_by_account_id,
             muted_until = EXCLUDED.muted_until,
             created_at = now()`,
      [me.syndicate_id, targetAccountId, leaderAccountId, mutedUntil],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return listSyndicateChat(leaderAccountId);
}

export async function unmuteSyndicateChatMember(
  leaderAccountId: string,
  targetAccountId: string,
): Promise<SyndicateChatHistoryResponse> {
  await requireInstalled(leaderAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, leaderAccountId);
    if (!me || me.role !== "leader") {
      fail("Only the leader can unmute chat", 403, "SYNDICATE_FORBIDDEN");
    }
    await client.query(
      `DELETE FROM syndicate_chat_mutes
       WHERE syndicate_id = $1 AND muted_account_id = $2`,
      [me.syndicate_id, targetAccountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return listSyndicateChat(leaderAccountId);
}

export async function reportSyndicateChatMessage(
  reporterId: string,
  messageId: string,
  reason: ReportReason,
  note = "",
): Promise<{ id: string }> {
  await requireInstalled(reporterId);
  if (!(REPORT_REASONS as readonly string[]).includes(reason)) {
    fail("Invalid report reason", 400, "BAD_REASON");
  }
  await assertActionRateLimit("report", reporterId);
  const client = await pool.connect();
  try {
    const me = await membershipOf(client, reporterId);
    if (!me) {
      fail("Join a syndicate to report chat", 403, "SYNDICATE_NOT_MEMBER");
    }
    const { rows } = await client.query<{
      id: string;
      sender_id: string;
      syndicate_id: string;
      body: string;
    }>(
      `SELECT id, sender_id, syndicate_id, body FROM syndicate_chat_messages
       WHERE id = $1`,
      [messageId],
    );
    const msg = rows[0];
    if (!msg || msg.syndicate_id !== me.syndicate_id) {
      fail("Message not found", 404, "CHAT_MESSAGE_MISSING");
    }
    if (msg.sender_id === reporterId) {
      fail("Cannot report yourself", 400, "SELF_REPORT");
    }

    const trimmedNote = sanitizePlayerText(note, 500);
    const nickRow = await client.query<{ nick: string }>(
      `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
      [msg.sender_id],
    );
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO userfaces_reports
         (reporter_id, reported_id, reason, note, message_id,
          source, snapshot_body, snapshot_nick, source_message_id)
       VALUES ($1, $2, $3, $4, NULL, 'syndicate_chat', $5, $6, $7)
       RETURNING id`,
      [
        reporterId,
        msg.sender_id,
        reason,
        trimmedNote,
        sanitizePlayerText(msg.body, 500),
        (nickRow.rows[0]?.nick ?? "").slice(0, 24),
        messageId,
      ],
    );
    return { id: inserted.rows[0]!.id };
  } finally {
    client.release();
  }
}

/**
 * Legacy hook after send. Cipher unread is tracked via chat_last_read_at +
 * WebSocket; do not push OS Messages/Alerts notifications.
 */
export async function notifySyndicateChatRecipients(
  _recipientIds: string[],
  _message: SyndicateChatMessage,
): Promise<void> {
  // Intentionally empty: header Cipher icon owns unread state.
}

/** Count Cipher messages after the member's read cursor (excludes own sends). */
export async function countSyndicateChatUnread(
  accountId: string,
): Promise<number> {
  const client = await pool.connect();
  try {
    const me = await membershipOf(client, accountId);
    if (!me) return 0;
    const cursor = me.chat_last_read_at ?? me.joined_at;
    const { rows } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n
       FROM syndicate_chat_messages
       WHERE syndicate_id = $1
         AND sender_id <> $2
         AND created_at > $3`,
      [me.syndicate_id, accountId, cursor],
    );
    return Number(rows[0]?.n ?? 0);
  } finally {
    client.release();
  }
}

/** Mark Cipher as read up to now for the member. */
export async function markSyndicateChatRead(accountId: string): Promise<void> {
  await requireInstalled(accountId);
  const client = await pool.connect();
  try {
    const me = await membershipOf(client, accountId);
    if (!me) {
      fail("Join a syndicate to use group chat", 403, "SYNDICATE_NOT_MEMBER");
    }
    await client.query(
      `UPDATE syndicate_members
       SET chat_last_read_at = now()
       WHERE syndicate_id = $1 AND account_id = $2`,
      [me.syndicate_id, accountId],
    );
  } finally {
    client.release();
  }
}

/** Test helper — clear Redis / memory action limits */
export async function clearSyndicateChatRateLimitsForTests(): Promise<void> {
  await resetAllActionRateLimitsForTests();
}
