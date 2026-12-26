/**
 * Antivirus: timed scan and paid removal of one chosen virus.
 */
import {
  VIRUS_TYPE_NAMES,
  antivirusRemoveCost,
  antivirusScanCost,
  antivirusScanDurationMs,
  cheapestAvailableServerHubUpgrade,
  purchasePrice,
  type AntivirusFindingView,
  type AntivirusStatusResponse,
  type VirusTypeId,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyLessThan } from "./moneySafe.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import { countActiveInfections } from "./virusEffects.js";

function httpError(message: string, statusCode: number) {
  return Object.assign(new Error(message), { statusCode });
}

async function requireAntivirus(accountId: string): Promise<void> {
  if (!(await isAppInstalled(accountId, "antivirus"))) {
    throw httpError("Antivirus is not installed. Buy it from Store", 403);
  }
}

export async function completeDueAntivirusScans(): Promise<number> {
  const { rows } = await pool.query<{
    id: string;
    account_id: string;
  }>(
    `SELECT id, account_id FROM antivirus_scans
     WHERE status = 'running' AND ends_at <= now()`,
  );
  for (const scan of rows) {
    const findings = await loadFindings(scan.account_id);
    await pool.query(
      `UPDATE antivirus_scans
       SET status = 'done', findings_json = $2::jsonb
       WHERE id = $1 AND status = 'running'`,
      [scan.id, JSON.stringify(findings)],
    );
  }
  return rows.length;
}

async function loadFindings(
  accountId: string,
): Promise<AntivirusFindingView[]> {
  const { rows } = await pool.query<{
    id: string;
    virus_type: VirusTypeId;
    nick: string | null;
    infected_at: Date;
  }>(
    `SELECT i.id, i.virus_type, p.nick, i.infected_at
     FROM virus_infections i
     LEFT JOIN userfaces_profiles p ON p.account_id = i.infector_account_id
     WHERE i.victim_account_id = $1 AND i.active = TRUE
     ORDER BY i.infected_at ASC`,
    [accountId],
  );
  const now = Date.now();
  return rows.map((row) => ({
    infectionId: row.id,
    virusType: row.virus_type,
    name: VIRUS_TYPE_NAMES[row.virus_type],
    creatorNick: row.nick ?? "Unknown",
    infectedAt: row.infected_at.toISOString(),
    activeForMs: Math.max(0, now - row.infected_at.getTime()),
  }));
}

type ScanRow = {
  id: string;
  started_at: Date;
  ends_at: Date;
  status: "running" | "done";
  virus_count_at_start: number;
  findings_json: AntivirusFindingView[] | null;
};

async function loadLatestScan(accountId: string): Promise<ScanRow | null> {
  const { rows } = await pool.query<ScanRow>(
    `SELECT id, started_at, ends_at, status, virus_count_at_start, findings_json
     FROM antivirus_scans
     WHERE account_id = $1
     ORDER BY started_at DESC
     LIMIT 1`,
    [accountId],
  );
  return rows[0] ?? null;
}

async function loadPreviousDoneFindings(
  accountId: string,
): Promise<AntivirusFindingView[] | null> {
  const { rows } = await pool.query<{
    findings_json: AntivirusFindingView[] | null;
  }>(
    `SELECT findings_json
     FROM antivirus_scans
     WHERE account_id = $1 AND status = 'done'
     ORDER BY started_at DESC
     LIMIT 1`,
    [accountId],
  );
  if (rows.length === 0) return null;
  return rows[0]?.findings_json ?? [];
}

export async function getAntivirusStatus(
  accountId: string,
): Promise<AntivirusStatusResponse> {
  await completeDueAntivirusScans();
  const installed = await isAppInstalled(accountId, "antivirus");
  const clock = getGlobalClock();
  const { rows } = await pool.query<{
    money: string;
    active_job_id: string | null;
    has_server: boolean;
    memory_level: number;
    power_level: number;
    speed_level: number;
    security_level: number;
    loot_level: number;
  }>(
    `SELECT money::text, active_job_id, has_server, memory_level, power_level,
            speed_level, security_level, loot_level
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const state = rows[0];
  const accountantDiscount = state?.active_job_id === "accountant";
  const levels = {
    memoryLevel: state?.memory_level ?? 0,
    powerLevel: state?.power_level ?? 0,
    speedLevel: state?.speed_level ?? 0,
    securityLevel: state?.security_level ?? 0,
    lootLevel: state?.loot_level ?? 0,
  };
  const hasServer = Boolean(state?.has_server);
  const scanCost = antivirusScanCost(hasServer, levels);
  const removeCost = antivirusRemoveCost(hasServer, levels);
  const cheapestUpgrade = cheapestAvailableServerHubUpgrade(
    hasServer,
    levels,
  );
  const scan = await loadLatestScan(accountId);
  const findings =
    scan?.status === "done"
      ? (scan.findings_json ?? (await loadFindings(accountId)))
      : scan?.status === "running"
        ? await loadPreviousDoneFindings(accountId)
        : null;
  return {
    installed,
    money: Number(state?.money ?? 0),
    scanCost,
    scanCostNow:
      scanCost == null ? null : purchasePrice(scanCost, accountantDiscount),
    cheapestUpgrade,
    removeCost,
    removeCostNow:
      removeCost == null
        ? null
        : purchasePrice(removeCost, accountantDiscount),
    scan: scan
      ? {
          id: scan.id,
          startedAt: scan.started_at.toISOString(),
          endsAt: scan.ends_at.toISOString(),
          status: scan.status,
          virusCountAtStart: scan.virus_count_at_start,
        }
      : null,
    findings,
    accountantDiscount,
    gameDayUtc: clock.gameDayUtc,
  };
}

export async function startAntivirusScan(
  accountId: string,
): Promise<AntivirusStatusResponse> {
  await requireAntivirus(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await completeDueAntivirusScans();
  const status = await getAntivirusStatus(accountId);
  if (status.scan?.status === "running") {
    throw httpError("A scan is already running", 400);
  }
  if (status.scanCostNow == null) {
    throw httpError("No ServerHub upgrade is available to price the scan", 400);
  }
  const virusCount = await countActiveInfections(accountId);
  const duration = antivirusScanDurationMs(virusCount);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (moneyLessThan(rows[0]?.money ?? "0", status.scanCostNow)) {
      throw httpError("Not enough money", 400);
    }
    if (status.scanCostNow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        -status.scanCostNow,
        "antivirus_scan",
        "Antivirus scan",
      );
    }
    const ends = new Date(Date.now() + duration);
    await client.query(
      `INSERT INTO antivirus_scans (
         account_id, ends_at, virus_count_at_start, paid_price
       ) VALUES ($1, $2, $3, $4)`,
      [accountId, ends.toISOString(), virusCount, status.scanCostNow],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getAntivirusStatus(accountId);
}

export async function removeAntivirusInfection(
  accountId: string,
  infectionId: string,
): Promise<AntivirusStatusResponse> {
  await requireAntivirus(accountId);
  await assertAccountNotPoliceLocked(accountId);
  const status = await getAntivirusStatus(accountId);
  if (status.scan?.status !== "done" || !status.findings) {
    throw httpError("Finish a scan before removing a virus", 400);
  }
  if (status.removeCostNow == null) {
    throw httpError(
      "No ServerHub upgrade is available to price the removal",
      400,
    );
  }
  if (!status.findings.some((f) => f.infectionId === infectionId)) {
    throw httpError("That virus is not on the scan list", 400);
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (moneyLessThan(rows[0]?.money ?? "0", status.removeCostNow)) {
      throw httpError("Not enough money", 400);
    }
    if (status.removeCostNow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        -status.removeCostNow,
        "antivirus_remove",
        "Antivirus removal",
      );
    }
    const updated = await client.query(
      `UPDATE virus_infections
       SET active = FALSE, removed_at = now()
       WHERE id = $1 AND victim_account_id = $2 AND active = TRUE`,
      [infectionId, accountId],
    );
    if ((updated.rowCount ?? 0) === 0) {
      throw httpError("Virus not found", 404);
    }
    const findings = (status.findings ?? []).filter(
      (f) => f.infectionId !== infectionId,
    );
    await client.query(
      `UPDATE antivirus_scans
       SET findings_json = $2::jsonb
       WHERE id = $1`,
      [status.scan.id, JSON.stringify(findings)],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getAntivirusStatus(accountId);
}
