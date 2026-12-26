/**
 * AIHelpers ownership, setup, prepaid runs, upgrades, and the attack tick.
 */
import {
  AI_HELPER_MAX_OWNED,
  AI_HELPER_RUN_COST_PER_DAY,
  AI_HELPER_RUN_DAYS_MAX,
  AI_HELPER_RUN_DAYS_MIN,
  AI_HELPERS_PRICE,
  HELPER_DATA_YIELD_MAX_LEVEL,
  HELPER_DATA_YIELD_START_LEVEL,
  HELPER_PAUSE_MAX_LEVEL,
  HELPER_PAUSE_MIN_MS,
  HELPER_PAUSE_START_LEVEL,
  HELPER_PAUSE_START_MS,
  HELPER_PAUSE_STEP_MS,
  SCAM_PACKETS_FOR_CAP,
  aiHelperHackFitsTarget,
  aiHelperHackNeedsFakeNewser,
  aiHelperNextPurchaseCost,
  aiHelperPurchaseCost,
  aiHelperRunCost,
  clampHelperDataYieldLevel,
  clampHelperPauseLevel,
  helperDataYieldUpgradeCost,
  helperPauseMs,
  helperPauseUpgradeCost,
  helperStealQtyMaxForLevel,
  helperStealQtyMinForLevel,
  isAiHelperHackType,
  isIndustrySectorId,
  purchasePrice,
  type AiHelperHackType,
  type AiHelperView,
  type AiHelpersStatusResponse,
  type ConfigureAiHelperRequest,
  type HackJobView,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool, query } from "../db/pool.js";
import { startHack } from "../h4ck/service.js";
import { releasePacketsForJob } from "../h4ck/packets.js";
import { jobToView, type HackJobRow } from "../h4ck/types.js";
import { applyMoneyDelta } from "./ledger.js";
import { getMemoryStatus } from "./memory.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import {
  clearHelperRunFieldsSql,
  type AiHelperRow,
} from "./aiHelpersTypes.js";

async function requireAiHelpersInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "aihelpers");
  if (!installed) {
    throw Object.assign(
      new Error("AIHelpers is not installed. Buy it from Store"),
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

function helperToView(
  row: AiHelperRow,
  activeJob: HackJobView | null,
  accountantDiscount = false,
  hubSyn = 0,
): AiHelperView {
  const dataYieldLevel = clampHelperDataYieldLevel(
    Number(row.data_yield_level ?? HELPER_DATA_YIELD_START_LEVEL),
  );
  const pauseLevel = clampHelperPauseLevel(
    Number(row.pause_level ?? HELPER_PAUSE_START_LEVEL),
  );
  const nextDataYieldCost = helperDataYieldUpgradeCost(dataYieldLevel);
  const nextPauseCost = helperPauseUpgradeCost(pauseLevel);
  return {
    id: row.id,
    slotIndex: row.slot_index,
    status: row.status,
    hackType: row.hack_type,
    targetKind: row.target_kind,
    targetId: row.target_id,
    targetLabel: row.target_label,
    packetQty: row.packet_qty,
    disinfoSectorId: row.disinfo_sector_id,
    disinfoDirection: row.disinfo_direction,
    durationDays: row.duration_days,
    prepaidCost: row.prepaid_cost != null ? Number(row.prepaid_cost) : null,
    runStartedAt: row.run_started_at ? row.run_started_at.toISOString() : null,
    runEndsAt: row.run_ends_at ? row.run_ends_at.toISOString() : null,
    nextAttackAt: row.next_attack_at ? row.next_attack_at.toISOString() : null,
    lastSkipReason: row.last_skip_reason,
    stopReason: row.stop_reason,
    activeJob,
    dataYieldLevel,
    stealQtyMin: helperStealQtyMinForLevel(dataYieldLevel),
    stealQtyMax: helperStealQtyMaxForLevel(dataYieldLevel),
    nextDataYieldCost,
    nextDataYieldCostNow:
      nextDataYieldCost == null
        ? null
        : purchasePrice(nextDataYieldCost, accountantDiscount, hubSyn),
    pauseLevel,
    pauseMs: helperPauseMs(pauseLevel),
    nextPauseCost,
    nextPauseCostNow:
      nextPauseCost == null
        ? null
        : purchasePrice(nextPauseCost, accountantDiscount, hubSyn),
  };
}

async function listHelperJobs(
  accountId: string,
): Promise<Map<string, HackJobView>> {
  const { rows } = await query<HackJobRow>(
    `SELECT *
     FROM hack_jobs
     WHERE attacker_id = $1 AND helper_id IS NOT NULL AND status = 'running'`,
    [accountId],
  );
  const map = new Map<string, HackJobView>();
  for (const row of rows) {
    if (row.helper_id) map.set(row.helper_id, jobToView(row));
  }
  return map;
}

async function lockHelper(
  client: PoolClient,
  accountId: string,
  helperId: string,
): Promise<AiHelperRow> {
  const { rows } = await client.query<AiHelperRow>(
    `SELECT * FROM ai_helpers
     WHERE id = $1 AND account_id = $2
     FOR UPDATE`,
    [helperId, accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Helper not found"), { statusCode: 404 });
  }
  return row;
}

export async function getAiHelpersStatus(
  accountId: string,
): Promise<AiHelpersStatusResponse> {
  const installed = await isAppInstalled(accountId, "aihelpers");
  const h4ckInstalled = await isAppInstalled(accountId, "h4ck");
  const fakeNewserInstalled = await isAppInstalled(accountId, "fakenewser");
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
    { length: AI_HELPER_MAX_OWNED },
    (_, i) => aiHelperPurchaseCost(i + 1),
  );
  const constants = {
    maxHelpers: AI_HELPER_MAX_OWNED,
    runDaysMin: AI_HELPER_RUN_DAYS_MIN,
    runDaysMax: AI_HELPER_RUN_DAYS_MAX,
    runCostPerDay: AI_HELPER_RUN_COST_PER_DAY,
    purchaseCosts,
    dataYieldStartLevel: HELPER_DATA_YIELD_START_LEVEL,
    dataYieldMaxLevel: HELPER_DATA_YIELD_MAX_LEVEL,
    pauseStartLevel: HELPER_PAUSE_START_LEVEL,
    pauseMaxLevel: HELPER_PAUSE_MAX_LEVEL,
    pauseStartMs: HELPER_PAUSE_START_MS,
    pauseMinMs: HELPER_PAUSE_MIN_MS,
    pauseStepMs: HELPER_PAUSE_STEP_MS,
  };

  if (!installed) {
    return {
      installed: false,
      money,
      memory,
      hasServer,
      h4ckInstalled,
      fakeNewserInstalled,
      helpers: [],
      ownedCount: 0,
      maxHelpers: AI_HELPER_MAX_OWNED,
      nextHelperCost: null,
      constants,
      gameDayUtc: clock.gameDayUtc,
      policeLocked,
    };
  }

  const { rows } = await query<AiHelperRow>(
    `SELECT * FROM ai_helpers WHERE account_id = $1 ORDER BY slot_index`,
    [accountId],
  );
  const jobs = await listHelperJobs(accountId);
  return {
    installed: true,
    money,
    memory,
    hasServer,
    h4ckInstalled,
    fakeNewserInstalled,
    helpers: rows.map((row) =>
      helperToView(
        row,
        jobs.get(row.id) ?? null,
        accountantDiscount,
        hubSyn,
      ),
    ),
    ownedCount: rows.length,
    maxHelpers: AI_HELPER_MAX_OWNED,
    nextHelperCost: aiHelperNextPurchaseCost(rows.length),
    constants,
    gameDayUtc: clock.gameDayUtc,
    policeLocked,
  };
}

export async function buyAiHelper(accountId: string): Promise<{
  ok: true;
  paid: number;
  balanceAfter: number;
  helper: AiHelperView;
}> {
  await requireAiHelpersInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: ownedRows } = await client.query<{ id: string }>(
      `SELECT id FROM ai_helpers WHERE account_id = $1 ORDER BY slot_index FOR UPDATE`,
      [accountId],
    );
    const slotIndex = ownedRows.length + 1;
    if (slotIndex > AI_HELPER_MAX_OWNED) {
      throw Object.assign(
        new Error(`Maximum of ${AI_HELPER_MAX_OWNED} helpers owned`),
        { statusCode: 400, code: "HELPER_CAP" },
      );
    }
    const cost = aiHelperPurchaseCost(slotIndex);
    let balanceAfter: number;
    if (cost === 0) {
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
        "ai_helper_buy",
        `Buy helper #${slotIndex}`,
      ));
    }
    const { rows } = await client.query<AiHelperRow>(
      `INSERT INTO ai_helpers (account_id, slot_index, status)
       VALUES ($1, $2, 'idle')
       RETURNING *`,
      [accountId, slotIndex],
    );
    await client.query("COMMIT");
    return {
      ok: true,
      paid: cost,
      balanceAfter,
      helper: helperToView(rows[0]!, null),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function configureAiHelper(
  accountId: string,
  opts: ConfigureAiHelperRequest,
): Promise<{ ok: true; helper: AiHelperView }> {
  await requireAiHelpersInstalled(accountId);
  if (!isAiHelperHackType(opts.hackType)) {
    throw Object.assign(new Error("That hack is not available for AIHelpers"), {
      statusCode: 400,
      code: "HELPER_HACK_INVALID",
    });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const helper = await lockHelper(client, accountId, opts.helperId);
    if (helper.status !== "idle") {
      throw Object.assign(
        new Error("Change the target and hack only while the helper is idle"),
        { statusCode: 409, code: "HELPER_ACTIVE" },
      );
    }
    const ownCompany =
      opts.targetKind === "company"
        ? await isOwnCompany(accountId, opts.targetId)
        : false;
    const self =
      opts.targetKind === "player" && opts.targetId === accountId;
    if (
      !aiHelperHackFitsTarget(opts.hackType, opts.targetKind, {
        ownCompany,
        self,
      })
    ) {
      throw Object.assign(
        new Error("That hack does not fit this target"),
        { statusCode: 400, code: "HELPER_HACK_MISFIT" },
      );
    }
    let packetQty: number | null = null;
    if (opts.hackType === "scam") {
      const qty = Math.floor(opts.packetQty ?? 0);
      if (!Number.isFinite(qty) || qty < 1 || qty > SCAM_PACKETS_FOR_CAP) {
        throw Object.assign(
          new Error("Choose how many data units this helper uses for Scam"),
          { statusCode: 400, code: "SCAM_PACKET_QTY_INVALID" },
        );
      }
      packetQty = qty;
    }
    let sectorId: string | null = null;
    let direction: "up" | "down" | null = null;
    if (opts.hackType === "disinfo") {
      if (!opts.sectorId || !isIndustrySectorId(opts.sectorId)) {
        throw Object.assign(new Error("Disinformation needs a product"), {
          statusCode: 400,
          code: "DISINFO_SECTOR_REQUIRED",
        });
      }
      if (opts.direction !== "up" && opts.direction !== "down") {
        throw Object.assign(new Error("Disinformation needs up or down"), {
          statusCode: 400,
          code: "DISINFO_DIRECTION_REQUIRED",
        });
      }
      sectorId = opts.sectorId;
      direction = opts.direction;
    }
    const { assertTargetAttackable } = await import("../h4ck/targets.js");
    const resolved = await assertTargetAttackable(
      accountId,
      opts.targetKind,
      opts.targetId,
      { hackType: opts.hackType },
    );
    const label = resolved.label;
    const { rows } = await client.query<AiHelperRow>(
      `UPDATE ai_helpers
       SET hack_type = $2,
           target_kind = $3,
           target_id = $4,
           target_label = $5,
           packet_qty = $6,
           disinfo_sector_id = $7,
           disinfo_direction = $8,
           last_skip_reason = NULL
       WHERE id = $1
       RETURNING *`,
      [
        helper.id,
        opts.hackType,
        opts.targetKind,
        opts.targetId,
        label,
        packetQty,
        sectorId,
        direction,
      ],
    );
    await client.query("COMMIT");
    return { ok: true, helper: helperToView(rows[0]!, null) };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function isOwnCompany(
  accountId: string,
  targetId: string,
): Promise<boolean> {
  const { resolvePlayerCompanyTarget } = await import(
    "../h4ck/playerCompanyTarget.js"
  );
  const company = await resolvePlayerCompanyTarget(targetId);
  return Boolean(company && company.ownerAccountId === accountId);
}

export async function activateAiHelper(
  accountId: string,
  opts: { helperId: string; durationDays: number },
): Promise<{
  ok: true;
  paid: number;
  balanceAfter: number;
  helper: AiHelperView;
}> {
  await requireAiHelpersInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);
  if (!(await playerHasServer(accountId))) {
    throw Object.assign(
      new Error("Buy a server in ServerHub before you start a helper run"),
      { statusCode: 409, code: "NO_SERVER" },
    );
  }
  const durationDays = Math.floor(opts.durationDays);
  const prepaid = aiHelperRunCost(durationDays);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const helper = await lockHelper(client, accountId, opts.helperId);
    if (helper.status === "active") {
      throw Object.assign(new Error("Helper is already on a run"), {
        statusCode: 409,
        code: "HELPER_ACTIVE",
      });
    }
    if (!helper.hack_type || !helper.target_kind || !helper.target_id) {
      throw Object.assign(
        new Error("Choose a target and a hack before you start the run"),
        { statusCode: 400, code: "HELPER_NOT_SET" },
      );
    }
    const needsFake = aiHelperHackNeedsFakeNewser(helper.hack_type);
    const appId = needsFake ? "fakenewser" : "h4ck";
    if (!(await isAppInstalled(accountId, appId))) {
      throw Object.assign(
        new Error(
          needsFake
            ? "Install FakeNewser before this helper can start that hack"
            : "Install H4CK before this helper can start that hack",
        ),
        { statusCode: 403, code: "HACK_APP_REQUIRED" },
      );
    }
    await applyMoneyDelta(
      client,
      accountId,
      -prepaid,
      "ai_helper_run",
      `Helper #${helper.slot_index} run · ${durationDays}d`,
    );
    const now = new Date();
    const ends = new Date(now.getTime() + durationDays * 86_400_000);
    await client.query(
      `UPDATE ai_helpers
       SET status = 'active',
           duration_days = $2,
           prepaid_cost = $3,
           run_started_at = $4,
           run_ends_at = $5,
           next_attack_at = $4,
           last_skip_reason = NULL,
           stop_reason = NULL
       WHERE id = $1`,
      [helper.id, durationDays, prepaid, now.toISOString(), ends.toISOString()],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  try {
    await dispatchHelperJob(accountId, {
      ...(
        await query<AiHelperRow>(`SELECT * FROM ai_helpers WHERE id = $1`, [
          opts.helperId,
        ])
      ).rows[0]!,
    });
  } catch {
    /* tick will retry */
  }
  const jobs = await listHelperJobs(accountId);
  const fresh = await query<AiHelperRow>(
    `SELECT * FROM ai_helpers WHERE id = $1`,
    [opts.helperId],
  );
  const moneyRow = await query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return {
    ok: true,
    paid: prepaid,
    balanceAfter: Number(moneyRow.rows[0]?.money ?? 0),
    helper: helperToView(fresh.rows[0]!, jobs.get(opts.helperId) ?? null),
  };
}

export async function stopAiHelper(
  accountId: string,
  helperId: string,
): Promise<{ ok: true; helper: AiHelperView }> {
  await requireAiHelpersInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const helper = await lockHelper(client, accountId, helperId);
    if (helper.status !== "active") {
      await client.query("COMMIT");
      return { ok: true, helper: helperToView(helper, null) };
    }
    const { rows: running } = await client.query<{ id: string }>(
      `SELECT id FROM hack_jobs
       WHERE helper_id = $1 AND status = 'running'
       FOR UPDATE`,
      [helperId],
    );
    for (const job of running) {
      await releasePacketsForJob(client, job.id);
    }
    await client.query(
      `UPDATE hack_jobs
       SET status = 'failed',
           completed_at = now(),
           result_json = jsonb_build_object('ok', false, 'reason', 'helper_stopped')
       WHERE helper_id = $1 AND status = 'running'`,
      [helperId],
    );
    const { rows } = await client.query<AiHelperRow>(
      `UPDATE ai_helpers
       SET ${clearHelperRunFieldsSql()},
           stop_reason = 'manual_stop'
       WHERE id = $1
       RETURNING *`,
      [helperId],
    );
    await client.query("COMMIT");
    return { ok: true, helper: helperToView(rows[0]!, null) };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function upgradeHelperField(
  accountId: string,
  helperId: string,
  kind: "yield" | "pause",
): Promise<{
  ok: true;
  paid: number;
  balanceAfter: number;
  helper: AiHelperView;
}> {
  await requireAiHelpersInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const helper = await lockHelper(client, accountId, helperId);
    if (helper.status !== "idle") {
      throw Object.assign(
        new Error("Upgrade a helper only while it is idle"),
        { statusCode: 409, code: "HELPER_ACTIVE" },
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
    const hubSyn = await syndicateDiscountFor(accountId, "hub_subsidy", client);
    let listPrice: number | null;
    let nextLevel: number;
    let column: "data_yield_level" | "pause_level";
    let memo: string;
    if (kind === "yield") {
      const current = clampHelperDataYieldLevel(helper.data_yield_level);
      listPrice = helperDataYieldUpgradeCost(current);
      nextLevel = current + 1;
      column = "data_yield_level";
      memo = `Helper #${helper.slot_index} Data Yield → L${nextLevel}`;
    } else {
      const current = clampHelperPauseLevel(helper.pause_level);
      listPrice = helperPauseUpgradeCost(current);
      nextLevel = current + 1;
      column = "pause_level";
      memo = `Helper #${helper.slot_index} pause → L${nextLevel}`;
    }
    if (listPrice == null) {
      throw Object.assign(new Error("This upgrade is already at the maximum"), {
        statusCode: 400,
        code: "HELPER_UPGRADE_MAX",
      });
    }
    const price = purchasePrice(listPrice, accountantDiscount, hubSyn);
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -price,
      "ai_helper_upgrade",
      memo,
    );
    const { rows } = await client.query<AiHelperRow>(
      `UPDATE ai_helpers SET ${column} = $2 WHERE id = $1 RETURNING *`,
      [helper.id, nextLevel],
    );
    await client.query("COMMIT");
    return {
      ok: true,
      paid: price,
      balanceAfter,
      helper: helperToView(rows[0]!, null, accountantDiscount, hubSyn),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function upgradeAiHelperDataYield(
  accountId: string,
  helperId: string,
) {
  return upgradeHelperField(accountId, helperId, "yield");
}

export async function upgradeAiHelperPause(
  accountId: string,
  helperId: string,
) {
  return upgradeHelperField(accountId, helperId, "pause");
}

async function markHelperIdle(helperId: string, reason: string): Promise<void> {
  await pool.query(
    `UPDATE ai_helpers
     SET ${clearHelperRunFieldsSql()},
         stop_reason = $2
     WHERE id = $1 AND status = 'active'`,
    [helperId, reason],
  );
}

async function schedulePause(helper: AiHelperRow, reason: string | null) {
  const pause = helperPauseMs(helper.pause_level);
  const next = new Date(Date.now() + pause);
  await pool.query(
    `UPDATE ai_helpers
     SET next_attack_at = $2,
         last_skip_reason = $3
     WHERE id = $1 AND status = 'active'`,
    [helper.id, next.toISOString(), reason],
  );
}

async function hasRunningHelperJob(helperId: string): Promise<boolean> {
  const { rows } = await query<{ id: string }>(
    `SELECT id FROM hack_jobs
     WHERE helper_id = $1 AND status = 'running'
     LIMIT 1`,
    [helperId],
  );
  return rows.length > 0;
}

export async function dispatchHelperJob(
  accountId: string,
  helper: AiHelperRow,
): Promise<HackJobView | null> {
  if (helper.status !== "active") return null;
  if (helper.run_ends_at && helper.run_ends_at.getTime() <= Date.now()) {
    await markHelperIdle(helper.id, "run_complete");
    return null;
  }
  if (await hasRunningHelperJob(helper.id)) return null;
  if (
    helper.next_attack_at &&
    helper.next_attack_at.getTime() > Date.now()
  ) {
    return null;
  }
  if (!(await playerHasServer(accountId))) {
    await schedulePause(helper, "A helper run needs a server");
    return null;
  }
  if (!helper.hack_type || !helper.target_kind || !helper.target_id) {
    await schedulePause(helper, "Helper has no target or hack");
    return null;
  }
  try {
    const job = await startHack(accountId, {
      hackType: helper.hack_type,
      targetId: helper.target_id,
      targetKind: helper.target_kind,
      helperId: helper.id,
      packetQty: helper.packet_qty ?? undefined,
      sectorId: helper.disinfo_sector_id ?? undefined,
      direction: helper.disinfo_direction ?? undefined,
      heatScale: 1,
    });
    await pool.query(
      `UPDATE ai_helpers
       SET last_skip_reason = NULL
       WHERE id = $1`,
      [helper.id],
    );
    return job;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Attack skipped";
    await schedulePause(helper, message);
    return null;
  }
}

export async function noteHelperJobFinished(helperId: string): Promise<void> {
  const { rows } = await query<AiHelperRow>(
    `SELECT * FROM ai_helpers WHERE id = $1`,
    [helperId],
  );
  const helper = rows[0];
  if (!helper || helper.status !== "active") return;
  if (helper.run_ends_at && helper.run_ends_at.getTime() <= Date.now()) {
    await markHelperIdle(helper.id, "run_complete");
    return;
  }
  await schedulePause(helper, null);
}

export async function tickAiHelpers(): Promise<{
  expired: number;
  dispatched: number;
}> {
  const now = new Date();
  const { rowCount: expired } = await pool.query(
    `UPDATE ai_helpers
     SET ${clearHelperRunFieldsSql()},
         stop_reason = 'run_complete'
     WHERE status = 'active'
       AND run_ends_at IS NOT NULL
       AND run_ends_at <= $1`,
    [now.toISOString()],
  );
  const { rows } = await query<AiHelperRow>(
    `SELECT * FROM ai_helpers WHERE status = 'active' ORDER BY slot_index`,
  );
  let dispatched = 0;
  for (const helper of rows) {
    try {
      const job = await dispatchHelperJob(helper.account_id, helper);
      if (job) dispatched += 1;
    } catch {
      /* keep ticking other helpers */
    }
  }
  return { expired: expired ?? 0, dispatched };
}

export { AI_HELPERS_PRICE };
