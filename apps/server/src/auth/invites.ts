/**
 * Admin-issued one-time invite codes for new registration.
 * Plaintext is returned only at creation; the database stores a hash.
 */
import { randomBytes } from "node:crypto";
import {
  INVALID_INVITE_CODE_MESSAGE,
  INVITE_CODE_PREFIX_LENGTH,
  INVITE_CODE_RANDOM_BYTES,
  INVITE_FAIL_LIMIT_PER_IP,
  INVITE_FAIL_WINDOW_MS,
  INVITE_RATE_LIMIT_MESSAGE,
  type AdminInviteCodeListItem,
  type AdminInviteStatus,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { redis } from "../redis.js";
import { hashToken } from "./crypto.js";

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

export function invalidInviteError(): Error {
  return httpError(INVALID_INVITE_CODE_MESSAGE, 400);
}

export function inviteRateLimitError(): Error {
  return httpError(INVITE_RATE_LIMIT_MESSAGE, 429);
}

export function generatePlainInviteCode(): string {
  return randomBytes(INVITE_CODE_RANDOM_BYTES).toString("base64url");
}

function normalizeInviteCode(raw: string | undefined): string {
  return (raw ?? "").trim();
}

function invitePrefix(code: string): string {
  return code.slice(0, INVITE_CODE_PREFIX_LENGTH);
}

function inviteStatus(row: {
  used_at: Date | null;
  revoked_at: Date | null;
}): AdminInviteStatus {
  if (row.used_at) return "used";
  if (row.revoked_at) return "revoked";
  return "unused";
}

async function writeInviteAudit(
  client: PoolClient,
  opts: {
    actorAccountId: string | null;
    actorLabel: string;
    action: "create_invite" | "consume_invite" | "revoke_invite";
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

export async function createInviteCode(opts: {
  actorAccountId: string | null;
  actorLabel: string;
}): Promise<{
  id: string;
  code: string;
  prefix: string;
  createdAt: string;
}> {
  const code = generatePlainInviteCode();
  const codeHash = hashToken(code);
  const prefix = invitePrefix(code);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      created_at: Date;
    }>(
      `INSERT INTO invite_codes (
         code_hash, code_prefix, created_by_account_id, created_by_label
       ) VALUES ($1, $2, $3, $4)
       RETURNING id, created_at`,
      [codeHash, prefix, opts.actorAccountId, opts.actorLabel],
    );
    const row = rows[0];
    if (!row) {
      throw httpError("Failed to create invite", 500);
    }
    await writeInviteAudit(client, {
      actorAccountId: opts.actorAccountId,
      actorLabel: opts.actorLabel,
      action: "create_invite",
      targetAccountId: null,
      targetNick: null,
      detail: { inviteId: row.id, prefix },
    });
    await client.query("COMMIT");
    return {
      id: row.id,
      code,
      prefix,
      createdAt: row.created_at.toISOString(),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listInviteCodes(): Promise<AdminInviteCodeListItem[]> {
  const { rows } = await pool.query<{
    id: string;
    code_prefix: string;
    created_at: Date;
    created_by_label: string;
    used_at: Date | null;
    used_by_account_id: string | null;
    revoked_at: Date | null;
    used_by_nick: string | null;
    used_by_email: string | null;
  }>(
    `SELECT
       i.id,
       i.code_prefix,
       i.created_at,
       i.created_by_label,
       i.used_at,
       i.used_by_account_id,
       i.revoked_at,
       p.nick AS used_by_nick,
       a.email AS used_by_email
     FROM invite_codes i
     LEFT JOIN accounts a ON a.id = i.used_by_account_id
     LEFT JOIN userfaces_profiles p ON p.account_id = i.used_by_account_id
     ORDER BY i.created_at DESC
     LIMIT 200`,
  );

  return rows.map((row) => ({
    id: row.id,
    prefix: row.code_prefix,
    status: inviteStatus(row),
    createdAt: row.created_at.toISOString(),
    createdByLabel: row.created_by_label,
    usedAt: row.used_at ? row.used_at.toISOString() : null,
    usedByAccountId: row.used_by_account_id,
    usedByNick: row.used_by_nick,
    usedByEmail: row.used_by_email,
    revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
  }));
}

export async function revokeInviteCode(
  inviteId: string,
  opts: { actorAccountId: string | null; actorLabel: string },
): Promise<{ id: string; status: AdminInviteStatus }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      used_at: Date | null;
      revoked_at: Date | null;
      code_prefix: string;
    }>(
      `SELECT id, used_at, revoked_at, code_prefix
       FROM invite_codes
       WHERE id = $1
       FOR UPDATE`,
      [inviteId],
    );
    const row = rows[0];
    if (!row) {
      throw httpError("Invite not found", 404);
    }
    if (row.used_at) {
      throw httpError("This invite is already used", 400);
    }
    if (row.revoked_at) {
      await client.query("COMMIT");
      return { id: row.id, status: "revoked" };
    }
    await client.query(
      `UPDATE invite_codes SET revoked_at = now() WHERE id = $1`,
      [row.id],
    );
    await writeInviteAudit(client, {
      actorAccountId: opts.actorAccountId,
      actorLabel: opts.actorLabel,
      action: "revoke_invite",
      targetAccountId: null,
      targetNick: null,
      detail: { inviteId: row.id, prefix: row.code_prefix },
    });
    await client.query("COMMIT");
    return { id: row.id, status: "revoked" };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Lock an unused invite inside an open transaction. Caller marks it used
 * after the account row exists. Never logs or returns the plaintext.
 */
export async function lockUnusedInvite(
  client: PoolClient,
  rawCode: string | undefined,
): Promise<{ inviteId: string; prefix: string }> {
  const code = normalizeInviteCode(rawCode);
  if (code.length < 16 || code.length > 64) {
    throw invalidInviteError();
  }
  const codeHash = hashToken(code);
  const { rows } = await client.query<{
    id: string;
    code_prefix: string;
    used_at: Date | null;
    revoked_at: Date | null;
  }>(
    `SELECT id, code_prefix, used_at, revoked_at
     FROM invite_codes
     WHERE code_hash = $1
     FOR UPDATE`,
    [codeHash],
  );
  const row = rows[0];
  if (!row || row.used_at || row.revoked_at) {
    throw invalidInviteError();
  }
  return { inviteId: row.id, prefix: row.code_prefix };
}

export async function markInviteUsed(
  client: PoolClient,
  inviteId: string,
  accountId: string,
  prefix: string,
): Promise<void> {
  const updated = await client.query(
    `UPDATE invite_codes
     SET used_at = now(), used_by_account_id = $2
     WHERE id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
    [inviteId, accountId],
  );
  if ((updated.rowCount ?? 0) !== 1) {
    throw invalidInviteError();
  }
  await writeInviteAudit(client, {
    actorAccountId: null,
    actorLabel: "register",
    action: "consume_invite",
    targetAccountId: accountId,
    targetNick: null,
    detail: { inviteId, prefix },
  });
}

const memoryFails = new Map<string, { count: number; resetAt: number }>();

function memoryBucket(ip: string): { count: number; resetAt: number } {
  const now = Date.now();
  const cur = memoryFails.get(ip);
  if (!cur || cur.resetAt <= now) {
    const next = { count: 0, resetAt: now + INVITE_FAIL_WINDOW_MS };
    memoryFails.set(ip, next);
    return next;
  }
  return cur;
}

function redisFailKey(ip: string): string {
  return `invite:fail:${ip.slice(0, 64)}`;
}

async function readFailCount(ip: string): Promise<number> {
  if (redis.status === "ready") {
    try {
      const raw = await redis.get(redisFailKey(ip));
      return raw ? Number(raw) || 0 : 0;
    } catch {
      /* fall through to memory */
    }
  }
  return memoryBucket(ip).count;
}

export async function assertInviteAttemptAllowed(ip: string): Promise<void> {
  const count = await readFailCount(ip || "unknown");
  if (count >= INVITE_FAIL_LIMIT_PER_IP) {
    throw inviteRateLimitError();
  }
}

export async function recordInviteFailure(ip: string): Promise<void> {
  const keyIp = ip || "unknown";
  if (redis.status === "ready") {
    try {
      const key = redisFailKey(keyIp);
      const n = await redis.incr(key);
      if (n === 1) {
        await redis.pexpire(key, INVITE_FAIL_WINDOW_MS);
      }
      return;
    } catch {
      /* fall through to memory */
    }
  }
  const bucket = memoryBucket(keyIp);
  bucket.count += 1;
}

export function isInvalidInviteError(err: unknown): boolean {
  return (
    err instanceof Error &&
    err.message === INVALID_INVITE_CODE_MESSAGE &&
    typeof err === "object" &&
    "statusCode" in err &&
    Number((err as { statusCode: number }).statusCode) === 400
  );
}
