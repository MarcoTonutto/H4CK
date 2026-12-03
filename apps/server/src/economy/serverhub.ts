import {
  BACKUP_COST,
  FIRST_SERVER_COST,
  SERVER_AXIS_LABELS,
  approxHackHours,
  axisUpgradeCost,
  memoryCapForLevel,
  memoryUpgradeCost,
  purchasePrice,
  serverAxesStats,
  type ServerAxisId,
  type ServerAxisTrackView,
  type ServerAxesLevels,
  type ServerHubStatusResponse,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { applyMoneyDelta } from "./ledger.js";
import {
  assertMemoryNotFull,
  lockMemoryRow,
  memoryStatusFromRow,
} from "./memory.js";
import {
  assertAccountNotPoliceLocked,
  assertPoliceLockInactive,
  markPacketsBackedUp,
} from "./police.js";
import { isAppInstalled } from "./store.js";

interface ServerHubRow {
  money: string;
  memory_cap: number;
  memory_used: number;
  has_server: boolean;
  memory_level: number;
  power_level: number;
  speed_level: number;
  security_level: number;
  active_job_id: string | null;
  last_backup_at: Date | null;
}

function levelsFromRow(row: {
  memory_level: number;
  power_level: number;
  speed_level: number;
  security_level: number;
}): ServerAxesLevels {
  return {
    memoryLevel: row.memory_level,
    powerLevel: row.power_level,
    speedLevel: row.speed_level,
    securityLevel: row.security_level,
  };
}

function buildAxisTracks(
  hasServer: boolean,
  levels: ServerAxesLevels,
  accountantDiscount: boolean,
): ServerAxisTrackView[] {
  const stats = serverAxesStats(hasServer, levels);

  const memoryNext = memoryUpgradeCost(levels.memoryLevel);
  const powerNext = hasServer
    ? axisUpgradeCost(levels.powerLevel, "power")
    : null;
  const speedNext = hasServer
    ? axisUpgradeCost(levels.speedLevel, "speed")
    : null;
  const securityNext = hasServer
    ? axisUpgradeCost(levels.securityLevel, "security")
    : null;

  const tracks: Array<{
    id: ServerAxisId;
    label: string;
    level: number;
    value: number;
    nextCost: number | null;
    blurb: string;
  }> = [
    {
      id: "memory",
      label: SERVER_AXIS_LABELS.memory,
      level: levels.memoryLevel,
      value: stats.memoryCap,
      nextCost: memoryNext,
      blurb: "Data cap. Full blocks Steal, Backup, buy data, AI.",
    },
    {
      id: "power",
      label: SERVER_AXIS_LABELS.power,
      level: levels.powerLevel,
      value: stats.power,
      nextCost: powerNext,
      blurb: "Raises Steal/Scam success vs target Firewall.",
    },
    {
      id: "speed",
      label: SERVER_AXIS_LABELS.speed,
      level: levels.speedLevel,
      value: stats.speed,
      nextCost: speedNext,
      blurb: "Shortens hack timers (120×Sec/Bandwidth).",
    },
    {
      id: "security",
      label: SERVER_AXIS_LABELS.security,
      level: levels.securityLevel,
      value: stats.security,
      nextCost: securityNext,
      blurb: "Your Sec when others attack you (lengthens their job).",
    },
  ];

  return tracks.map((t) => ({
    ...t,
    nextCostNow:
      t.nextCost == null
        ? null
        : purchasePrice(t.nextCost, accountantDiscount),
  }));
}

async function requireServerHub(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "serverhub");
  if (!installed) {
    throw Object.assign(
      new Error("ServerHub is not installed. Get it from Store"),
      { statusCode: 403 },
    );
  }
}

export async function getServerHubStatus(
  accountId: string,
): Promise<ServerHubStatusResponse> {
  await requireServerHub(accountId);

  const { rows } = await pool.query<ServerHubRow>(
    `SELECT money::text, memory_cap, memory_used, has_server,
            memory_level, power_level, speed_level, security_level,
            active_job_id, last_backup_at
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }

  const { rows: backupRows } = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM data_backups WHERE account_id = $1`,
    [accountId],
  );

  const accountantDiscount = row.active_job_id === "accountant";
  const clock = getGlobalClock();
  const levels = levelsFromRow(row);
  const stats = serverAxesStats(row.has_server, levels);

  return {
    hasServer: row.has_server,
    money: Number(row.money),
    memory: memoryStatusFromRow(row),
    levels,
    stats,
    axes: buildAxisTracks(row.has_server, levels, accountantDiscount),
    firstServerCost: FIRST_SERVER_COST,
    firstServerCostNow: purchasePrice(FIRST_SERVER_COST, accountantDiscount),
    backupCost: BACKUP_COST,
    backupCostNow: purchasePrice(BACKUP_COST, accountantDiscount),
    accountantDiscount,
    approxEasyHackHours: approxHackHours({
      hasServer: row.has_server,
      speedLevel: levels.speedLevel,
      securityLevel: levels.securityLevel,
    }),
    lastBackupAt: row.last_backup_at
      ? row.last_backup_at.toISOString()
      : null,
    backupCount: Number(backupRows[0]?.count ?? 0),
    gameDayUtc: clock.gameDayUtc,
  };
}

export async function buyFirstServer(
  accountId: string,
): Promise<{ paid: number; balanceAfter: number; memoryCap: number }> {
  return upgradeServerAxis(accountId, "memory");
}

export async function upgradeServerAxis(
  accountId: string,
  axis: ServerAxisId,
): Promise<{
  paid: number;
  balanceAfter: number;
  memoryCap: number;
  axis: ServerAxisId;
  levelAfter: number;
}> {
  await requireServerHub(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      money: string;
      has_server: boolean;
      memory_level: number;
      power_level: number;
      speed_level: number;
      security_level: number;
      active_job_id: string | null;
      police_lock_until: Date | null;
    }>(
      `SELECT money::text, has_server, memory_level, power_level, speed_level,
              security_level, active_job_id, police_lock_until
       FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    assertPoliceLockInactive(row.police_lock_until);

    if (axis !== "memory" && !row.has_server) {
      throw Object.assign(
        new Error(
          "Buy a server (Disk) before upgrading CPU / Bandwidth / Firewall",
        ),
        { statusCode: 400, code: "SERVER_REQUIRED" },
      );
    }

    const accountantDiscount = row.active_job_id === "accountant";
    let listPrice: number;
    let levelAfter: number;
    let nextCap: number | null = null;
    let setHasServer = false;

    if (axis === "memory") {
      listPrice = memoryUpgradeCost(row.memory_level);
      levelAfter = row.memory_level + 1;
      nextCap = memoryCapForLevel(levelAfter);
      if (!row.has_server) setHasServer = true;
    } else if (axis === "power") {
      listPrice = axisUpgradeCost(row.power_level, "power");
      levelAfter = row.power_level + 1;
    } else if (axis === "speed") {
      listPrice = axisUpgradeCost(row.speed_level, "speed");
      levelAfter = row.speed_level + 1;
    } else {
      listPrice = axisUpgradeCost(row.security_level, "security");
      levelAfter = row.security_level + 1;
    }

    const price = purchasePrice(listPrice, accountantDiscount);
    if (Number(row.money) < price) {
      throw Object.assign(new Error("Insufficient funds"), { statusCode: 400 });
    }

    const memo =
      axis === "memory" && setHasServer
        ? "Purchased first server"
        : `ServerHub ${axis} upgrade → L${levelAfter}`;

    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -price,
      setHasServer ? "server_purchase" : "server_upgrade",
      memo,
    );

    if (axis === "memory") {
      await client.query(
        `UPDATE player_state
         SET has_server = TRUE,
             memory_level = $2,
             memory_cap = $3,
             updated_at = now()
         WHERE account_id = $1`,
        [accountId, levelAfter, nextCap],
      );
    } else if (axis === "power") {
      await client.query(
        `UPDATE player_state
         SET power_level = $2, updated_at = now()
         WHERE account_id = $1`,
        [accountId, levelAfter],
      );
    } else if (axis === "speed") {
      await client.query(
        `UPDATE player_state
         SET speed_level = $2, updated_at = now()
         WHERE account_id = $1`,
        [accountId, levelAfter],
      );
    } else {
      await client.query(
        `UPDATE player_state
         SET security_level = $2, updated_at = now()
         WHERE account_id = $1`,
        [accountId, levelAfter],
      );
    }

    await client.query("COMMIT");
    return {
      paid: price,
      balanceAfter,
      memoryCap: nextCap ?? memoryCapForLevel(row.memory_level),
      axis,
      levelAfter,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function createBackup(
  accountId: string,
): Promise<{ paid: number; balanceAfter: number; memoryUsedSnapshot: number }> {
  await requireServerHub(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mem = await lockMemoryRow(client, accountId);
    assertMemoryNotFull(mem, "newBackup");

    const { rows } = await client.query<{
      money: string;
      active_job_id: string | null;
      memory_used: number;
      police_lock_until: Date | null;
    }>(
      `SELECT money::text, active_job_id, memory_used, police_lock_until
       FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    assertPoliceLockInactive(row.police_lock_until);

    const accountantDiscount = row.active_job_id === "accountant";
    const price = purchasePrice(BACKUP_COST, accountantDiscount);
    if (Number(row.money) < price) {
      throw Object.assign(new Error("Insufficient funds"), { statusCode: 400 });
    }

    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -price,
      "backup",
      "ServerHub Backup snapshot",
    );

    await client.query(
      `INSERT INTO data_backups (account_id, memory_used_snapshot, paid_price)
       VALUES ($1, $2, $3)`,
      [accountId, row.memory_used, price],
    );

    await markPacketsBackedUp(client, accountId);

    await client.query(
      `UPDATE player_state
       SET last_backup_at = now(), updated_at = now()
       WHERE account_id = $1`,
      [accountId],
    );

    await client.query("COMMIT");
    return {
      paid: price,
      balanceAfter,
      memoryUsedSnapshot: row.memory_used,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
