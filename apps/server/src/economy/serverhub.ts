import {
  BACKUP_COST,
  FIRST_SERVER_COST,
  SERVER_AXIS_BLURBS,
  SERVER_AXIS_LABELS,
  STEAL_LOOT_MAX_LEVEL,
  approxHackHours,
  axisUpgradeCost,
  lootAxisDisplayValue,
  memoryCapForLevel,
  memoryUpgradeCost,
  purchasePrice,
  serverAxesStats,
  serverDailyUpkeep,
  stealLootUpgradeCost,
  serverComponentForAxisUpgrade,
  serverComponentLabel,
  type ServerAxisId,
  type ServerAxisTrackView,
  type ServerAxesLevels,
  type ServerHubStatusResponse,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { endNewbieShieldForServerLevels } from "../h4ck/newbie.js";
import { addGameDays } from "./salary.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyBigInt, moneyLessThan } from "./moneySafe.js";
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
import {
  consumeUpgradeComponent,
  countFreeComponents,
} from "./inventoryItems.js";

interface ServerHubRow {
  money: string;
  memory_cap: number;
  memory_used: number;
  has_server: boolean;
  memory_level: number;
  power_level: number;
  speed_level: number;
  security_level: number;
  loot_level: number;
  active_job_id: string | null;
  last_backup_at: Date | null;
}

function levelsFromRow(row: {
  memory_level: number;
  power_level: number;
  speed_level: number;
  security_level: number;
  loot_level: number;
}): ServerAxesLevels {
  return {
    memoryLevel: row.memory_level,
    powerLevel: row.power_level,
    speedLevel: row.speed_level,
    securityLevel: row.security_level,
    lootLevel: row.loot_level,
  };
}

function buildAxisTracks(
  hasServer: boolean,
  levels: ServerAxesLevels,
  accountantDiscount: boolean,
  /** Stored Disk cap (gates); may differ from formula until next Disk upgrade. */
  storedMemoryCap: number,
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
  const lootNext = hasServer
    ? stealLootUpgradeCost(levels.lootLevel)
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
      value: storedMemoryCap,
      nextCost: memoryNext,
      blurb: SERVER_AXIS_BLURBS.memory,
    },
    {
      id: "power",
      label: SERVER_AXIS_LABELS.power,
      level: levels.powerLevel,
      value: stats.power,
      nextCost: powerNext,
      blurb: SERVER_AXIS_BLURBS.power,
    },
    {
      id: "speed",
      label: SERVER_AXIS_LABELS.speed,
      level: levels.speedLevel,
      value: stats.speed,
      nextCost: speedNext,
      blurb: SERVER_AXIS_BLURBS.speed,
    },
    {
      id: "security",
      label: SERVER_AXIS_LABELS.security,
      level: levels.securityLevel,
      value: stats.security,
      nextCost: securityNext,
      blurb: SERVER_AXIS_BLURBS.security,
    },
    {
      id: "loot",
      label: SERVER_AXIS_LABELS.loot,
      level: levels.lootLevel,
      value: levels.lootLevel,
      nextCost: lootNext,
      blurb: `${SERVER_AXIS_BLURBS.loot} Now ${lootAxisDisplayValue(levels.lootLevel)} data per steal.`,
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

async function enrichAxisComponents(
  accountId: string,
  axes: ServerAxisTrackView[],
): Promise<ServerAxisTrackView[]> {
  const client = await pool.connect();
  try {
    const out: ServerAxisTrackView[] = [];
    for (const axis of axes) {
      const need = serverComponentForAxisUpgrade(axis.id, axis.level);
      if (!need) {
        out.push({
          ...axis,
          nextComponentKind: null,
          nextComponentLevel: null,
          nextComponentName: null,
          nextComponentOwned: 0,
        });
        continue;
      }
      const owned = await countFreeComponents(
        client,
        accountId,
        need.kind,
        need.level,
      );
      out.push({
        ...axis,
        nextComponentKind: need.kind,
        nextComponentLevel: need.level,
        nextComponentName: serverComponentLabel(need.kind, need.level),
        nextComponentOwned: owned,
      });
    }
    return out;
  } finally {
    client.release();
  }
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
            loot_level, active_job_id, last_backup_at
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
    axes: await enrichAxisComponents(
      accountId,
      buildAxisTracks(
        row.has_server,
        levels,
        accountantDiscount,
        row.memory_cap,
      ),
    ),
    firstServerCost: FIRST_SERVER_COST,
    firstServerCostNow: purchasePrice(FIRST_SERVER_COST, accountantDiscount),
    backupCost: BACKUP_COST,
    // First Backup is free (Gambero unlock); later snapshots use BACKUP_COST.
    backupCostNow:
      Number(backupRows[0]?.count ?? 0) === 0
        ? 0
        : purchasePrice(BACKUP_COST, accountantDiscount),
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
      memory_used: number;
      power_level: number;
      speed_level: number;
      security_level: number;
      loot_level: number;
      active_job_id: string | null;
      police_lock_until: Date | null;
    }>(
      `SELECT money::text, has_server, memory_level, memory_used, power_level,
              speed_level, security_level, loot_level, active_job_id,
              police_lock_until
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
          "Buy a server (Disk) before upgrading CPU / Bandwidth / Firewall / Data Yield",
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
      // Never shrink below used space (legacy ×10 caps may exceed the new ×5 curve).
      nextCap = Math.max(memoryCapForLevel(levelAfter), row.memory_used);
      if (!row.has_server) setHasServer = true;
    } else if (axis === "power") {
      listPrice = axisUpgradeCost(row.power_level, "power");
      levelAfter = row.power_level + 1;
    } else if (axis === "speed") {
      listPrice = axisUpgradeCost(row.speed_level, "speed");
      levelAfter = row.speed_level + 1;
    } else if (axis === "loot") {
      if (row.loot_level >= STEAL_LOOT_MAX_LEVEL) {
        throw Object.assign(
          new Error(`Data Yield is already at max level ${STEAL_LOOT_MAX_LEVEL}`),
          { statusCode: 400, code: "LOOT_MAX" },
        );
      }
      const lootPrice = stealLootUpgradeCost(row.loot_level);
      if (lootPrice == null) {
        throw Object.assign(
          new Error(`Data Yield is already at max level ${STEAL_LOOT_MAX_LEVEL}`),
          { statusCode: 400, code: "LOOT_MAX" },
        );
      }
      listPrice = lootPrice;
      levelAfter = row.loot_level + 1;
    } else {
      listPrice = axisUpgradeCost(row.security_level, "security");
      levelAfter = row.security_level + 1;
    }

    const { syndicateDiscountFor } = await import("./syndicateUpgrades.js");
    const hubSyn = await syndicateDiscountFor(accountId, "hub_subsidy", client);
    const price = purchasePrice(listPrice, accountantDiscount, hubSyn);
    if (moneyLessThan(row.money, price)) {
      throw Object.assign(new Error("Insufficient funds"), { statusCode: 400 });
    }

    const memo =
      axis === "memory" && setHasServer
        ? "Purchased first server"
        : `ServerHub ${axis} upgrade → L${levelAfter}`;

    const currentLevel =
      axis === "memory"
        ? row.memory_level
        : axis === "power"
          ? row.power_level
          : axis === "speed"
            ? row.speed_level
            : axis === "loot"
              ? row.loot_level
              : row.security_level;
    const need = serverComponentForAxisUpgrade(axis, currentLevel);
    if (need) {
      await consumeUpgradeComponent(client, accountId, need.kind, need.level);
    }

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
    } else if (axis === "loot") {
      await client.query(
        `UPDATE player_state
         SET loot_level = $2, updated_at = now()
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

    await endNewbieShieldForServerLevels(
      accountId,
      {
        memoryLevel: row.memory_level,
        powerLevel: row.power_level,
        speedLevel: row.speed_level,
        securityLevel: row.security_level,
        lootLevel: row.loot_level,
        [`${axis}Level`]: levelAfter,
      },
      client,
    );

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

    const { rows: priorBackups } = await client.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM data_backups WHERE account_id = $1`,
      [accountId],
    );
    const isFirstBackup = (priorBackups[0]?.n ?? 0) === 0;
    const accountantDiscount = row.active_job_id === "accountant";
    const { syndicateDiscountFor } = await import("./syndicateUpgrades.js");
    const backupSyn = await syndicateDiscountFor(
      accountId,
      "backup_pool",
      client,
    );
    const price = isFirstBackup
      ? 0
      : purchasePrice(BACKUP_COST, accountantDiscount, backupSyn);
    if (price > 0 && moneyLessThan(row.money, price)) {
      throw Object.assign(new Error("Insufficient funds"), { statusCode: 400 });
    }

    let balanceAfter = Number(row.money);
    if (price > 0) {
      const delta = await applyMoneyDelta(
        client,
        accountId,
        -price,
        "backup",
        "ServerHub Backup snapshot",
      );
      balanceAfter = delta.balanceAfter;
    }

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

const SERVER_UPKEEP_WORLD_KEY = "server_upkeep_last_settled_game_day";

/**
 * Midnight ServerHub upkeep: floor(45 × 1.2^avgCombatLevel) for each
 * account with a server. Partial charge if wallet is short. Idempotent.
 */
export async function runMidnightServerUpkeep(
  now: Date = new Date(),
): Promise<{ settledDay: string | null; charged: number }> {
  const clock = getGlobalClock(now);
  const endedDay = addGameDays(clock.gameDayUtc, -1);

  const client = await pool.connect();
  let charged = 0;
  try {
    await client.query("BEGIN");
    const { rows: worldRows } = await client.query<{ value: string }>(
      `SELECT value FROM world_state WHERE key = $1 FOR UPDATE`,
      [SERVER_UPKEEP_WORLD_KEY],
    );
    const lastSettled = worldRows[0]?.value ?? null;
    if (lastSettled && lastSettled >= endedDay) {
      await client.query("COMMIT");
      return { settledDay: null, charged: 0 };
    }

    let cursor = lastSettled ? addGameDays(lastSettled, 1) : endedDay;
    while (cursor <= endedDay) {
      charged += await settleServerUpkeepDay(client, cursor);
      cursor = addGameDays(cursor, 1);
    }

    await client.query(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()`,
      [SERVER_UPKEEP_WORLD_KEY, endedDay],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return { settledDay: endedDay, charged };
}

async function settleServerUpkeepDay(
  client: PoolClient,
  gameDay: string,
): Promise<number> {
  const { rows } = await client.query<{
    account_id: string;
    money: string;
    power_level: number;
    speed_level: number;
    security_level: number;
  }>(
    `SELECT account_id, money::text, power_level, speed_level, security_level
     FROM player_state
     WHERE has_server = TRUE
     FOR UPDATE`,
  );

  let n = 0;
  for (const row of rows) {
    const due = serverDailyUpkeep({
      powerLevel: row.power_level,
      speedLevel: row.speed_level,
      securityLevel: row.security_level,
    });
    if (due <= 0) continue;
    const walletBig = moneyBigInt(row.money);
    const dueBig = BigInt(due);
    const chargeBig = walletBig < dueBig ? walletBig : dueBig;
    if (chargeBig <= 0n) continue;
    // `due` is a small daily upkeep, so charge fits Number safely.
    const charge = Number(chargeBig);
    await applyMoneyDelta(
      client,
      row.account_id,
      -charge,
      "server_upkeep",
      `ServerHub upkeep ${gameDay}`,
    );
    n += 1;
  }
  return n;
}
