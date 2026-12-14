/**
 * Spy unlock pairs (observer → target) with frozen intel snapshots.
 * Duration/cost: none (design). Refresh = run Spy again.
 */
import type {
  ProfileHiddenIntel,
  ProfileSubjectKind,
  TargetKind,
} from "@h4ck/shared";
import { profileServerUpgradeLevels } from "@h4ck/shared";
import { pool } from "../db/pool.js";

export interface ProfileIntelUnlockRow {
  targetKind: ProfileSubjectKind | TargetKind;
  targetId: string;
  unlockedAt: string;
  snappedAt: string | null;
  values: ProfileHiddenIntel | null;
}

function levelOrZero(value: number | null | undefined): number {
  return Math.max(0, Math.floor(Number(value) || 0));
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
    memory_level: number | null;
    power_level: number | null;
    speed_level: number | null;
    security_level: number | null;
    loot_level: number | null;
    agent_count: number | null;
    data_qty: number | null;
  }>(
    `SELECT target_kind, target_id, unlocked_at, snapped_at,
            money::text, has_server, memory_level, power_level, speed_level,
            security_level, loot_level, agent_count, data_qty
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
  const hasLevelColumns =
    row.memory_level != null ||
    row.power_level != null ||
    row.speed_level != null ||
    row.security_level != null ||
    row.loot_level != null;
  let serverUpgrades: ProfileHiddenIntel["serverUpgrades"] = null;
  if (row.has_server == null && !hasLevelColumns) {
    serverUpgrades = null;
  } else if (hasLevelColumns) {
    serverUpgrades = profileServerUpgradeLevels({
      memoryLevel: levelOrZero(row.memory_level),
      powerLevel: levelOrZero(row.power_level),
      speedLevel: levelOrZero(row.speed_level),
      securityLevel: levelOrZero(row.security_level),
      lootLevel: levelOrZero(row.loot_level),
    });
  } else {
    // Legacy Spy snapshots only stored has_server; levels unknown until refresh.
    serverUpgrades = profileServerUpgradeLevels({
      memoryLevel: 0,
      powerLevel: 0,
      speedLevel: 0,
      securityLevel: 0,
      lootLevel: 0,
    });
  }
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
          serverUpgrades,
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
  const disk = values.serverUpgrades?.find((u) => u.id === "memory")?.level;
  const cpu = values.serverUpgrades?.find((u) => u.id === "power")?.level;
  const bandwidth = values.serverUpgrades?.find((u) => u.id === "speed")?.level;
  const firewall = values.serverUpgrades?.find(
    (u) => u.id === "security",
  )?.level;
  const loot = values.serverUpgrades?.find((u) => u.id === "loot")?.level;
  await db.query(
    `INSERT INTO profile_intel_unlocks (
       observer_account_id, target_kind, target_id,
       money, has_server, memory_level, power_level, speed_level, security_level,
       loot_level, agent_count, data_qty, snapped_at, unlocked_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now(), now())
     ON CONFLICT (observer_account_id, target_kind, target_id) DO UPDATE
       SET money = EXCLUDED.money,
           has_server = EXCLUDED.has_server,
           memory_level = EXCLUDED.memory_level,
           power_level = EXCLUDED.power_level,
           speed_level = EXCLUDED.speed_level,
           security_level = EXCLUDED.security_level,
           loot_level = EXCLUDED.loot_level,
           agent_count = EXCLUDED.agent_count,
           data_qty = EXCLUDED.data_qty,
           snapped_at = EXCLUDED.snapped_at`,
    [
      observerAccountId,
      targetKind,
      targetId,
      values.money,
      values.hasServer,
      disk ?? null,
      cpu ?? null,
      bandwidth ?? null,
      firewall ?? null,
      loot ?? null,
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
