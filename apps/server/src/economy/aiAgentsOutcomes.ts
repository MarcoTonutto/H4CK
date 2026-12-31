/**
 * Settled-job outcomes for the AI Agents UI: history rows and run loot counts.
 */
import {
  AI_AGENT_HISTORY_CAP,
  type AiAgentHistoryEntry,
  type HackType,
  formatMoney,
} from "@h4ck/shared";
import { query } from "../db/pool.js";
import type { AiAgentRow } from "./aiAgentsTypes.js";

function hackTypeToAction(hackType: HackType): AiAgentHistoryEntry["action"] {
  if (hackType === "scam") return "scam";
  if (hackType === "disinfo") return "disinfo";
  return "steal";
}

function formatHistoryOutcome(
  hackType: HackType,
  status: string,
  result: Record<string, unknown> | null,
): string | null {
  if (status === "cancelled_by_police") return "Cancelled by police";
  if (status === "cancelled") return "Cancelled";
  if (status === "failed") {
    if (typeof result?.reason === "string" && result.reason.trim()) {
      return result.reason;
    }
    return "Failed · heat up";
  }
  if (status !== "succeeded") return null;
  if (hackType === "steal_data" && typeof result?.qty === "number") {
    return `+${formatMoney(result.qty)} data`;
  }
  if (hackType === "scam" && typeof result?.amount === "number") {
    return `+${formatMoney(result.amount)}`;
  }
  if (hackType === "disinfo" && typeof result?.shiftPct === "number") {
    const dir = result.direction === "down" ? "↓" : "↑";
    return `${dir}${Number(result.shiftPct).toFixed(3)}%`;
  }
  return "Success";
}

/**
 * Count successful loot events (data / money) per agent for its current run.
 * Idle agents → 0. Used by the per-agent working viz density.
 */
export async function listRunLootEvents(
  agents: AiAgentRow[],
): Promise<Map<string, number>> {
  const active = agents.filter(
    (a) => a.status === "active" && a.run_started_at != null,
  );
  const map = new Map<string, number>();
  for (const a of agents) map.set(a.id, 0);
  if (active.length === 0) return map;

  const { rows } = await query<{ agent_id: string; loot: string }>(
    `SELECT hj.agent_id::text AS agent_id, COUNT(*)::text AS loot
     FROM hack_jobs hj
     INNER JOIN ai_agents aa ON aa.id = hj.agent_id
     WHERE hj.agent_id = ANY($1::uuid[])
       AND hj.status = 'succeeded'
       AND COALESCE((hj.result_json->>'ok')::boolean, FALSE) = TRUE
       AND aa.status = 'active'
       AND aa.run_started_at IS NOT NULL
       AND hj.completed_at >= aa.run_started_at
     GROUP BY hj.agent_id`,
    [active.map((a) => a.id)],
  );
  for (const row of rows) {
    map.set(row.agent_id, Number(row.loot) || 0);
  }
  return map;
}

/**
 * Last N settled objectives per agent (newest first), derived from hack_jobs.
 * Caps at AI_AGENT_HISTORY_CAP — no separate history table needed.
 */
export async function listAgentHistory(
  accountId: string,
  agentIds: string[],
): Promise<Map<string, AiAgentHistoryEntry[]>> {
  const map = new Map<string, AiAgentHistoryEntry[]>();
  for (const id of agentIds) map.set(id, []);
  if (agentIds.length === 0) return map;

  const { rows } = await query<{
    id: string;
    agent_id: string;
    hack_type: HackType;
    target_label: string;
    status: string;
    completed_at: Date;
    result_json: Record<string, unknown> | null;
  }>(
    `WITH ranked AS (
       SELECT hj.id,
              hj.agent_id::text AS agent_id,
              hj.hack_type,
              hj.target_label,
              hj.status,
              hj.completed_at,
              hj.result_json,
              ROW_NUMBER() OVER (
                PARTITION BY hj.agent_id
                ORDER BY hj.completed_at DESC
              ) AS rn
       FROM hack_jobs hj
       WHERE hj.attacker_id = $1
         AND hj.agent_id = ANY($2::uuid[])
         AND hj.status IN ('succeeded', 'failed', 'cancelled_by_police', 'cancelled')
         AND hj.completed_at IS NOT NULL
     )
     SELECT id, agent_id, hack_type, target_label, status, completed_at, result_json
     FROM ranked
     WHERE rn <= $3
     ORDER BY agent_id, completed_at DESC`,
    [accountId, agentIds, AI_AGENT_HISTORY_CAP],
  );

  for (const row of rows) {
    const list = map.get(row.agent_id) ?? [];
    const ok = row.status === "succeeded";
    list.push({
      id: row.id,
      action: hackTypeToAction(row.hack_type),
      targetLabel: row.target_label,
      at: row.completed_at.toISOString(),
      ok,
      outcome: formatHistoryOutcome(
        row.hack_type,
        row.status,
        row.result_json,
      ),
    });
    map.set(row.agent_id, list);
  }
  return map;
}
