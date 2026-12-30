/**
 * Syndicate upgrade purchases and per-account bonus lookups.
 */
import {
  SYNDICATE_UPGRADE_MAX_LEVEL,
  emptySyndicateUpgradeLevels,
  isSyndicateUpgradeAvailable,
  isSyndicateUpgradeId,
  syndicateDiscountFraction,
  syndicateDurationMult,
  syndicateHeatBlanketKeep,
  syndicateSecurityMult,
  syndicateSuccessChanceBonus,
  syndicateUpgradeNextCost,
  type SyndicateUpgradeId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import {
  getSyndicateStatus,
  syndicateInternal,
} from "./syndicate.js";

const { membershipOf, applyVaultDelta, requireInstalled } = syndicateInternal;

function localFail(message: string, statusCode: number, code: string): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

export async function loadSyndicateUpgradeLevels(
  accountId: string,
  client?: PoolClient,
): Promise<Record<SyndicateUpgradeId, number>> {
  const runner = client ?? pool;
  const { rows: mem } = await runner.query<{ syndicate_id: string }>(
    `SELECT m.syndicate_id
     FROM syndicate_members m
     JOIN syndicates s ON s.id = m.syndicate_id AND s.status = 'active'
     WHERE m.account_id = $1
     LIMIT 1`,
    [accountId],
  );
  const levels = emptySyndicateUpgradeLevels();
  const syndicateId = mem[0]?.syndicate_id;
  if (!syndicateId) return levels;

  const { rows } = await runner.query<{ upgrade_id: string; level: number }>(
    `SELECT upgrade_id, level FROM syndicate_upgrades WHERE syndicate_id = $1`,
    [syndicateId],
  );
  for (const row of rows) {
    if (isSyndicateUpgradeId(row.upgrade_id)) {
      levels[row.upgrade_id] = row.level;
    }
  }
  return levels;
}

export async function syndicateDiscountFor(
  accountId: string,
  upgradeId: SyndicateUpgradeId,
  client?: PoolClient,
): Promise<number> {
  const levels = await loadSyndicateUpgradeLevels(accountId, client);
  return syndicateDiscountFraction(levels[upgradeId] ?? 0);
}

export async function syndicateCombatBonuses(
  accountId: string,
  client?: PoolClient,
): Promise<{
  successBonus: number;
  durationMult: number;
  securityMult: number;
  heatKeep: number;
}> {
  const levels = await loadSyndicateUpgradeLevels(accountId, client);
  return {
    successBonus: syndicateSuccessChanceBonus(levels.combined_odds),
    durationMult: syndicateDurationMult(levels.combined_bandwidth),
    securityMult: syndicateSecurityMult(levels.shared_firewall),
    heatKeep: syndicateHeatBlanketKeep(levels.heat_blanket),
  };
}

export async function buySyndicateUpgrade(
  accountId: string,
  upgradeIdRaw: string,
): Promise<Awaited<ReturnType<typeof getSyndicateStatus>>> {
  await requireInstalled(accountId);
  if (!isSyndicateUpgradeId(upgradeIdRaw)) {
    localFail("Unknown upgrade", 400, "BAD_UPGRADE");
  }
  if (!isSyndicateUpgradeAvailable(upgradeIdRaw)) {
    localFail("This upgrade is not available", 400, "UPGRADE_UNAVAILABLE");
  }
  const upgradeId = upgradeIdRaw;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = await membershipOf(client, accountId);
    if (!me || me.role !== "leader") {
      localFail("Only the leader can buy upgrades", 403, "SYNDICATE_FORBIDDEN");
    }

    const { rows } = await client.query<{ level: number }>(
      `SELECT level FROM syndicate_upgrades
       WHERE syndicate_id = $1 AND upgrade_id = $2`,
      [me.syndicate_id, upgradeId],
    );
    const current = rows[0]?.level ?? 0;
    if (current >= SYNDICATE_UPGRADE_MAX_LEVEL) {
      localFail("Upgrade already at max level", 409, "UPGRADE_MAX");
    }
    const cost = syndicateUpgradeNextCost(upgradeId, current);
    if (cost == null) {
      localFail("Upgrade already at max level", 409, "UPGRADE_MAX");
    }

    await applyVaultDelta(
      client,
      me.syndicate_id,
      -cost,
      "upgrade",
      `Bought ${upgradeId} level ${current + 1}`,
      accountId,
    );

    await client.query(
      `INSERT INTO syndicate_upgrades (syndicate_id, upgrade_id, level)
       VALUES ($1, $2, $3)
       ON CONFLICT (syndicate_id, upgrade_id)
       DO UPDATE SET level = EXCLUDED.level, updated_at = now()`,
      [me.syndicate_id, upgradeId, current + 1],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getSyndicateStatus(accountId);
}
