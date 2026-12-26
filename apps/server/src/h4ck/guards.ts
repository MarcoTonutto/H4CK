/** Player lock helpers and H4CK install / police / running-job guards. */
import type { PoolClient } from "pg";
import { parallelThreadsManualSlotCap } from "@h4ck/shared";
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

export async function requireFakeNewserInstalled(
  accountId: string,
): Promise<void> {
  const installed = await isAppInstalled(accountId, "fakenewser");
  if (!installed) {
    throw Object.assign(
      new Error("FakeNewser is not installed. Get it from Store"),
      { statusCode: 403, code: "FAKENEWSER_NOT_INSTALLED" },
    );
  }
}

/** In-flight nation jobs started from H4CK can still finish or cancel. */
export async function requireAiHelpersInstalled(
  accountId: string,
): Promise<void> {
  const installed = await isAppInstalled(accountId, "aihelpers");
  if (!installed) {
    throw Object.assign(
      new Error("AIHelpers is not installed. Buy it from Store"),
      { statusCode: 403, code: "AIHELPERS_NOT_INSTALLED" },
    );
  }
}

/** In-flight nation jobs started from H4CK can still finish or cancel. */
export async function requireH4ckOrFakeNewserInstalled(
  accountId: string,
): Promise<void> {
  const h4ck = await isAppInstalled(accountId, "h4ck");
  const fake = await isAppInstalled(accountId, "fakenewser");
  if (!h4ck && !fake) {
    throw Object.assign(
      new Error("H4CK or FakeNewser is not installed. Get it from Store"),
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
            loot_level, tracking, tracking_updated_at, active_job_id,
            parallel_threads_level, police_lock_until,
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
     WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL AND helper_id IS NULL
     ORDER BY started_at ASC
     LIMIT 1
     FOR UPDATE`,
    [accountId],
  );
  return rows[0] ?? null;
}

/** All running manual jobs for the account (locks rows). Oldest first. */
export async function listRunningManualJobs(
  client: PoolClient,
  accountId: string,
): Promise<HackJobRow[]> {
  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL AND helper_id IS NULL
     ORDER BY started_at ASC
     FOR UPDATE`,
    [accountId],
  );
  return rows;
}

/**
 * Refuse a new manual hack when Parallel Threads slots are full.
 * Agent jobs must not call this.
 */
export function assertManualHackSlotAvailable(
  row: PlayerHackRow,
  runningManualCount: number,
): void {
  const cap = parallelThreadsManualSlotCap(row.parallel_threads_level ?? 0);
  if (runningManualCount >= cap) {
    throw Object.assign(
      new Error(
        cap <= 1
          ? "Already running a hack. Finish it first"
          : `All ${cap} Parallel Threads slots are busy. Finish one first`,
      ),
      { statusCode: 409, code: "HACK_IN_PROGRESS" },
    );
  }
}

export async function getRunningHelperJob(
  client: PoolClient,
  helperId: string,
): Promise<HackJobRow | null> {
  const { rows } = await client.query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE helper_id = $1 AND status = 'running'
     LIMIT 1
     FOR UPDATE`,
    [helperId],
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
