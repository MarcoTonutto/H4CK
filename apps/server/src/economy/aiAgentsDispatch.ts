/**
 * Start the next prepaid job for an active agent and keep the fleet fed.
 */
import {
  AI_AGENT_HEAT_SCALE,
  isIndustrySectorId,
  isWorldNationId,
  stateWorldTargetId,
  type HackJobView,
} from "@h4ck/shared";
import { pool, query } from "../db/pool.js";
import { startHack } from "../h4ck/service.js";
import { findUsablePacketOnSubject } from "../h4ck/packets.js";
import { getMemoryStatus } from "./memory.js";
import { pickScamTarget, pickWorldTarget } from "./aiAgentsTargets.js";
import {
  clearRunFieldsSql,
  type AiAgentRow,
  type WorldPickRow,
} from "./aiAgentsTypes.js";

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

async function setPendingScam(
  agentId: string,
  target: WorldPickRow,
): Promise<void> {
  await pool.query(
    `UPDATE ai_agents
     SET pending_scam_target_kind = $2,
         pending_scam_target_id = $3,
         pending_scam_target_label = $4
     WHERE id = $1`,
    [agentId, target.kind, target.id, target.label],
  );
}

/**
 * Start the next job for an active agent (steal/scam/disinfo).
 */
export async function dispatchAgentJob(
  accountId: string,
  agent: AiAgentRow,
): Promise<HackJobView | null> {
  if (agent.status !== "active" || !agent.action) {
    return null;
  }
  if (agent.action !== "disinfo" && !agent.risk_band) {
    return null;
  }
  if (agent.run_ends_at && agent.run_ends_at.getTime() <= Date.now()) {
    await markAgentIdle(agent.id, "run_complete");
    return null;
  }
  if (await hasRunningJob(agent.id)) {
    return null;
  }

  // Fixed-pair disinfo loop for the prepaid duration.
  if (agent.action === "disinfo") {
    if (
      !agent.disinfo_nation_id ||
      !isWorldNationId(agent.disinfo_nation_id) ||
      !agent.disinfo_sector_id ||
      !isIndustrySectorId(agent.disinfo_sector_id) ||
      (agent.disinfo_direction !== "up" && agent.disinfo_direction !== "down")
    ) {
      await markAgentIdle(agent.id, "no_targets");
      return null;
    }
    const nationId = agent.disinfo_nation_id;
    const targetId = stateWorldTargetId(nationId);
    try {
      return await startHack(accountId, {
        hackType: "disinfo",
        targetId,
        targetKind: "state",
        sectorId: agent.disinfo_sector_id,
        direction: agent.disinfo_direction,
        agentId: agent.id,
        heatScale: AI_AGENT_HEAT_SCALE,
      });
    } catch {
      return null;
    }
  }

  const mem = await getMemoryStatus(accountId);
  let action = agent.action;
  let risk = agent.risk_band!;
  let target: WorldPickRow | null = null;

  // Pending scam after steal-easy
  if (
    agent.pending_scam_target_id &&
    agent.pending_scam_target_kind
  ) {
    const intel = await findUsablePacketOnSubject(
      accountId,
      agent.pending_scam_target_kind,
      agent.pending_scam_target_id,
    );
    if (intel) {
      try {
        return await startHack(accountId, {
          hackType: "scam",
          targetId: agent.pending_scam_target_id,
          targetKind: agent.pending_scam_target_kind,
          packetId: intel.id,
          agentId: agent.id,
          heatScale: AI_AGENT_HEAT_SCALE,
        });
      } catch (err) {
        const code =
          err && typeof err === "object" && "code" in err
            ? String((err as { code: string }).code)
            : "";
        if (code === "MEMORY_FULL") {
          await markAgentIdle(agent.id, "disk_full");
          return null;
        }
        // Fall through to normal pick
      }
    }
  }

  if (action === "scam") {
    // Band uses scam UI success % (raw formula).
    // Free usable data on a band target → scam that data, do not steal.
    target = await pickScamTarget(accountId, risk);
    if (!target) {
      await markAgentIdle(agent.id, "no_targets");
      return null;
    }
    const intel = await findUsablePacketOnSubject(
      accountId,
      target.kind,
      target.id,
    );
    if (!intel) {
      // Same rule as manual: packets must be on the scam subject.
      // No intel → steal that risk-band target, then scam it (not an easy NPC).
      if (mem.full) {
        await markAgentIdle(agent.id, "disk_full");
        return null;
      }
      await setPendingScam(agent.id, target);
      try {
        return await startHack(accountId, {
          hackType: "steal_data",
          targetId: target.id,
          targetKind: target.kind,
          agentId: agent.id,
          heatScale: AI_AGENT_HEAT_SCALE,
        });
      } catch (err) {
        const code =
          err && typeof err === "object" && "code" in err
            ? String((err as { code: string }).code)
            : "";
        if (code === "MEMORY_FULL") {
          await markAgentIdle(agent.id, "disk_full");
        }
        return null;
      }
    }
    try {
      return await startHack(accountId, {
        hackType: "scam",
        targetId: target.id,
        targetKind: target.kind,
        packetId: intel.id,
        agentId: agent.id,
        heatScale: AI_AGENT_HEAT_SCALE,
      });
    } catch {
      return null;
    }
  }

  // steal — band uses steal UI success % (raw formula, no floor).
  if (mem.full) {
    await markAgentIdle(agent.id, "disk_full");
    return null;
  }
  target = await pickWorldTarget(accountId, risk, "steal_data");
  if (!target) {
    await markAgentIdle(agent.id, "no_targets");
    return null;
  }
  try {
    return await startHack(accountId, {
      hackType: "steal_data",
      targetId: target.id,
      targetKind: target.kind,
      agentId: agent.id,
      heatScale: AI_AGENT_HEAT_SCALE,
    });
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : "";
    if (code === "MEMORY_FULL") {
      await markAgentIdle(agent.id, "disk_full");
    }
    return null;
  }
}

/**
 * Expire finished runs and keep active agents fed with jobs.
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
      /* keep ticking other agents */
    }
  }

  return { expired: expired ?? 0, dispatched };
}
