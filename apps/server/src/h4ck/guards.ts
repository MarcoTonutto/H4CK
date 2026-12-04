/** Player lock helpers and H4CK install / police / running-job guards. */
import type { PoolClient } from "pg";
import { isAppInstalled } from "../economy/store.js";
import { assertPoliceLockInactive } from "../economy/police.js";
import type { HackJobRow, PlayerHackRow } from "./types.js";

export async function requireH4ckInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "h4ck");
  if (!installed) {
    throw Object.assign(
      new Error("H4CK is not installed. Get it from Store"),
      { statusCode: 403 },
    );
  }
}

export async function lockPlayer(
  client: PoolClient,
  accountId: string,
): Promise<PlayerHackRow> {
  const { rows } = await client.query<PlayerHackRow>(
    `SELECT money::text, memory_cap, memory_used, has_server,
            memory_level, power_level, speed_level, security_level,
            tracking, tracking_updated_at, active_job_id, police_lock_until,
            a.created_at
     FROM player_state ps
     JOIN accounts a ON a.id = ps.account_id
     WHERE ps.account_id = $1
     FOR UPDATE OF ps`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }
  return row;
}

export function assertNotPoliceLocked(row: PlayerHackRow): void {
  assertPoliceLockInactive(row.police_lock_until);
}

/** Manual (player) running job only — agents use their own slot. */
export async function getRunningManualJob(
  client: PoolClient,
  accountId: string,
): Promise<HackJobRow | null> {
  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL
     LIMIT 1
     FOR UPDATE`,
    [accountId],
  );
  return rows[0] ?? null;
}

export async function getRunningAgentJob(
  client: PoolClient,
  agentId: string,
): Promise<HackJobRow | null> {
  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE agent_id = $1 AND status = 'running'
     LIMIT 1
     FOR UPDATE`,
    [agentId],
  );
  return rows[0] ?? null;
}
