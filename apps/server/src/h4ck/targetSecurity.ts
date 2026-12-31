/**
 * Resolve absolute target Sec for hack duration + success formulas.
 * Interception fail bumps blend min/max by raw success chance vs this Sec.
 */
import {
  companyLevelFromDataStock,
  companyTargetSecurity,
  nationIdFromStateTargetId,
  npcTargetSecurity,
  playerTargetSecurity,
  stateTargetSecurity,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { query } from "../db/pool.js";
import { resolvePlayerCompanyTarget } from "./playerCompanyTarget.js";

/**
 * Fallback geopolitics-style level when nation id is unknown
 * (difficulty × 40 + data_stock).
 */
export function stateLevelProxy(difficulty: number, dataStock: number): number {
  const d = Math.min(1, Math.max(0, difficulty));
  const stock = Math.max(0, dataStock);
  return Math.max(1, Math.round(d * 40 + stock));
}

/**
 * Fallback state power for Sec = 250×power when seed nation id is unknown.
 * Scales the geopolitics proxy down so mid-states are hard but finite.
 */
export function statePowerForSecurity(
  difficulty: number,
  dataStock: number,
): number {
  return Math.max(1, Math.round(stateLevelProxy(difficulty, dataStock) / 20));
}

export async function resolveTargetSecurity(opts: {
  targetKind: TargetKind;
  targetId: string;
  /** Preloaded player victim fields when known */
  playerHasServer?: boolean;
  playerSecurityLevel?: number;
  client?: PoolClient;
}): Promise<number> {
  if (opts.targetKind === "player") {
    if (
      opts.playerHasServer != null &&
      opts.playerSecurityLevel != null
    ) {
      return playerTargetSecurity(
        opts.playerHasServer,
        opts.playerSecurityLevel,
      );
    }
    const sql = `SELECT has_server, security_level FROM player_state
                 WHERE account_id::text = $1 LIMIT 1`;
    const { rows } = opts.client
      ? await opts.client.query<{
          has_server: boolean;
          security_level: number;
        }>(sql, [opts.targetId])
      : await query<{ has_server: boolean; security_level: number }>(sql, [
          opts.targetId,
        ]);
    const row = rows[0];
    const base = playerTargetSecurity(
      Boolean(row?.has_server),
      Number(row?.security_level ?? 0),
    );
    try {
      const { syndicateCombatBonuses } = await import(
        "../economy/syndicateUpgrades.js"
      );
      const bonuses = await syndicateCombatBonuses(opts.targetId, opts.client);
      return base * bonuses.securityMult;
    } catch {
      return base;
    }
  }

  const sql = `SELECT kind, difficulty, data_stock, sec_rating
               FROM world_targets WHERE id = $1`;
  const { rows } = opts.client
    ? await opts.client.query<{
        kind: string;
        difficulty: number;
        data_stock: number;
        sec_rating: number;
      }>(sql, [opts.targetId])
    : await query<{
        kind: string;
        difficulty: number;
        data_stock: number;
        sec_rating: number;
      }>(sql, [opts.targetId]);
  const world = rows[0];

  // Player-founded companies live outside world_targets: Sec = 100 + Σ prod.
  if (!world && opts.targetKind === "company") {
    const playerCo = await resolvePlayerCompanyTarget(opts.targetId, {
      client: opts.client,
    });
    if (playerCo) return playerCo.secTarget;
    return 1;
  }

  if (!world) return 1;

  // Nation security follows live allies and friends, not the stored seed.
  if (world.kind === "state" || opts.targetKind === "state") {
    const nationId = nationIdFromStateTargetId(opts.targetId);
    if (nationId) {
      const { liveNationPower } = await import("../economy/nationRelations.js");
      return stateTargetSecurity(
        await liveNationPower(nationId, opts.client),
      );
    }
  }

  // Prefer seeded absolute Sec when present (pyramid bands).
  const rated = Number(world.sec_rating);
  if (Number.isFinite(rated) && rated >= 1) {
    return Math.floor(rated);
  }

  if (opts.targetKind === "npc") {
    return npcTargetSecurity(Number(world.difficulty));
  }
  if (opts.targetKind === "company") {
    const prod = companyLevelFromDataStock(Number(world.data_stock));
    return companyTargetSecurity(prod);
  }
  const power = statePowerForSecurity(
    Number(world.difficulty),
    Number(world.data_stock),
  );
  return stateTargetSecurity(power);
}
