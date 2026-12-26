/**
 * Start the next prepaid job for an active crawler and keep the fleet fed.
 * New jobs are always easy Steal. A job already running is left to finish.
 */
import {
  AI_AGENT_HEAT_SCALE,
  CRAWLER_RUN_ACTION,
  CRAWLER_RUN_RISK_BAND,
  type HackJobView,
} from "@h4ck/shared";
import { pool, query } from "../db/pool.js";
import { startHack } from "../h4ck/service.js";
import { getMemoryStatus } from "./memory.js";
import { pickWorldTarget } from "./aiAgentsTargets.js";
import { clearRunFieldsSql, type AiAgentRow } from "./aiAgentsTypes.js";

async function hasRunningJob(agentId: string): Promise<boolean> {
  const { rows } = await query<{ id: string }>(
    `SELECT id FROM hack_jobs
     WHERE agent_id = $1 AND status = 'running'
     LIMIT 1`,
    [agentId],
  );
  return rows.length > 0;
}

async function markAgentIdle(
  agentId: string,
  reason: string,
): Promise<void> {
  await pool.query(
    `UPDATE ai_agents
     SET ${clearRunFieldsSql()},
         stop_reason = $2
     WHERE id = $1 AND status = 'active'`,
    [agentId, reason],
  );
}

async function forceEasyStealRun(agent: AiAgentRow): Promise<AiAgentRow> {
  if (
    agent.action === CRAWLER_RUN_ACTION &&
    agent.risk_band === CRAWLER_RUN_RISK_BAND &&
    agent.pending_scam_target_id == null
  ) {
    return agent;
  }
  const { rows } = await query<AiAgentRow>(
    `UPDATE ai_agents
     SET action = $2,
         risk_band = $3,
         pending_scam_target_kind = NULL,
         pending_scam_target_id = NULL,
         pending_scam_target_label = NULL,
         disinfo_nation_id = NULL,
         disinfo_sector_id = NULL,
         disinfo_direction = NULL
     WHERE id = $1 AND status = 'active'
     RETURNING *`,
    [agent.id, CRAWLER_RUN_ACTION, CRAWLER_RUN_RISK_BAND],
  );
  return rows[0] ?? agent;
}

/**
 * Start the next job for an active crawler.
 * A job already running is not cancelled. After it settles, the run
 * continues as easy Steal until the prepaid time ends.
 */
export async function dispatchAgentJob(
  accountId: string,
  agent: AiAgentRow,
): Promise<HackJobView | null> {
  if (agent.status !== "active") {
    return null;
  }
  if (agent.run_ends_at && agent.run_ends_at.getTime() <= Date.now()) {
    await markAgentIdle(agent.id, "run_complete");
    return null;
  }
  if (await hasRunningJob(agent.id)) {
    return null;
  }

  const ready = await forceEasyStealRun(agent);

  const mem = await getMemoryStatus(accountId);
  if (mem.full) {
    await markAgentIdle(ready.id, "disk_full");
    return null;
  }
  const target = await pickWorldTarget(
    accountId,
    CRAWLER_RUN_RISK_BAND,
    "steal_data",
  );
  if (!target) {
    await markAgentIdle(ready.id, "no_targets");
    return null;
  }
  try {
    return await startHack(accountId, {
      hackType: "steal_data",
      targetId: target.id,
      targetKind: target.kind,
      agentId: ready.id,
      heatScale: AI_AGENT_HEAT_SCALE,
    });
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : "";
    if (code === "MEMORY_FULL") {
      await markAgentIdle(ready.id, "disk_full");
    }
    return null;
  }
}

/**
 * Expire finished runs and keep active crawlers fed with jobs.
 * Called from the hack tick after due jobs complete.
 */
export async function tickAiAgents(): Promise<{
  expired: number;
  dispatched: number;
}> {
  const now = new Date();
  const { rowCount: expired } = await pool.query(
    `UPDATE ai_agents
     SET ${clearRunFieldsSql()},
         stop_reason = 'run_complete'
     WHERE status = 'active'
       AND run_ends_at IS NOT NULL
       AND run_ends_at <= $1`,
    [now.toISOString()],
  );

  const { rows: active } = await query<AiAgentRow>(
    `SELECT * FROM ai_agents WHERE status = 'active' ORDER BY slot_index`,
  );

  let dispatched = 0;
  for (const agent of active) {
    try {
      const job = await dispatchAgentJob(agent.account_id, agent);
      if (job) dispatched += 1;
    } catch {
      /* keep ticking other crawlers */
    }
  }

  return { expired: expired ?? 0, dispatched };
}
