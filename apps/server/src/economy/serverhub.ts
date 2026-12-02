import {
  BACKUP_COST,
  FIRST_SERVER_COST,
  MEMORY_CAP_FIRST_SERVER,
  approxHackHours,
  purchasePrice,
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

export async function getServerHubStatus(
  accountId: string,
): Promise<ServerHubStatusResponse> {
  const installed = await isAppInstalled(accountId, "serverhub");
  if (!installed) {
    throw Object.assign(new Error("ServerHub is not installed — get it from Store"), {
      statusCode: 403,
    });
  }

  const { rows } = await pool.query<{
    money: string;
    memory_cap: number;
    memory_used: number;
    has_server: boolean;
    active_job_id: string | null;
    last_backup_at: Date | null;
  }>(
    `SELECT money::text, memory_cap, memory_used, has_server, active_job_id,
            last_backup_at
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

  return {
    hasServer: row.has_server,
    money: Number(row.money),
    memory: memoryStatusFromRow(row),
    firstServerCost: FIRST_SERVER_COST,
    firstServerCostNow: purchasePrice(FIRST_SERVER_COST, accountantDiscount),
    backupCost: BACKUP_COST,
    backupCostNow: purchasePrice(BACKUP_COST, accountantDiscount),
    accountantDiscount,
    approxEasyHackHours: approxHackHours(row.has_server),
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
  const installed = await isAppInstalled(accountId, "serverhub");
  if (!installed) {
    throw Object.assign(new Error("ServerHub is not installed — get it from Store"), {
      statusCode: 403,
    });
  }

  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      money: string;
      has_server: boolean;
      active_job_id: string | null;
      police_lock_until: Date | null;
    }>(
      `SELECT money::text, has_server, active_job_id, police_lock_until
       FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    if (row.has_server) {
      throw Object.assign(new Error("First server already purchased"), {
        statusCode: 409,
      });
    }
    assertPoliceLockInactive(row.police_lock_until);

    const accountantDiscount = row.active_job_id === "accountant";
    const price = purchasePrice(FIRST_SERVER_COST, accountantDiscount);
    if (Number(row.money) < price) {
      throw Object.assign(new Error("Insufficient funds"), { statusCode: 400 });
    }

    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -price,
      "server_purchase",
      "Purchased first server",
    );

    await client.query(
      `UPDATE player_state
       SET has_server = TRUE,
           memory_cap = $2,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, MEMORY_CAP_FIRST_SERVER],
    );

    await client.query("COMMIT");
    return { paid: price, balanceAfter, memoryCap: MEMORY_CAP_FIRST_SERVER };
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
  const installed = await isAppInstalled(accountId, "serverhub");
  if (!installed) {
    throw Object.assign(new Error("ServerHub is not installed — get it from Store"), {
      statusCode: 403,
    });
  }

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
