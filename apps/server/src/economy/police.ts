import {
  TRACKING_AFTER_POLICE,
  TRACKING_DECAY_MS,
  decayTracking,
  policeLockDurationMs,
  trackingAfterPolice,
  trackingDecayWindowMs,
  type OsStatusResponse,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool, query } from "../db/pool.js";

export interface PoliceRaidResult {
  confiscatedQty: number;
  confiscatedPackets: number;
  lockUntil: string;
  lockMs: number;
  trackingAfter: number;
}

interface TrackingRow {
  tracking: number;
  tracking_updated_at: Date;
  police_lock_until: Date | null;
  dead_drop_quick_cool_level: number;
  dead_drop_soft_restart_level: number;
}

function policeLockError(): Error {
  return Object.assign(
    new Error("Police lock. Only chat works"),
    { statusCode: 403, code: "POLICE_LOCK" },
  );
}

export function isPoliceLockActive(
  lockUntil: Date | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  return Boolean(lockUntil && lockUntil.getTime() > nowMs);
}

export function assertPoliceLockInactive(
  lockUntil: Date | null | undefined,
  nowMs: number = Date.now(),
): void {
  if (isPoliceLockActive(lockUntil, nowMs)) {
    throw policeLockError();
  }
}

/** Gate mutations while OS tools are offline. */
export async function assertAccountNotPoliceLocked(
  accountId: string,
): Promise<void> {
  const { rows } = await query<{ police_lock_until: Date | null }>(
    `SELECT police_lock_until FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  assertPoliceLockInactive(rows[0]?.police_lock_until ?? null);
}

/**
 * Mark every occupying packet as protected by the latest Backup snapshot.
 */
export async function markPacketsBackedUp(
  client: PoolClient,
  accountId: string,
): Promise<number> {
  const { rowCount } = await client.query(
    `UPDATE data_packets
     SET backed_up = TRUE
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE
       AND backed_up = FALSE`,
    [accountId],
  );
  return rowCount ?? 0;
}

/**
 * Lazy decay: persist when the value moved (avoids write storms at 0).
 * Lay Low shortens the decay window.
 */
export async function applyTrackingDecay(
  client: PoolClient,
  accountId: string,
  nowMs: number = Date.now(),
): Promise<number> {
  const { rows } = await client.query<TrackingRow>(
    `SELECT tracking, tracking_updated_at, police_lock_until,
            dead_drop_quick_cool_level, dead_drop_soft_restart_level
     FROM player_state
     WHERE account_id = $1
     FOR UPDATE`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }

  const decayWindowMs = trackingDecayWindowMs(
    row.dead_drop_quick_cool_level ?? 0,
  );
  const next = decayTracking(
    Number(row.tracking),
    row.tracking_updated_at.getTime(),
    nowMs,
    decayWindowMs,
  );

  if (Math.abs(next - Number(row.tracking)) >= 0.0001) {
    await client.query(
      `UPDATE player_state
       SET tracking = $2,
           tracking_updated_at = $3::timestamptz,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, next, new Date(nowMs).toISOString()],
    );
  }

  return next;
}

export async function readDecayedTracking(
  accountId: string,
  nowMs: number = Date.now(),
): Promise<{ tracking: number; policeLockUntil: Date | null }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tracking = await applyTrackingDecay(client, accountId, nowMs);
    const { rows } = await client.query<{ police_lock_until: Date | null }>(
      `SELECT police_lock_until FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    await client.query("COMMIT");
    return {
      tracking,
      policeLockUntil: rows[0]?.police_lock_until ?? null,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getOsStatus(accountId: string): Promise<OsStatusResponse> {
  const clock = getGlobalClock();
  const nowMs = new Date(clock.nowUtc).getTime();
  const { tracking, policeLockUntil } = await readDecayedTracking(
    accountId,
    nowMs,
  );
  const untilIso = policeLockUntil ? policeLockUntil.toISOString() : null;
  return {
    tracking,
    policeLockUntil: untilIso,
    policeLocked: isPoliceLockActive(policeLockUntil, nowMs),
    gameDayUtc: clock.gameDayUtc,
    nowUtc: clock.nowUtc,
  };
}

/**
 * Confiscate unprotected data, cancel other running hacks, set lock + Burner Identity heat.
 * Caller must hold player_state FOR UPDATE in the same transaction.
 */
export async function applyPoliceRaid(
  client: PoolClient,
  accountId: string,
  nowMs: number = Date.now(),
): Promise<PoliceRaidResult> {
  // Spare Backup snapshots and data reserved by running Scam/Sabotage jobs.
  const { rows: seized } = await client.query<{ id: string; qty: number }>(
    `DELETE FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE
       AND backed_up = FALSE
       AND reserved_by_job_id IS NULL
     RETURNING id, qty`,
    [accountId],
  );
  const { dropShowcasedDataAfterRaid } = await import("../social/showcase.js");
  await dropShowcasedDataAfterRaid(
    client,
    accountId,
    seized.map((row) => row.id),
  );

  const confiscatedQty = seized.reduce((sum, p) => sum + Number(p.qty), 0);
  const confiscatedPackets = seized.length;

  const { rows: remain } = await client.query<{ used: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS used
     FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE`,
    [accountId],
  );
  const memoryUsed = Number(remain[0]?.used ?? 0);

  await client.query(
    `UPDATE player_state
     SET memory_used = $2,
         updated_at = now()
     WHERE account_id = $1`,
    [accountId, memoryUsed],
  );

  // Cancel any other running jobs (MVP: usually none while finishing a fail)
  await client.query(
    `UPDATE hack_jobs
     SET status = 'cancelled_by_police',
         completed_at = now(),
         result_json = jsonb_build_object('ok', false, 'reason', 'police_raid')
     WHERE attacker_id = $1
       AND status = 'running'`,
    [accountId],
  );

  // After cancel: reserved data becomes free again (was spared from confiscation).
  await client.query(
    `UPDATE data_packets dp
     SET reserved_by_job_id = NULL
     WHERE dp.owner_account_id = $1
       AND dp.reserved_by_job_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM hack_jobs hj
         WHERE hj.id = dp.reserved_by_job_id
           AND hj.status = 'running'
       )`,
    [accountId],
  );

  const lockMs = policeLockDurationMs(confiscatedQty);
  const lockUntilDate = new Date(nowMs + lockMs);
  const lockUntil = lockUntilDate.toISOString();

  const { rows: levelRows } = await client.query<{
    dead_drop_soft_restart_level: number;
  }>(
    `SELECT dead_drop_soft_restart_level FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const after = trackingAfterPolice(
    levelRows[0]?.dead_drop_soft_restart_level ?? 0,
  );

  const nowIso = new Date(nowMs).toISOString();
  await client.query(
    `UPDATE player_state
     SET tracking = $2,
         tracking_updated_at = $3::timestamptz,
         police_lock_until = $4::timestamptz,
         updated_at = now()
     WHERE account_id = $1`,
    [accountId, after, nowIso, lockUntil],
  );

  return {
    confiscatedQty,
    confiscatedPackets,
    lockUntil,
    lockMs,
    trackingAfter: after,
  };
}

/**
 * Bump Interception after a Steal/Scam fail. May trigger a police raid at full bar.
 * Caller must hold player_state FOR UPDATE.
 * `heatBump` comes from {@link interceptionFailBumpForAttacker} (dynamic + upgrades).
 */
export async function bumpTrackingOnFail(
  client: PoolClient,
  accountId: string,
  currentTracking: number,
  trackingUpdatedAt: Date,
  heatBump: number,
  nowMs: number = Date.now(),
): Promise<
  | { raided: false; trackingAfter: number; heatBump: number }
  | ({ raided: true; heatBump: number } & PoliceRaidResult)
> {
  const bump = Math.min(1, Math.max(0, heatBump));
  const { rows } = await client.query<{ dead_drop_quick_cool_level: number }>(
    `SELECT dead_drop_quick_cool_level FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const decayWindowMs = trackingDecayWindowMs(
    rows[0]?.dead_drop_quick_cool_level ?? 0,
  );
  const decayed = decayTracking(
    currentTracking,
    trackingUpdatedAt.getTime(),
    nowMs,
    decayWindowMs,
  );
  const nextTracking = Math.min(1, decayed + bump);

  if (nextTracking >= 1) {
    const raid = await applyPoliceRaid(client, accountId, nowMs);
    return { raided: true, heatBump: bump, ...raid };
  }

  await client.query(
    `UPDATE player_state
     SET tracking = $2,
         tracking_updated_at = $3::timestamptz,
         updated_at = now()
     WHERE account_id = $1`,
    [accountId, nextTracking, new Date(nowMs).toISOString()],
  );

  return { raided: false, trackingAfter: nextTracking, heatBump: bump };
}

/** Re-export base constants for callers that still need the level-0 windows. */
export { TRACKING_AFTER_POLICE, TRACKING_DECAY_MS };
