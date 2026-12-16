import { pool } from "../db/pool.js";

export async function listMutedNicks(accountId: string): Promise<string[]> {
  const { rows } = await pool.query<{ nick: string }>(
    `SELECT p.nick
     FROM userfaces_mutes m
     JOIN userfaces_profiles p ON p.account_id = m.muted_account_id
     JOIN accounts a ON a.id = m.muted_account_id
       AND a.anonymized_at IS NULL
     WHERE m.account_id = $1
     ORDER BY p.nick_lower`,
    [accountId],
  );
  return rows.map((r) => r.nick);
}

export async function listBlockedNicks(accountId: string): Promise<string[]> {
  const { rows } = await pool.query<{ nick: string }>(
    `SELECT p.nick
     FROM userfaces_blocks b
     JOIN userfaces_profiles p ON p.account_id = b.blocked_account_id
     JOIN accounts a ON a.id = b.blocked_account_id
       AND a.anonymized_at IS NULL
     WHERE b.account_id = $1
     ORDER BY p.nick_lower`,
    [accountId],
  );
  return rows.map((r) => r.nick);
}
