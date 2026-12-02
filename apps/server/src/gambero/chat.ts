import { GAMBERO_ACCOUNT_ID, GAMBERO_NICK } from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { notifyChatMessage } from "../notifications/service.js";
import { sendToAccount } from "../realtime/hub.js";

export async function findOrCreateGamberoDm(playerId: string): Promise<string> {
  const { rows: existing } = await pool.query<{ id: string }>(
    `SELECT c.id
     FROM chat_conversations c
     JOIN chat_participants p1 ON p1.conversation_id = c.id AND p1.account_id = $1
     JOIN chat_participants p2 ON p2.conversation_id = c.id AND p2.account_id = $2
     LIMIT 1`,
    [playerId, GAMBERO_ACCOUNT_ID],
  );
  if (existing[0]) return existing[0].id;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO chat_conversations DEFAULT VALUES RETURNING id`,
    );
    const conversationId = rows[0]!.id;
    await client.query(
      `INSERT INTO chat_participants (conversation_id, account_id)
       VALUES ($1, $2), ($1, $3)`,
      [conversationId, playerId, GAMBERO_ACCOUNT_ID],
    );
    await client.query("COMMIT");
    return conversationId;
  } catch (err) {
    await client.query("ROLLBACK");
    const again = await pool.query<{ id: string }>(
      `SELECT c.id
       FROM chat_conversations c
       JOIN chat_participants p1 ON p1.conversation_id = c.id AND p1.account_id = $1
       JOIN chat_participants p2 ON p2.conversation_id = c.id AND p2.account_id = $2
       LIMIT 1`,
      [playerId, GAMBERO_ACCOUNT_ID],
    );
    if (again.rows[0]) return again.rows[0].id;
    throw err;
  } finally {
    client.release();
  }
}

/** Always inserts a Gambero DM (no onboarding key dedupe). */
export async function deliverGamberoBody(
  playerId: string,
  body: string,
): Promise<void> {
  const conversationId = await findOrCreateGamberoDm(playerId);
  const { rows } = await pool.query<{
    id: string;
    conversation_id: string;
    sender_id: string;
    body: string;
    created_at: Date;
  }>(
    `INSERT INTO chat_messages (conversation_id, sender_id, body)
     VALUES ($1, $2, $3)
     RETURNING id, conversation_id, sender_id, body, created_at`,
    [conversationId, GAMBERO_ACCOUNT_ID, body],
  );
  const row = rows[0]!;
  const message = {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderNick: GAMBERO_NICK,
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };

  sendToAccount(playerId, { type: "chat.message", message });
  try {
    await notifyChatMessage(playerId, {
      conversationId,
      senderNick: GAMBERO_NICK,
      body,
      messageId: message.id,
    });
  } catch {
    /* notification must not block Gambero delivery */
  }
}
