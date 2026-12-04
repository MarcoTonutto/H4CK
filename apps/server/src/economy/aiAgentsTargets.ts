/**
 * Agent world-target selection and risk-band windows.
 *
 * Agents do not share the manual H4CK search path: they load every
 * npc|company|state world_targets row, resolve live security per row, then
 * filter with isAiRiskTargetEligible (manual UI success % for the action).
 * Manual play lets the player pick a listed target; agents sample at random
 * among eligible rows, with an easy-band NPC fallback.
 */
import {
  AI_RISK_EASY_MIN_CHANCE,
  AI_RISK_HARD_MIN_CHANCE,
  AI_RISK_MID_MIN_CHANCE,
  axisStat,
  isAiRiskTargetEligible,
  type AiAgentRiskBand,
  type TargetKind,
} from "@h4ck/shared";
import { query } from "../db/pool.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";
import type { AttackerCombatStats, WorldPickRow } from "./aiAgentsTypes.js";

async function loadAttackerCombatStats(
  accountId: string,
): Promise<AttackerCombatStats> {
  const { rows } = await query<{
    has_server: boolean;
    power_level: number;
    speed_level: number;
  }>(
    `SELECT has_server, power_level, speed_level
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    return { power: 1, speed: 1 };
  }
  return {
    power: axisStat(row.has_server, row.power_level),
    speed: axisStat(row.has_server, row.speed_level),
  };
}

/**
 * Pick a world target for steal/scam by risk band across npc|company|state.
 * Band = manual UI success % for this action (see {@link isAiRiskTargetEligible}).
 *
 * Selection order is unchanged from the original monolith:
 * 1. Load all npc|company|state world_targets.
 * 2. For each row (optionally filtered by preferKind), resolve live security,
 *    test the requested risk band, and also collect easy-band NPCs.
 * 3. Uniform random among eligible; else easy-band NPCs; else any NPC.
 */
export async function pickWorldTarget(
  accountId: string,
  risk: AiAgentRiskBand,
  hackType: "steal_data" | "scam",
  preferKind?: TargetKind,
): Promise<WorldPickRow | null> {
  const combat = await loadAttackerCombatStats(accountId);
  const { rows } = await query<WorldPickRow>(
    `SELECT id, kind, label, sec_rating
     FROM world_targets
     WHERE kind IN ('npc', 'company', 'state')`,
  );

  const eligible: WorldPickRow[] = [];
  const easyFallback: WorldPickRow[] = [];
  for (const row of rows) {
    if (preferKind && row.kind !== preferKind) continue;
    const sec = await resolveTargetSecurity({
      targetKind: row.kind,
      targetId: row.id,
    });
    const base = {
      risk,
      secTarget: sec,
      attackerPower: combat.power,
      attackerSpeed: combat.speed,
      targetKind: row.kind,
      hackType,
    } as const;
    if (isAiRiskTargetEligible(base)) {
      eligible.push({ ...row, sec_rating: sec });
    }
    if (
      row.kind === "npc" &&
      isAiRiskTargetEligible({ ...base, risk: "easy" })
    ) {
      easyFallback.push({ ...row, sec_rating: sec });
    }
  }

  if (eligible.length > 0) {
    return eligible[Math.floor(Math.random() * eligible.length)]!;
  }

  // Fallback: easy-band NPCs for this action, else any NPC.
  const npcs = rows.filter((r) => r.kind === "npc");
  const pool = easyFallback.length > 0 ? easyFallback : npcs;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)]!;
}

/**
 * Success-% windows used by the risk picker (for smoke/docs).
 * Contiguous integer percent bands; hard also requires steal &lt; 5 days.
 */
export function riskBandChanceRanges(risk: AiAgentRiskBand): {
  minPercent: number;
  maxPercent: number;
} {
  if (risk === "easy") {
    return {
      minPercent: Math.round(AI_RISK_EASY_MIN_CHANCE * 100),
      maxPercent: 100,
    };
  }
  if (risk === "mid") {
    return {
      minPercent: Math.round(AI_RISK_MID_MIN_CHANCE * 100),
      maxPercent: Math.round(AI_RISK_EASY_MIN_CHANCE * 100) - 1,
    };
  }
  return {
    minPercent: Math.round(AI_RISK_HARD_MIN_CHANCE * 100),
    maxPercent: Math.round(AI_RISK_MID_MIN_CHANCE * 100) - 1,
  };
}
