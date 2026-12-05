/**
 * Spy-hack unlock pairs (observer → target). Duration/cost TBD; structure only.
 */
import type { ProfileSubjectKind } from "@h4ck/shared";
import { pool } from "../db/pool.js";

export async function hasProfileIntelUnlock(
  observerAccountId: string,
  targetKind: ProfileSubjectKind,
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

/** Test / future spy-hack helper: grant unlock without cost/duration rules. */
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
