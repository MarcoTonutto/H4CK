/**
 * Resolve attacker/target “levels” for fail-heat gradient.
 *
 * Player level = memory_used (same metric as Gambero peer ±20% data).
 * Company level = avg employee memory_used (alpha: data_stock proxy).
 * State level = temp power (alleati×5 + amici + aziende territorio)
 *   from shared geopolitics seed when id is `state-<nationId>`;
 *   else difficulty/data_stock proxy for unknown ids.
 * Server security is intentionally NOT blended into heat yet.
 */
import {
  companyLevelFromDataStock,
  heatFailBumpForTarget,
  nationIdFromStateTargetId,
  playerLevelFromData,
  statePowerFromSeed,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";

export interface HeatLevelResolution {
  attackerLevel: number;
  targetLevel: number;
  heatBump: number;
  /** How targetLevel was derived (for result_json / smoke) */
  targetLevelSource:
    | "player_memory"
    | "company_employees_avg"
    | "company_data_stock_proxy"
    | "state_temp_power_seed"
    | "state_temp_power_proxy"
    | "npc_flat";
}

async function avgEmployeeLevel(
  client: PoolClient,
  companyId: string,
): Promise<number | null> {
  // Player-founded companies: average employee memory_used (founder counts).
  // NPC company ids are not UUIDs — text compare avoids cast errors.
  const { rows } = await client.query<{ avg_mem: string | null }>(
    `SELECT AVG(ps.memory_used)::float8::text AS avg_mem
     FROM company_employees ce
     JOIN player_state ps ON ps.account_id = ce.account_id
     WHERE ce.company_id::text = $1`,
    [companyId],
  );
  const raw = rows[0]?.avg_mem;
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  return playerLevelFromData(Math.round(Number(raw)));
}

/**
 * Fallback state power when target id is not a known `state-<nationId>`.
 * Tuned so early-game memory_used (~0–100) compares in a similar band.
 */
export function stateLevelProxy(difficulty: number, dataStock: number): number {
  const d = Math.min(1, Math.max(0, difficulty));
  const stock = Math.max(0, dataStock);
  return Math.max(1, Math.round(d * 40 + stock));
}

/** Prefer seed temp power; fall back to difficulty/stock proxy. */
export function resolveStateLevel(
  targetId: string,
  difficulty: number,
  dataStock: number,
): { level: number; source: "state_temp_power_seed" | "state_temp_power_proxy" } {
  const nationId = nationIdFromStateTargetId(targetId);
  if (nationId) {
    return {
      level: Math.max(1, statePowerFromSeed(nationId)),
      source: "state_temp_power_seed",
    };
  }
  return {
    level: stateLevelProxy(difficulty, dataStock),
    source: "state_temp_power_proxy",
  };
}

export async function resolveHeatFailBump(
  client: PoolClient,
  opts: {
    attackerMemoryUsed: number;
    targetKind: TargetKind;
    targetId: string;
  },
): Promise<HeatLevelResolution> {
  const attackerLevel = playerLevelFromData(opts.attackerMemoryUsed);

  if (opts.targetKind === "npc") {
    return {
      attackerLevel,
      targetLevel: attackerLevel,
      heatBump: heatFailBumpForTarget("npc", attackerLevel, attackerLevel),
      targetLevelSource: "npc_flat",
    };
  }

  if (opts.targetKind === "player") {
    const { rows } = await client.query<{ memory_used: number }>(
      `SELECT memory_used FROM player_state
       WHERE account_id::text = $1
       LIMIT 1`,
      [opts.targetId],
    );
    const targetLevel = playerLevelFromData(Number(rows[0]?.memory_used ?? 0));
    return {
      attackerLevel,
      targetLevel,
      heatBump: heatFailBumpForTarget("player", attackerLevel, targetLevel),
      targetLevelSource: "player_memory",
    };
  }

  const { rows: worldRows } = await client.query<{
    kind: string;
    difficulty: number;
    data_stock: number;
  }>(
    `SELECT kind, difficulty, data_stock FROM world_targets WHERE id = $1`,
    [opts.targetId],
  );
  const world = worldRows[0];

  if (opts.targetKind === "company") {
    const avg = await avgEmployeeLevel(client, opts.targetId);
    if (avg != null) {
      return {
        attackerLevel,
        targetLevel: avg,
        heatBump: heatFailBumpForTarget("company", attackerLevel, avg),
        targetLevelSource: "company_employees_avg",
      };
    }
    const targetLevel = companyLevelFromDataStock(world?.data_stock ?? 1);
    return {
      attackerLevel,
      targetLevel,
      heatBump: heatFailBumpForTarget("company", attackerLevel, targetLevel),
      targetLevelSource: "company_data_stock_proxy",
    };
  }

  // state
  const resolved = resolveStateLevel(
    opts.targetId,
    Number(world?.difficulty ?? 0.5),
    Number(world?.data_stock ?? 1),
  );
  return {
    attackerLevel,
    targetLevel: resolved.level,
    heatBump: heatFailBumpForTarget("state", attackerLevel, resolved.level),
    targetLevelSource: resolved.source,
  };
}
