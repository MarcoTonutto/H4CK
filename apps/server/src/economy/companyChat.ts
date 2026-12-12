/**
 * Player-company group chat: history, send, unread via chat_last_read_at.
 * Same message length / rate limit as UserFaces DM; history = Cipher base.
 */
import {
  COMPANY_CHAT_HISTORY_LIMIT,
  COMPANY_CHAT_MESSAGE_MAX,
  COMPANY_CHAT_SEND_MIN_INTERVAL_MS,
  resolvePlayerAvatarUrl,
  type CompanyChatHistoryResponse,
  type CompanyChatMessage,
  type CompanyChatStatusResponse,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getProfileByAccountId } from "../social/profile.js";

function fail(message: string, statusCode: number, code: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

const lastSendAt = new Map<string, number>();

interface EmploymentRow {
  company_id: string;
  company_name: string;
  joined_at: Date;
  chat_last_read_at: Date | null;
}

interface MessageRow {
  id: string;
  company_id: string;
  sender_id: string;
  sender_nick: string;
  sender_avatar_id: string | null;
  body: string;
  created_at: Date;
}

function toMessage(row: MessageRow): CompanyChatMessage {
  const nick = row.sender_nick;
  return {
    id: row.id,
    companyId: row.company_id,
    senderId: row.sender_id,
    senderNick: nick,
    senderAvatarUrl: resolvePlayerAvatarUrl(nick, row.sender_avatar_id),
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };
}

function enforceRateLimit(accountId: string): void {
  const now = Date.now();
  const prev = lastSendAt.get(accountId) ?? 0;
  if (now - prev < COMPANY_CHAT_SEND_MIN_INTERVAL_MS) {
    fail("Slow down. Chat rate limited", 429, "RATE_LIMIT");
  }
  lastSendAt.set(accountId, now);
}

async function employmentOf(
  client: PoolClient,
  accountId: string,
): Promise<EmploymentRow | null> {
  const { rows } = await client.query<EmploymentRow>(
    `SELECT e.company_id::text, c.name AS company_name,
            e.joined_at, e.chat_last_read_at
     FROM company_employees e
     JOIN player_companies c ON c.id = e.company_id
     WHERE e.account_id = $1
     LIMIT 1`,
    [accountId],
  );
  return rows[0] ?? null;
}

async function listEmployeeAccountIds(
  client: PoolClient,
  companyId: string,
): Promise<string[]> {
  const { rows } = await client.query<{ account_id: string }>(
    `SELECT account_id::text FROM company_employees WHERE company_id = $1`,
    [companyId],
  );
  return rows.map((r) => r.account_id);
}

async function pruneHistory(
  client: PoolClient,
  companyId: string,
  limit: number,
): Promise<void> {
  await client.query(
    `DELETE FROM company_chat_messages
     WHERE company_id = $1
       AND id NOT IN (
         SELECT id FROM company_chat_messages
         WHERE company_id = $1
         ORDER BY created_at DESC
         LIMIT $2
       )`,
    [companyId, limit],
  );
}

export async function getCompanyChatStatus(
  accountId: string,
): Promise<CompanyChatStatusResponse> {
  const client = await pool.connect();
  try {
    const me = await employmentOf(client, accountId);
    if (!me) {
      return {
        inCompany: false,
        companyId: null,
        companyName: null,
        chatUnreadCount: 0,
      };
    }
    const cursor = me.chat_last_read_at ?? me.joined_at;
    const { rows } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n
       FROM company_chat_messages
       WHERE company_id = $1
         AND sender_id <> $2
         AND created_at > $3`,
      [me.company_id, accountId, cursor],
    );
    return {
      inCompany: true,
      companyId: me.company_id,
      companyName: me.company_name,
      chatUnreadCount: Number(rows[0]?.n ?? 0),
    };
  } finally {
    client.release();
  }
}

export async function listCompanyChat(
  accountId: string,
  opts: { before?: string; limit?: number } = {},
): Promise<CompanyChatHistoryResponse> {
  const client = await pool.connect();
  try {
    const me = await employmentOf(client, accountId);
    if (!me) {
      fail("Join a company to use company chat", 403, "COMPANY_NOT_MEMBER");
    }
    const historyLimit = COMPANY_CHAT_HISTORY_LIMIT;
    const pageLimit = Math.min(
      historyLimit,
      Math.max(1, opts.limit ?? historyLimit),
    );

    const params: unknown[] = [me.company_id, pageLimit];
    let beforeClause = "";
    if (opts.before) {
      params.push(opts.before);
      beforeClause = `AND m.created_at < (
        SELECT created_at FROM company_chat_messages WHERE id = $${params.length}
      )`;
    }

    const { rows } = await client.query<MessageRow>(
      `SELECT m.id, m.company_id, m.sender_id,
              COALESCE(p.nick, 'unknown') AS sender_nick,
              p.avatar_id AS sender_avatar_id,
              m.body, m.created_at
       FROM company_chat_messages m
       LEFT JOIN userfaces_profiles p ON p.account_id = m.sender_id
       WHERE m.company_id = $1
         ${beforeClause}
       ORDER BY m.created_at DESC
       LIMIT $2`,
      params,
    );

    await client.query(
      `UPDATE company_employees
       SET chat_last_read_at = now()
       WHERE company_id = $1 AND account_id = $2`,
      [me.company_id, accountId],
    );

    return {
      messages: rows.map(toMessage).reverse(),
      historyLimit,
      companyId: me.company_id,
      companyName: me.company_name,
    };
  } finally {
    client.release();
  }
}

export async function sendCompanyChatMessage(
  accountId: string,
  bodyRaw: string,
): Promise<{
  message: CompanyChatMessage;
  recipientIds: string[];
}> {
  const profile = await getProfileByAccountId(accountId);
  if (!profile) {
    fail(
      "Claim a UserFaces nick before chatting",
      400,
      "NICK_REQUIRED",
    );
  }

  enforceRateLimit(accountId);
  const body = bodyRaw.trim();
  if (body.length < 1 || body.length > COMPANY_CHAT_MESSAGE_MAX) {
    fail(
      `Message must be 1 to ${COMPANY_CHAT_MESSAGE_MAX} characters`,
      400,
      "INVALID_BODY",
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await employmentOf(client, accountId);
    if (!me) {
      fail("Join a company to use company chat", 403, "COMPANY_NOT_MEMBER");
    }

    const { rows } = await client.query<MessageRow>(
      `WITH inserted AS (
         INSERT INTO company_chat_messages (company_id, sender_id, body)
         VALUES ($1, $2, $3)
         RETURNING id, company_id, sender_id, body, created_at
       )
       SELECT i.id, i.company_id, i.sender_id,
              COALESCE(p.nick, 'unknown') AS sender_nick,
              p.avatar_id AS sender_avatar_id,
              i.body, i.created_at
       FROM inserted i
       LEFT JOIN userfaces_profiles p ON p.account_id = i.sender_id`,
      [me.company_id, accountId, body],
    );
    const message = toMessage(rows[0]!);
    await pruneHistory(client, me.company_id, COMPANY_CHAT_HISTORY_LIMIT);
    await client.query(
      `UPDATE company_employees
       SET chat_last_read_at = now()
       WHERE company_id = $1 AND account_id = $2`,
      [me.company_id, accountId],
    );

    const recipients = (await listEmployeeAccountIds(client, me.company_id)).filter(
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

export async function markCompanyChatRead(accountId: string): Promise<void> {
  const client = await pool.connect();
  try {
    const me = await employmentOf(client, accountId);
    if (!me) {
      fail("Join a company to use company chat", 403, "COMPANY_NOT_MEMBER");
    }
    await client.query(
      `UPDATE company_employees
       SET chat_last_read_at = now()
       WHERE company_id = $1 AND account_id = $2`,
      [me.company_id, accountId],
    );
  } finally {
    client.release();
  }
}
