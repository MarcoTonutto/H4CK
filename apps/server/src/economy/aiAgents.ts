/**
 * AI Agents — paid Store app; unlimited bots (soft cap on purchase overflow);
 * prepaid parallel steal/scam runs. 1st agent free; n≥2 = 100k×10^(n−2).
 * Server-authoritative: 1 manual hack + 1 job per active agent.
 */
import {
  AI_AGENT_COST_RADIX,
  AI_AGENT_HEAT_SCALE,
  AI_AGENT_HISTORY_CAP,
  AI_AGENT_PURCHASE_COST_SAFE_MAX_N,
  AI_AGENT_RUN_COST_DAY1,
  AI_AGENT_RUN_COST_DAY30,
  AI_AGENT_RUN_DAYS_MAX,
  AI_AGENT_RUN_DAYS_MIN,
  AI_AGENTS_PRICE,
  AI_RISK_EASY_MIN_CHANCE,
  AI_RISK_HARD_MIN_CHANCE,
  AI_RISK_MID_MIN_CHANCE,
  aiAgentNextPurchaseCost,
  aiAgentPurchaseCost,
  aiAgentRunCost,
  axisStat,
  isAiRiskTargetEligible,
  type AiAgentAction,
  type AiAgentHistoryEntry,
  type AiAgentRiskBand,
  type AiAgentView,
  type AiAgentsStatusResponse,
  type DisinfoDirection,
  type HackJobView,
  type HackType,
  type IndustrySectorId,
  type TargetKind,
  type WorldNationId,
  assertSectorId,
  isIndustrySectorId,
  isWorldNationId,
  stateWorldTargetId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool, query } from "../db/pool.js";
import { startHack } from "../h4ck/service.js";
import { findUsablePacketOnSubject } from "../h4ck/packets.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";
import { applyMoneyDelta } from "./ledger.js";
import { getMemoryStatus } from "./memory.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";

interface AiAgentRow {
  id: string;
  account_id: string;
  slot_index: number;
  status: "idle" | "active";
  action: AiAgentAction | null;
  risk_band: AiAgentRiskBand | null;
  duration_days: number | null;
  prepaid_cost: string | null;
  run_started_at: Date | null;
  run_ends_at: Date | null;
  pending_scam_target_kind: TargetKind | null;
  pending_scam_target_id: string | null;
  pending_scam_target_label: string | null;
  stop_reason: string | null;
  disinfo_nation_id: string | null;
  disinfo_sector_id: string | null;
  disinfo_direction: DisinfoDirection | null;
}

interface WorldPickRow {
  id: string;
  kind: TargetKind;
  label: string;
  sec_rating: number;
}

interface AttackerCombatStats {
  power: number;
  speed: number;
}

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

async function requireAiAgentsInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "aiagents");
  if (!installed) {
    throw Object.assign(
      new Error("AI Agents is not installed. Buy it from Store"),
      { statusCode: 403, code: "APP_NOT_INSTALLED" },
    );
  }
}

function hackTypeToAction(hackType: HackType): AiAgentAction {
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
  if (status === "failed") {
    if (typeof result?.reason === "string" && result.reason.trim()) {
      return result.reason;
    }
    return "Failed · heat up";
  }
  if (status !== "succeeded") return null;
  if (hackType === "steal_data" && typeof result?.qty === "number") {
    return `+${result.qty} data`;
  }
  if (hackType === "scam" && typeof result?.amount === "number") {
    return `+${new Intl.NumberFormat("en-US").format(result.amount)}`;
  }
  if (hackType === "disinfo" && typeof result?.shiftPct === "number") {
    const dir = result.direction === "down" ? "↓" : "↑";
    return `${dir}${Number(result.shiftPct).toFixed(3)}%`;
  }
  return "Success";
}

function agentToView(
  row: AiAgentRow,
  activeJob: HackJobView | null,
  runLootEvents = 0,
  history: AiAgentHistoryEntry[] = [],
): AiAgentView {
  return {
    id: row.id,
    slotIndex: row.slot_index,
    status: row.status,
    action: row.action,
    riskBand: row.risk_band,
    durationDays: row.duration_days,
    prepaidCost: row.prepaid_cost != null ? Number(row.prepaid_cost) : null,
    runStartedAt: row.run_started_at
      ? row.run_started_at.toISOString()
      : null,
    runEndsAt: row.run_ends_at ? row.run_ends_at.toISOString() : null,
    stopReason: row.stop_reason,
    activeJob,
    pendingScamTargetLabel: row.pending_scam_target_label,
    runLootEvents: Math.max(0, Math.floor(runLootEvents)),
    history,
    disinfoNationId: row.disinfo_nation_id,
    disinfoSectorId: row.disinfo_sector_id,
    disinfoDirection: row.disinfo_direction,
  };
}

/**
 * Count successful loot events (data / money) per agent for its current run.
 * Idle agents → 0. Used by the per-agent working viz density.
 */
async function listRunLootEvents(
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
async function listAgentHistory(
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
         AND hj.status IN ('succeeded', 'failed', 'cancelled_by_police')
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

async function listAgentJobs(
  accountId: string,
): Promise<Map<string, HackJobView>> {
  const { rows } = await query<{
    id: string;
    hack_type: HackType;
    target_kind: TargetKind;
    target_id: string;
    target_label: string;
    status: HackJobView["status"];
    started_at: Date;
    ends_at: Date;
    completed_at: Date | null;
    success_chance: number;
    result_json: Record<string, unknown> | null;
    mission_id: string | null;
    agent_id: string;
    heat_scale: number;
    disinfo_sector_id: string | null;
    disinfo_direction: string | null;
  }>(
    `SELECT id, hack_type, target_kind, target_id, target_label, status,
            started_at, ends_at, completed_at, success_chance, result_json,
            mission_id, agent_id, heat_scale,
            disinfo_sector_id, disinfo_direction
     FROM hack_jobs
     WHERE attacker_id = $1
       AND status = 'running'
       AND agent_id IS NOT NULL`,
    [accountId],
  );
  const map = new Map<string, HackJobView>();
  for (const row of rows) {
    map.set(row.agent_id, {
      id: row.id,
      hackType: row.hack_type,
      targetKind: row.target_kind,
      targetId: row.target_id,
      targetLabel: row.target_label,
      status: row.status,
      startedAt: row.started_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      completedAt: row.completed_at ? row.completed_at.toISOString() : null,
      successChance: row.success_chance,
      result: row.result_json,
      missionId: row.mission_id,
      agentId: row.agent_id,
      heatScale: row.heat_scale,
      disinfoSectorId: row.disinfo_sector_id ?? null,
      disinfoDirection:
        row.disinfo_direction === "up" || row.disinfo_direction === "down"
          ? row.disinfo_direction
          : null,
    });
  }
  return map;
}

export async function getAiAgentsStatus(
  accountId: string,
): Promise<AiAgentsStatusResponse> {
  const installed = await isAppInstalled(accountId, "aiagents");
  const clock = getGlobalClock();
  const memory = await getMemoryStatus(accountId);
  const { rows: moneyRows } = await query<{
    money: string;
    police_lock_until: Date | null;
  }>(
    `SELECT money::text, police_lock_until FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const money = Number(moneyRows[0]?.money ?? 0);
  const lockUntil = moneyRows[0]?.police_lock_until ?? null;
  const policeLocked = Boolean(lockUntil && lockUntil.getTime() > Date.now());

  const purchaseCosts = Array.from(
    { length: AI_AGENT_PURCHASE_COST_SAFE_MAX_N },
    (_, i) => aiAgentPurchaseCost(i + 1),
  );

  if (!installed) {
    return {
      installed: false,
      money,
      memory,
      agents: [],
      ownedCount: 0,
      maxAgents: null,
      nextAgentCost: null,
      constants: {
        maxAgents: null,
        heatScale: AI_AGENT_HEAT_SCALE,
        runDaysMin: AI_AGENT_RUN_DAYS_MIN,
        runDaysMax: AI_AGENT_RUN_DAYS_MAX,
        runCostDay1: AI_AGENT_RUN_COST_DAY1,
        runCostDay30: AI_AGENT_RUN_COST_DAY30,
        costRadix: AI_AGENT_COST_RADIX,
        purchaseCosts,
      },
      gameDayUtc: clock.gameDayUtc,
      policeLocked,
    };
  }

  const { rows } = await query<AiAgentRow>(
    `SELECT * FROM ai_agents WHERE account_id = $1 ORDER BY slot_index`,
    [accountId],
  );
  const jobs = await listAgentJobs(accountId);
  const lootByAgent = await listRunLootEvents(rows);
  const historyByAgent = await listAgentHistory(
    accountId,
    rows.map((r) => r.id),
  );
  const ownedCount = rows.length;
  const nextAgentCost = aiAgentNextPurchaseCost(ownedCount);

  return {
    installed: true,
    money,
    memory,
    agents: rows.map((row) =>
      agentToView(
        row,
        jobs.get(row.id) ?? null,
        lootByAgent.get(row.id) ?? 0,
        historyByAgent.get(row.id) ?? [],
      ),
    ),
    ownedCount,
    maxAgents: null,
    nextAgentCost,
    constants: {
      maxAgents: null,
      heatScale: AI_AGENT_HEAT_SCALE,
      runDaysMin: AI_AGENT_RUN_DAYS_MIN,
      runDaysMax: AI_AGENT_RUN_DAYS_MAX,
      runCostDay1: AI_AGENT_RUN_COST_DAY1,
      runCostDay30: AI_AGENT_RUN_COST_DAY30,
      costRadix: AI_AGENT_COST_RADIX,
      purchaseCosts,
    },
    gameDayUtc: clock.gameDayUtc,
    policeLocked,
  };
}

export async function buyAiAgent(accountId: string): Promise<{
  ok: true;
  paid: number;
  balanceAfter: number;
  agent: AiAgentView;
}> {
  await requireAiAgentsInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: ownedRows } = await client.query<{ id: string }>(
      `SELECT id FROM ai_agents WHERE account_id = $1 ORDER BY slot_index FOR UPDATE`,
      [accountId],
    );
    const owned = ownedRows.length;
    const slotIndex = owned + 1;
    if (slotIndex > AI_AGENT_PURCHASE_COST_SAFE_MAX_N) {
      throw Object.assign(
        new Error(
          `Agent #${slotIndex} purchase cost exceeds safe numeric range`,
        ),
        { statusCode: 400, code: "AGENT_COST_OVERFLOW" },
      );
    }
    const cost = aiAgentPurchaseCost(slotIndex);
    let balanceAfter: number;
    if (cost === 0) {
      // First agent is free with app unlock — no ledger debit (delta must be ≠0).
      const { rows: bal } = await client.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
        [accountId],
      );
      balanceAfter = Number(bal[0]?.money ?? 0);
    } else {
      ({ balanceAfter } = await applyMoneyDelta(
        client,
        accountId,
        -cost,
        "ai_agent_buy",
        `Buy AI agent #${slotIndex}`,
      ));
    }
    const { rows } = await client.query<AiAgentRow>(
      `INSERT INTO ai_agents (account_id, slot_index, status)
       VALUES ($1, $2, 'idle')
       RETURNING *`,
      [accountId, slotIndex],
    );
    await client.query("COMMIT");
    return {
      ok: true,
      paid: cost,
      balanceAfter,
      agent: agentToView(rows[0]!, null),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function lockAgent(
  client: PoolClient,
  accountId: string,
  agentId: string,
): Promise<AiAgentRow> {
  const { rows } = await client.query<AiAgentRow>(
    `SELECT * FROM ai_agents
     WHERE id = $1 AND account_id = $2
     FOR UPDATE`,
    [agentId, accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Agent not found"), { statusCode: 404 });
  }
  return row;
}

function clearRunFieldsSql(): string {
  return `status = 'idle',
    action = NULL,
    risk_band = NULL,
    duration_days = NULL,
    prepaid_cost = NULL,
    run_started_at = NULL,
    run_ends_at = NULL,
    pending_scam_target_kind = NULL,
    pending_scam_target_id = NULL,
    pending_scam_target_label = NULL,
    disinfo_nation_id = NULL,
    disinfo_sector_id = NULL,
    disinfo_direction = NULL`;
}

export async function activateAiAgent(
  accountId: string,
  opts: {
    agentId: string;
    action: AiAgentAction;
    riskBand?: AiAgentRiskBand;
    durationDays: number;
    nationId?: string;
    sectorId?: string;
    direction?: DisinfoDirection;
  },
): Promise<{ ok: true; paid: number; balanceAfter: number; agent: AiAgentView }> {
  await requireAiAgentsInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const durationDays = Math.floor(opts.durationDays);
  const prepaid = aiAgentRunCost(durationDays);

  const mem = await getMemoryStatus(accountId);
  if (mem.full && opts.action === "steal") {
    throw Object.assign(
      new Error("Disk is full. Free space before activating steal runs"),
      { statusCode: 409, code: "MEMORY_FULL" },
    );
  }

  let disinfoNationId: WorldNationId | null = null;
  let disinfoSectorId: IndustrySectorId | null = null;
  let disinfoDirection: DisinfoDirection | null = null;
  // Risk band unused for disinfo targeting; store mid as placeholder.
  let riskBand: AiAgentRiskBand = opts.riskBand ?? "mid";

  if (opts.action === "disinfo") {
    if (!opts.nationId || !isWorldNationId(opts.nationId)) {
      throw Object.assign(new Error("Disinfo needs a valid nation"), {
        statusCode: 400,
        code: "DISINFO_NATION_REQUIRED",
      });
    }
    if (!opts.sectorId || !isIndustrySectorId(opts.sectorId)) {
      throw Object.assign(new Error("Disinfo needs a product sector"), {
        statusCode: 400,
        code: "DISINFO_SECTOR_REQUIRED",
      });
    }
    if (opts.direction !== "up" && opts.direction !== "down") {
      throw Object.assign(
        new Error("Disinfo needs direction up or down"),
        { statusCode: 400, code: "DISINFO_DIRECTION_REQUIRED" },
      );
    }
    disinfoNationId = opts.nationId;
    disinfoSectorId = assertSectorId(opts.sectorId);
    disinfoDirection = opts.direction;
    riskBand = "mid";
  } else if (!opts.riskBand) {
    throw Object.assign(new Error("Risk band required for steal/scam"), {
      statusCode: 400,
    });
  } else {
    riskBand = opts.riskBand;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const agent = await lockAgent(client, accountId, opts.agentId);
    if (agent.status === "active") {
      throw Object.assign(new Error("Agent is already on a run"), {
        statusCode: 409,
        code: "AGENT_ACTIVE",
      });
    }

    const memoLabel =
      opts.action === "disinfo"
        ? `disinfo/${disinfoNationId}/${disinfoSectorId}/${disinfoDirection}`
        : `${opts.action}/${riskBand}`;

    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -prepaid,
      "ai_agent_run",
      `AI agent #${agent.slot_index} run · ${durationDays}d · ${memoLabel}`,
    );

    const now = new Date();
    const ends = new Date(now.getTime() + durationDays * 86_400_000);

    const { rows } = await client.query<AiAgentRow>(
      `UPDATE ai_agents
       SET status = 'active',
           action = $2,
           risk_band = $3,
           duration_days = $4,
           prepaid_cost = $5,
           run_started_at = $6,
           run_ends_at = $7,
           stop_reason = NULL,
           pending_scam_target_kind = NULL,
           pending_scam_target_id = NULL,
           pending_scam_target_label = NULL,
           disinfo_nation_id = $8,
           disinfo_sector_id = $9,
           disinfo_direction = $10
       WHERE id = $1
       RETURNING *`,
      [
        agent.id,
        opts.action,
        riskBand,
        durationDays,
        prepaid,
        now.toISOString(),
        ends.toISOString(),
        disinfoNationId,
        disinfoSectorId,
        disinfoDirection,
      ],
    );

    await client.query("COMMIT");

    // Kick first job outside the money txn
    try {
      await dispatchAgentJob(accountId, rows[0]!);
    } catch {
      /* tick will retry */
    }

    const jobs = await listAgentJobs(accountId);
    return {
      ok: true,
      paid: prepaid,
      balanceAfter,
      agent: agentToView(rows[0]!, jobs.get(rows[0]!.id) ?? null, 0),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function stopAiAgent(
  accountId: string,
  agentId: string,
): Promise<{ ok: true; agent: AiAgentView }> {
  await requireAiAgentsInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const agent = await lockAgent(client, accountId, agentId);
    if (agent.status !== "active") {
      await client.query("COMMIT");
      return { ok: true, agent: agentToView(agent, null) };
    }
    // Cancel running agent job if any
    await client.query(
      `UPDATE hack_jobs
       SET status = 'failed',
           completed_at = now(),
           result_json = jsonb_build_object('ok', false, 'reason', 'agent_stopped')
       WHERE agent_id = $1 AND status = 'running'`,
      [agentId],
    );
    const { rows } = await client.query<AiAgentRow>(
      `UPDATE ai_agents
       SET ${clearRunFieldsSql()},
           stop_reason = 'manual_stop'
       WHERE id = $1
       RETURNING *`,
      [agentId],
    );
    await client.query("COMMIT");
    return { ok: true, agent: agentToView(rows[0]!, null) };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Pick a world target for steal/scam by risk band across npc|company|state.
 * Band = manual UI success % for this action (see {@link isAiRiskTargetEligible}).
 */
async function pickWorldTarget(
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
    target = await pickWorldTarget(accountId, risk, "scam");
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

/** Expose catalog price for smokes / docs. */
export const AI_AGENTS_UNLOCK_PRICE = AI_AGENTS_PRICE;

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
