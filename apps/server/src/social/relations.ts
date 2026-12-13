import type { ReportReason } from "@h4ck/shared";
import { REPORT_REASONS, sanitizePlayerText } from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { isGamberoNick } from "../gambero/service.js";
import { assertActionRateLimit } from "../security/actionRateLimit.js";
import { SocialError } from "./errors.js";
import { requireProfileByNick } from "./profile.js";

export { listBlockedNicks, listMutedNicks } from "./relationLists.js";

export async function isMuted(
  accountId: string,
  otherAccountId: string,
): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM userfaces_mutes
     WHERE account_id = $1 AND muted_account_id = $2`,
    [accountId, otherAccountId],
  );
  return rows.length > 0;
}

export async function isBlockedEitherWay(
  a: string,
  b: string,
): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM userfaces_blocks
     WHERE (account_id = $1 AND blocked_account_id = $2)
        OR (account_id = $2 AND blocked_account_id = $1)
     LIMIT 1`,
    [a, b],
  );
  return rows.length > 0;
}

export async function isBlockedBy(
  accountId: string,
  blockedAccountId: string,
): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM userfaces_blocks
     WHERE account_id = $1 AND blocked_account_id = $2`,
    [accountId, blockedAccountId],
  );
  return rows.length > 0;
}

export async function muteNick(
  accountId: string,
  nick: string,
): Promise<void> {
  if (isGamberoNick(nick)) {
    throw new SocialError(
      "You can’t mute Gambero. Weird, I know.",
      403,
      "GAMBERO_PROTECTED",
    );
  }
  const target = await requireProfileByNick(nick);
  if (target.accountId === accountId) {
    throw new SocialError("Cannot mute yourself", 400, "SELF_MUTE");
  }
  await pool.query(
    `INSERT INTO userfaces_mutes (account_id, muted_account_id)
     VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [accountId, target.accountId],
  );
}

export async function unmuteNick(
  accountId: string,
  nick: string,
): Promise<void> {
  const target = await requireProfileByNick(nick);
  await pool.query(
    `DELETE FROM userfaces_mutes
     WHERE account_id = $1 AND muted_account_id = $2`,
    [accountId, target.accountId],
  );
}

export async function blockNick(
  accountId: string,
  nick: string,
): Promise<void> {
  if (isGamberoNick(nick)) {
    throw new SocialError(
      "You can’t block Gambero. He’s already in your walls.",
      403,
      "GAMBERO_PROTECTED",
    );
  }
  const target = await requireProfileByNick(nick);
  if (target.accountId === accountId) {
    throw new SocialError("Cannot block yourself", 400, "SELF_BLOCK");
  }
  await pool.query(
    `INSERT INTO userfaces_blocks (account_id, blocked_account_id)
     VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [accountId, target.accountId],
  );
  // Blocking also mutes for quieter inbox
  await pool.query(
    `INSERT INTO userfaces_mutes (account_id, muted_account_id)
     VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [accountId, target.accountId],
  );
}

export async function unblockNick(
  accountId: string,
  nick: string,
): Promise<void> {
  const target = await requireProfileByNick(nick);
  await pool.query(
    `DELETE FROM userfaces_blocks
     WHERE account_id = $1 AND blocked_account_id = $2`,
    [accountId, target.accountId],
  );
}

export function isReportReason(value: string): value is ReportReason {
  return (REPORT_REASONS as readonly string[]).includes(value);
}

export async function reportNick(
  reporterId: string,
  nick: string,
  reason: ReportReason,
  note = "",
  messageId?: string,
): Promise<{ id: string }> {
  await assertActionRateLimit("report", reporterId);
  const target = await requireProfileByNick(nick);
  if (target.accountId === reporterId) {
    throw new SocialError("Cannot report yourself", 400, "SELF_REPORT");
  }
  const trimmedNote = sanitizePlayerText(note, 500);
  let snapshotBody = "";
  if (messageId) {
    const { rows } = await pool.query<{ body: string }>(
      `SELECT body FROM chat_messages WHERE id = $1 AND sender_id = $2`,
      [messageId, target.accountId],
    );
    if (rows.length === 0) {
      throw new SocialError(
        "Message not found for this player",
        400,
        "BAD_MESSAGE",
      );
    }
    snapshotBody = sanitizePlayerText(rows[0]!.body, 500);
  }
  const source = messageId ? "direct_message" : "userfaces";
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO userfaces_reports
       (reporter_id, reported_id, reason, note, message_id,
        source, snapshot_body, snapshot_nick, source_message_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [
      reporterId,
      target.accountId,
      reason,
      trimmedNote,
      messageId ?? null,
      source,
      snapshotBody,
      target.nick.slice(0, 24),
      messageId ?? null,
    ],
  );
  return { id: rows[0]!.id };
}
