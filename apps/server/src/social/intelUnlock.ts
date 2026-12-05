/**
 * Spy unlock pairs (observer → target) with frozen intel snapshots.
 * Duration/cost: none (design). Refresh = run Spy again.
 */
import type {
  ProfileHiddenIntel,
  ProfileSubjectKind,
  TargetKind,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";

export interface ProfileIntelUnlockRow {
  targetKind: ProfileSubjectKind | TargetKind;
  targetId: string;
  unlockedAt: string;
  snappedAt: string | null;
  values: ProfileHiddenIntel | null;
}

export async function hasProfileIntelUnlock(
  observerAccountId: string,
  targetKind: string,
  targetId: string,
): Promise<boolean> {
  const { rows } = await pool.query<{ ok: number }>(
    `SELECT 1 AS ok
     FROM profile_intel_unlocks
     WHERE observer_account_id = $1
       AND target_kind = $2
       AND target_id = $3
     LIMIT 1`,
    [observerAccountId, targetKind, targetId],
  );
  return rows.length > 0;
}

export async function getProfileIntelUnlock(
  observerAccountId: string,
  targetKind: string,
  targetId: string,
): Promise<ProfileIntelUnlockRow | null> {
  const { rows } = await pool.query<{
    target_kind: string;
    target_id: string;
    unlocked_at: Date;
    snapped_at: Date | null;
    money: string | null;
    has_server: boolean | null;
    agent_count: number | null;
    data_qty: number | null;
  }>(
    `SELECT target_kind, target_id, unlocked_at, snapped_at,
            money::text, has_server, agent_count, data_qty
     FROM profile_intel_unlocks
     WHERE observer_account_id = $1
       AND target_kind = $2
       AND target_id = $3
     LIMIT 1`,
    [observerAccountId, targetKind, targetId],
  );
  const row = rows[0];
  if (!row) return null;
  const hasSnapshot = row.snapped_at != null && row.money != null;
  return {
    targetKind: row.target_kind as ProfileSubjectKind,
    targetId: row.target_id,
    unlockedAt: row.unlocked_at.toISOString(),
    snappedAt: row.snapped_at ? row.snapped_at.toISOString() : null,
    values: hasSnapshot
      ? {
          // Decimal string from BIGINT::text — do not use Number().
          money: row.money!,
          hasServer: row.has_server,
          agentCount: row.agent_count,
          dataQty: Math.max(0, Number(row.data_qty) || 0),
        }
      : null,
  };
}

/** Persist or refresh a spy snapshot (permanent unlock pair). */
export async function upsertSpyIntelSnapshot(
  observerAccountId: string,
  targetKind: string,
  targetId: string,
  values: ProfileHiddenIntel,
  client?: { query: typeof pool.query },
): Promise<void> {
  const db = client ?? pool;
  await db.query(
    `INSERT INTO profile_intel_unlocks (
       observer_account_id, target_kind, target_id,
       money, has_server, agent_count, data_qty, snapped_at, unlocked_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, now(), now())
     ON CONFLICT (observer_account_id, target_kind, target_id) DO UPDATE
       SET money = EXCLUDED.money,
           has_server = EXCLUDED.has_server,
           agent_count = EXCLUDED.agent_count,
           data_qty = EXCLUDED.data_qty,
           snapped_at = EXCLUDED.snapped_at`,
    [
      observerAccountId,
      targetKind,
      targetId,
      values.money,
      values.hasServer,
      values.agentCount,
      values.dataQty,
    ],
  );
}

/** Test helper: grant unlock without snapshot (legacy scaffold). */
export async function grantProfileIntelUnlock(
  observerAccountId: string,
  targetKind: ProfileSubjectKind,
  targetId: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO profile_intel_unlocks (observer_account_id, target_kind, target_id)
     VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [observerAccountId, targetKind, targetId],
  );
}
