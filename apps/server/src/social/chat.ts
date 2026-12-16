import {
  CHAT_MESSAGE_MAX,
  resolvePlayerAvatarUrl,
  sanitizePlayerText,
  type ChatConversationSummary,
  type ChatMessage,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { SocialError } from "./errors.js";
import {
  assertActionRateLimit,
  resetAllActionRateLimitsForTests,
} from "../security/actionRateLimit.js";
import { assertAccountCanSpeak } from "../security/moderation.js";
import {
  getProfileByAccountId,
  requireProfileByNick,
} from "./profile.js";
import {
  isBlockedEitherWay,
  isBlockedBy,
  isMuted,
} from "./relations.js";

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_nick: string;
  body: string;
  created_at: Date;
}


function toMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderNick: row.sender_nick,
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };
}

export async function requireOwnProfile(accountId: string) {
  const profile = await getProfileByAccountId(accountId);
  if (!profile) {
    throw new SocialError(
      "Claim a UserFaces nick before chatting",
      400,
      "NICK_REQUIRED",
    );
  }
  return profile;
}

async function findDmBetween(
  a: string,
  b: string,
): Promise<string | null> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT c.id
     FROM chat_conversations c
     JOIN chat_participants p1 ON p1.conversation_id = c.id AND p1.account_id = $1
     JOIN chat_participants p2 ON p2.conversation_id = c.id AND p2.account_id = $2
     LIMIT 1`,
    [a, b],
  );
  return rows[0]?.id ?? null;
}

export async function openConversationWithNick(
  accountId: string,
  nick: string,
): Promise<ChatConversationSummary> {
  await requireOwnProfile(accountId);
  const peer = await requireProfileByNick(nick);
  if (peer.accountId === accountId) {
    throw new SocialError("Cannot chat with yourself", 400, "SELF_CHAT");
  }
  if (await isBlockedEitherWay(accountId, peer.accountId)) {
    throw new SocialError(
      "Cannot open chat. Blocked",
      403,
      "BLOCKED",
    );
  }

  let conversationId = await findDmBetween(accountId, peer.accountId);
  if (!conversationId) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO chat_conversations DEFAULT VALUES RETURNING id`,
      );
      conversationId = rows[0]!.id;
      await client.query(
        `INSERT INTO chat_participants (conversation_id, account_id)
         VALUES ($1, $2), ($1, $3)`,
        [conversationId, accountId, peer.accountId],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  const list = await listConversations(accountId);
  const found = list.find((c) => c.id === conversationId);
  if (!found) {
    return {
      id: conversationId,
      peerNick: peer.nick,
      peerAccountId: peer.accountId,
      peerAvatarUrl: resolvePlayerAvatarUrl(peer.nick, peer.avatarId),
      lastMessage: null,
      muted: await isMuted(accountId, peer.accountId),
      blocked: await isBlockedBy(accountId, peer.accountId),
      updatedAt: new Date().toISOString(),
    };
  }
  return found;
}

export async function listConversations(
  accountId: string,
): Promise<ChatConversationSummary[]> {
  await requireOwnProfile(accountId);

  const { rows } = await pool.query<{
    id: string;
    peer_account_id: string;
    peer_nick: string;
    peer_avatar_id: string | null;
    updated_at: Date;
    muted: boolean;
    blocked: boolean;
    last_id: string | null;
    last_sender_id: string | null;
    last_sender_nick: string | null;
    last_body: string | null;
    last_created_at: Date | null;
  }>(
    `SELECT c.id,
            peer.account_id AS peer_account_id,
            peer_prof.nick AS peer_nick,
            peer_prof.avatar_id AS peer_avatar_id,
            COALESCE(lm.created_at, c.created_at) AS updated_at,
            EXISTS (
              SELECT 1 FROM userfaces_mutes m
              WHERE m.account_id = $1 AND m.muted_account_id = peer.account_id
            ) AS muted,
            EXISTS (
              SELECT 1 FROM userfaces_blocks b
              WHERE b.account_id = $1 AND b.blocked_account_id = peer.account_id
            ) AS blocked,
            lm.id AS last_id,
            lm.sender_id AS last_sender_id,
            lm_nick.nick AS last_sender_nick,
            lm.body AS last_body,
            lm.created_at AS last_created_at
     FROM chat_conversations c
     JOIN chat_participants me ON me.conversation_id = c.id AND me.account_id = $1
     JOIN chat_participants peer
       ON peer.conversation_id = c.id AND peer.account_id <> $1
     JOIN userfaces_profiles peer_prof ON peer_prof.account_id = peer.account_id
     JOIN accounts peer_acc ON peer_acc.id = peer.account_id
       AND peer_acc.anonymized_at IS NULL
     LEFT JOIN LATERAL (
       SELECT m.id, m.sender_id, m.body, m.created_at
       FROM chat_messages m
       WHERE m.conversation_id = c.id
       ORDER BY m.created_at DESC
       LIMIT 1
     ) lm ON true
     LEFT JOIN userfaces_profiles lm_nick ON lm_nick.account_id = lm.sender_id
     WHERE NOT EXISTS (
       SELECT 1 FROM userfaces_blocks b
       WHERE (b.account_id = $1 AND b.blocked_account_id = peer.account_id)
          OR (b.account_id = peer.account_id AND b.blocked_account_id = $1)
     )
     ORDER BY COALESCE(lm.created_at, c.created_at) DESC`,
    [accountId],
  );

  return rows.map((row) => ({
    id: row.id,
    peerNick: row.peer_nick,
    peerAccountId: row.peer_account_id,
    peerAvatarUrl: resolvePlayerAvatarUrl(row.peer_nick, row.peer_avatar_id),
    muted: row.muted,
    blocked: row.blocked,
    updatedAt: row.updated_at.toISOString(),
    lastMessage:
      row.last_id &&
      row.last_sender_id &&
      row.last_sender_nick &&
      row.last_body &&
      row.last_created_at
        ? {
            id: row.last_id,
            conversationId: row.id,
            senderId: row.last_sender_id,
            senderNick: row.last_sender_nick,
            body: row.last_body,
            createdAt: row.last_created_at.toISOString(),
          }
        : null,
  }));
}

async function assertParticipant(
  conversationId: string,
  accountId: string,
): Promise<{ peerId: string }> {
  const { rows } = await pool.query<{ account_id: string }>(
    `SELECT account_id FROM chat_participants WHERE conversation_id = $1`,
    [conversationId],
  );
  if (rows.length !== 2) {
    throw new SocialError("Conversation not found", 404, "CHAT_NOT_FOUND");
  }
  const ids = rows.map((r) => r.account_id);
  if (!ids.includes(accountId)) {
    throw new SocialError("Conversation not found", 404, "CHAT_NOT_FOUND");
  }
  const peerId = ids.find((id) => id !== accountId)!;
  const { rows: peerRows } = await pool.query<{ anonymized_at: Date | null }>(
    `SELECT anonymized_at FROM accounts WHERE id = $1`,
    [peerId],
  );
  if (!peerRows[0] || peerRows[0].anonymized_at) {
    throw new SocialError("Conversation not found", 404, "CHAT_NOT_FOUND");
  }
  if (await isBlockedEitherWay(accountId, peerId)) {
    throw new SocialError("Cannot use this chat. Blocked", 403, "BLOCKED");
  }
  return { peerId };
}

export async function listMessages(
  accountId: string,
  conversationId: string,
  before?: string,
  limit = 50,
): Promise<ChatMessage[]> {
  await requireOwnProfile(accountId);
  const { peerId } = await assertParticipant(conversationId, accountId);
  const muted = await isMuted(accountId, peerId);
  const take = Math.min(Math.max(limit, 1), 100);

  const params: unknown[] = [conversationId, take];
  let beforeClause = "";
  let muteClause = "";
  if (before) {
    params.push(before);
    beforeClause = `AND m.created_at < (
      SELECT created_at FROM chat_messages WHERE id = $${params.length}
    )`;
  }
  if (muted) {
    params.push(peerId);
    muteClause = `AND m.sender_id <> $${params.length}`;
  }

  const { rows } = await pool.query<MessageRow>(
    `SELECT m.id, m.conversation_id, m.sender_id, p.nick AS sender_nick,
            m.body, m.created_at
     FROM chat_messages m
     JOIN userfaces_profiles p ON p.account_id = m.sender_id
     WHERE m.conversation_id = $1
       ${beforeClause}
       ${muteClause}
     ORDER BY m.created_at DESC
     LIMIT $2`,
    params,
  );

  // Return chronological for UI
  return rows.map(toMessage).reverse();
}

export async function sendMessage(
  accountId: string,
  conversationId: string,
  bodyRaw: string,
): Promise<{ message: ChatMessage; peerId: string; peerMutedSender: boolean }> {
  await requireOwnProfile(accountId);
  const { peerId } = await assertParticipant(conversationId, accountId);
  await assertAccountCanSpeak(accountId);
  await assertActionRateLimit("chatDm", accountId);

  const body = sanitizePlayerText(bodyRaw, CHAT_MESSAGE_MAX);
  if (body.length < 1) {
    throw new SocialError(
      `Message must be 1 to ${CHAT_MESSAGE_MAX} characters`,
      400,
      "INVALID_BODY",
    );
  }

  const { rows } = await pool.query<MessageRow>(
    `WITH inserted AS (
       INSERT INTO chat_messages (conversation_id, sender_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, conversation_id, sender_id, body, created_at
     )
     SELECT i.id, i.conversation_id, i.sender_id, p.nick AS sender_nick,
            i.body, i.created_at
     FROM inserted i
     JOIN userfaces_profiles p ON p.account_id = i.sender_id`,
    [conversationId, accountId, body],
  );
  const message = toMessage(rows[0]!);
  const peerMutedSender = await isMuted(peerId, accountId);
  return { message, peerId, peerMutedSender };
}

/** Test helper — clear Redis / memory action limits */
export async function clearChatRateLimitsForTests(): Promise<void> {
  await resetAllActionRateLimitsForTests();
}
