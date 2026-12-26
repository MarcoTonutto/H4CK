/**
 * DataCrawlers ownership surface: status, purchase, activate, stop, Data Yield.
 */
import {
  AI_AGENT_COST_RADIX,
  AI_AGENT_HEAT_SCALE,
  AI_AGENT_MAX_OWNED,
  AI_AGENT_RUN_COST_DAY1,
  AI_AGENT_RUN_COST_DAY30,
  AI_AGENT_RUN_DAYS_MAX,
  AI_AGENT_RUN_DAYS_MIN,
  AI_AGENTS_PRICE,
  CRAWLER_DATA_YIELD_MAX_LEVEL,
  CRAWLER_DATA_YIELD_START_LEVEL,
  CRAWLER_RUN_ACTION,
  CRAWLER_RUN_RISK_BAND,
  aiAgentNextPurchaseCost,
  aiAgentPurchaseCost,
  aiAgentRunCost,
  clampCrawlerDataYieldLevel,
  crawlerDataYieldUpgradeCost,
  crawlerStealQtyMaxForLevel,
  crawlerStealQtyMinForLevel,
  purchasePrice,
  type AiAgentAction,
  type AiAgentHistoryEntry,
  type AiAgentRiskBand,
  type AiAgentView,
  type AiAgentsStatusResponse,
  type HackJobView,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool, query } from "../db/pool.js";
import { applyMoneyDelta } from "./ledger.js";
import { getMemoryStatus } from "./memory.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import { dispatchAgentJob } from "./aiAgentsDispatch.js";
import { listAgentHistory, listRunLootEvents } from "./aiAgentsOutcomes.js";
import { clearRunFieldsSql, type AiAgentRow } from "./aiAgentsTypes.js";

/** Expose catalog price for smokes / docs. */
export const AI_AGENTS_UNLOCK_PRICE = AI_AGENTS_PRICE;

async function requireAiAgentsInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "aiagents");
  if (!installed) {
    throw Object.assign(
      new Error("DataCrawlers is not installed. Buy it from Store"),
      { statusCode: 403, code: "APP_NOT_INSTALLED" },
    );
  }
}

async function playerHasServer(accountId: string): Promise<boolean> {
  const { rows } = await query<{ has_server: boolean }>(
    `SELECT has_server FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Boolean(rows[0]?.has_server);
}

async function requireServerForCrawlerRun(accountId: string): Promise<void> {
  if (!(await playerHasServer(accountId))) {
    throw Object.assign(
      new Error("Buy a server in ServerHub before you start a crawler run"),
      { statusCode: 409, code: "NO_SERVER" },
    );
  }
}

function crawlerYieldView(
  level: number,
  accountantDiscount: boolean,
  hubSyn: number,
): Pick<
  AiAgentView,
  | "dataYieldLevel"
  | "stealQtyMin"
  | "stealQtyMax"
  | "nextDataYieldCost"
  | "nextDataYieldCostNow"
> {
  const dataYieldLevel = clampCrawlerDataYieldLevel(level);
  const nextDataYieldCost = crawlerDataYieldUpgradeCost(dataYieldLevel);
  return {
    dataYieldLevel,
    stealQtyMin: crawlerStealQtyMinForLevel(dataYieldLevel),
    stealQtyMax: crawlerStealQtyMaxForLevel(dataYieldLevel),
    nextDataYieldCost,
    nextDataYieldCostNow:
      nextDataYieldCost == null
        ? null
        : purchasePrice(nextDataYieldCost, accountantDiscount, hubSyn),
  };
}

function agentToView(
  row: AiAgentRow,
  activeJob: HackJobView | null,
  runLootEvents = 0,
  history: AiAgentHistoryEntry[] = [],
  accountantDiscount = false,
  hubSyn = 0,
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
    notificationsEnabled: Boolean(row.notifications_enabled),
    ...crawlerYieldView(
      Number(row.data_yield_level ?? CRAWLER_DATA_YIELD_START_LEVEL),
      accountantDiscount,
      hubSyn,
    ),
  };
}

async function listAgentJobs(
  accountId: string,
): Promise<Map<string, HackJobView>> {
  const { rows } = await query<{
    id: string;
    hack_type: HackJobView["hackType"];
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
    active_job_id: string | null;
    has_server: boolean;
  }>(
    `SELECT money::text, police_lock_until, active_job_id, has_server
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const money = Number(moneyRows[0]?.money ?? 0);
  const lockUntil = moneyRows[0]?.police_lock_until ?? null;
  const policeLocked = Boolean(lockUntil && lockUntil.getTime() > Date.now());
  const accountantDiscount = moneyRows[0]?.active_job_id === "accountant";
  const hasServer = Boolean(moneyRows[0]?.has_server);
  const { syndicateDiscountFor } = await import("./syndicateUpgrades.js");
  const hubSyn = await syndicateDiscountFor(accountId, "hub_subsidy");

  const purchaseCosts = Array.from(
    { length: AI_AGENT_MAX_OWNED },
    (_, i) => aiAgentPurchaseCost(i + 1),
  );

  if (!installed) {
    return {
      installed: false,
      money,
      memory,
      hasServer,
      agents: [],
      ownedCount: 0,
      maxAgents: AI_AGENT_MAX_OWNED,
      nextAgentCost: null,
      constants: {
        maxAgents: AI_AGENT_MAX_OWNED,
        heatScale: AI_AGENT_HEAT_SCALE,
        runDaysMin: AI_AGENT_RUN_DAYS_MIN,
        runDaysMax: AI_AGENT_RUN_DAYS_MAX,
        runCostDay1: AI_AGENT_RUN_COST_DAY1,
        runCostDay30: AI_AGENT_RUN_COST_DAY30,
        costRadix: AI_AGENT_COST_RADIX,
        purchaseCosts,
        dataYieldStartLevel: CRAWLER_DATA_YIELD_START_LEVEL,
        dataYieldMaxLevel: CRAWLER_DATA_YIELD_MAX_LEVEL,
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
    hasServer,
    agents: rows.map((row) =>
      agentToView(
        row,
        jobs.get(row.id) ?? null,
        lootByAgent.get(row.id) ?? 0,
        historyByAgent.get(row.id) ?? [],
        accountantDiscount,
        hubSyn,
      ),
    ),
    ownedCount,
    maxAgents: AI_AGENT_MAX_OWNED,
    nextAgentCost,
    constants: {
      maxAgents: AI_AGENT_MAX_OWNED,
      heatScale: AI_AGENT_HEAT_SCALE,
      runDaysMin: AI_AGENT_RUN_DAYS_MIN,
      runDaysMax: AI_AGENT_RUN_DAYS_MAX,
      runCostDay1: AI_AGENT_RUN_COST_DAY1,
      runCostDay30: AI_AGENT_RUN_COST_DAY30,
      costRadix: AI_AGENT_COST_RADIX,
      purchaseCosts,
      dataYieldStartLevel: CRAWLER_DATA_YIELD_START_LEVEL,
      dataYieldMaxLevel: CRAWLER_DATA_YIELD_MAX_LEVEL,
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
    if (slotIndex > AI_AGENT_MAX_OWNED) {
      throw Object.assign(
        new Error(
          `Maximum of ${AI_AGENT_MAX_OWNED} crawlers owned`,
        ),
        { statusCode: 400, code: "AGENT_CAP" },
      );
    }
    const { purchasePrice } = await import("@h4ck/shared");
    const { syndicateDiscountFor } = await import("./syndicateUpgrades.js");
    const agentSyn = await syndicateDiscountFor(
      accountId,
      "agent_bulk_deal",
      client,
    );
    const baseCost = aiAgentPurchaseCost(slotIndex);
    const cost =
      baseCost === 0
        ? 0
        : purchasePrice(
            baseCost,
            false,
            agentSyn,
          );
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
        `Buy crawler #${slotIndex}`,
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
    throw Object.assign(new Error("Crawler not found"), { statusCode: 404 });
  }
  return row;
}

export async function activateAiAgent(
  accountId: string,
  opts: {
    agentId: string;
    durationDays: number;
    action?: AiAgentAction;
    riskBand?: AiAgentRiskBand;
  },
): Promise<{ ok: true; paid: number; balanceAfter: number; agent: AiAgentView }> {
  await requireAiAgentsInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await requireServerForCrawlerRun(accountId);

  const durationDays = Math.floor(opts.durationDays);
  const prepaid = aiAgentRunCost(durationDays);

  const mem = await getMemoryStatus(accountId);
  if (mem.full) {
    throw Object.assign(
      new Error("Disk is full. Free space before activating steal runs"),
      { statusCode: 409, code: "MEMORY_FULL" },
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const agent = await lockAgent(client, accountId, opts.agentId);
    if (agent.status === "active") {
      throw Object.assign(new Error("Crawler is already on a run"), {
        statusCode: 409,
        code: "AGENT_ACTIVE",
      });
    }

    const memoLabel = `${CRAWLER_RUN_ACTION}/${CRAWLER_RUN_RISK_BAND}`;

    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -prepaid,
      "ai_agent_run",
      `Crawler #${agent.slot_index} run · ${durationDays}d · ${memoLabel}`,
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
           disinfo_nation_id = NULL,
           disinfo_sector_id = NULL,
           disinfo_direction = NULL
       WHERE id = $1
       RETURNING *`,
      [
        agent.id,
        CRAWLER_RUN_ACTION,
        CRAWLER_RUN_RISK_BAND,
        durationDays,
        prepaid,
        now.toISOString(),
        ends.toISOString(),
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

export async function setAiAgentNotifications(
  accountId: string,
  agentId: string,
  enabled: boolean,
): Promise<{ ok: true; agent: AiAgentView }> {
  await requireAiAgentsInstalled(accountId);
  const { rows } = await query<AiAgentRow>(
    `UPDATE ai_agents
     SET notifications_enabled = $3
     WHERE id = $1 AND account_id = $2
     RETURNING *`,
    [agentId, accountId, enabled],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Crawler not found"), { statusCode: 404 });
  }
  const jobs = await listAgentJobs(accountId);
  return {
    ok: true,
    agent: agentToView(row, jobs.get(row.id) ?? null),
  };
}

export async function upgradeAiAgentDataYield(
  accountId: string,
  agentId: string,
): Promise<{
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
    const agent = await lockAgent(client, accountId, agentId);
    const current = clampCrawlerDataYieldLevel(
      Number(agent.data_yield_level ?? CRAWLER_DATA_YIELD_START_LEVEL),
    );
    if (current >= CRAWLER_DATA_YIELD_MAX_LEVEL) {
      throw Object.assign(
        new Error(
          `Data Yield is already at max level ${CRAWLER_DATA_YIELD_MAX_LEVEL}`,
        ),
        { statusCode: 400, code: "LOOT_MAX" },
      );
    }
    const listPrice = crawlerDataYieldUpgradeCost(current);
    if (listPrice == null) {
      throw Object.assign(
        new Error(
          `Data Yield is already at max level ${CRAWLER_DATA_YIELD_MAX_LEVEL}`,
        ),
        { statusCode: 400, code: "LOOT_MAX" },
      );
    }

    const { rows: stateRows } = await client.query<{
      active_job_id: string | null;
    }>(
      `SELECT active_job_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const accountantDiscount = stateRows[0]?.active_job_id === "accountant";
    const { syndicateDiscountFor } = await import("./syndicateUpgrades.js");
    const hubSyn = await syndicateDiscountFor(
      accountId,
      "hub_subsidy",
      client,
    );
    const price = purchasePrice(listPrice, accountantDiscount, hubSyn);
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -price,
      "ai_agent_upgrade",
      `Crawler #${agent.slot_index} Data Yield → L${current + 1}`,
    );

    const { rows } = await client.query<AiAgentRow>(
      `UPDATE ai_agents
       SET data_yield_level = $2
       WHERE id = $1
       RETURNING *`,
      [agent.id, current + 1],
    );
    await client.query("COMMIT");
    const jobs = await listAgentJobs(accountId);
    return {
      ok: true,
      paid: price,
      balanceAfter,
      agent: agentToView(
        rows[0]!,
        jobs.get(rows[0]!.id) ?? null,
        0,
        [],
        accountantDiscount,
        hubSyn,
      ),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
