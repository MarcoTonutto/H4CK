/**
 * Dead Drop Donut status + permanent upgrade purchases.
 * Levels live on player_state and stay after uninstall.
 */
import {
  DEAD_DROP_DONUT_LEVEL_COSTS,
  DEAD_DROP_DONUT_MAX_LEVEL,
  DEAD_DROP_DONUT_PERMANENCE_NOTE,
  DEAD_DROP_DONUT_PRICE,
  DEAD_DROP_DONUT_REDUCTION_PER_LEVEL,
  DEAD_DROP_DONUT_UPGRADE_NAMES,
  TRACKING_AFTER_POLICE,
  TRACKING_DECAY_MS,
  buildDeadDropDonutUpgradeViews,
  deadDropDonutNextCost,
  isDeadDropDonutUpgradeId,
  type DeadDropDonutLevels,
  type DeadDropDonutStatusResponse,
  type DeadDropDonutUpgradeId,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyLessThan } from "./moneySafe.js";
import { isAppInstalled } from "./store.js";
import { applyTrackingDecay } from "./police.js";

const UPGRADE_COLUMN: Record<DeadDropDonutUpgradeId, string> = {
  quiet_keys: "dead_drop_quiet_keys_level",
  bot_blanket: "dead_drop_bot_blanket_level",
  quick_cool: "dead_drop_quick_cool_level",
  soft_restart: "dead_drop_soft_restart_level",
};

interface LevelRow {
  money: string;
  dead_drop_quiet_keys_level: number;
  dead_drop_bot_blanket_level: number;
  dead_drop_quick_cool_level: number;
  dead_drop_soft_restart_level: number;
}

export function levelsFromRow(row: {
  dead_drop_quiet_keys_level?: number | null;
  dead_drop_bot_blanket_level?: number | null;
  dead_drop_quick_cool_level?: number | null;
  dead_drop_soft_restart_level?: number | null;
}): DeadDropDonutLevels {
  return {
    quietKeys: row.dead_drop_quiet_keys_level ?? 0,
    botBlanket: row.dead_drop_bot_blanket_level ?? 0,
    quickCool: row.dead_drop_quick_cool_level ?? 0,
    softRestart: row.dead_drop_soft_restart_level ?? 0,
  };
}

export async function loadDeadDropDonutLevels(
  accountId: string,
): Promise<DeadDropDonutLevels> {
  const { rows } = await pool.query<{
    dead_drop_quiet_keys_level: number;
    dead_drop_bot_blanket_level: number;
    dead_drop_quick_cool_level: number;
    dead_drop_soft_restart_level: number;
  }>(
    `SELECT dead_drop_quiet_keys_level, dead_drop_bot_blanket_level,
            dead_drop_quick_cool_level, dead_drop_soft_restart_level
     FROM player_state
     WHERE account_id = $1`,
    [accountId],
  );
  return levelsFromRow(rows[0] ?? {});
}

function buildStatus(
  installed: boolean,
  money: number,
  tracking: number,
  levels: DeadDropDonutLevels,
): DeadDropDonutStatusResponse {
  return {
    installed,
    money,
    tracking,
    levels,
    upgrades: buildDeadDropDonutUpgradeViews(levels),
    permanenceNote: DEAD_DROP_DONUT_PERMANENCE_NOTE,
    constants: {
      price: DEAD_DROP_DONUT_PRICE,
      maxLevel: DEAD_DROP_DONUT_MAX_LEVEL,
      reductionPerLevel: DEAD_DROP_DONUT_REDUCTION_PER_LEVEL,
      levelCosts: DEAD_DROP_DONUT_LEVEL_COSTS,
      decayBaseMs: TRACKING_DECAY_MS,
      trackingAfterPoliceBase: TRACKING_AFTER_POLICE,
    },
  };
}

export async function getDeadDropDonutStatus(
  accountId: string,
): Promise<DeadDropDonutStatusResponse> {
  const installed = await isAppInstalled(accountId, "deaddropdonut");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tracking = await applyTrackingDecay(client, accountId);
    const { rows } = await client.query<LevelRow>(
      `SELECT money::text,
              dead_drop_quiet_keys_level,
              dead_drop_bot_blanket_level,
              dead_drop_quick_cool_level,
              dead_drop_soft_restart_level
       FROM player_state
       WHERE account_id = $1`,
      [accountId],
    );
    await client.query("COMMIT");
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    return buildStatus(
      installed,
      Number(row.money),
      tracking,
      levelsFromRow(row),
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Buy one level of a Dead Drop Donut upgrade line.
 * Requires the app installed. Atomic: FOR UPDATE + balance check + single
 * level increment in one transaction (same pattern as Parallel Threads).
 */
export async function buyDeadDropDonutUpgrade(
  accountId: string,
  upgradeId: string,
): Promise<DeadDropDonutStatusResponse & { ok: true; paid: number }> {
  if (!isDeadDropDonutUpgradeId(upgradeId)) {
    throw Object.assign(new Error("Unknown upgrade"), {
      statusCode: 400,
      code: "DEAD_DROP_UNKNOWN_UPGRADE",
    });
  }

  const installed = await isAppInstalled(accountId, "deaddropdonut");
  if (!installed) {
    throw Object.assign(
      new Error("Dead Drop Donut is not installed. Get it from Store"),
      { statusCode: 403, code: "DEAD_DROP_NOT_INSTALLED" },
    );
  }

  const column = UPGRADE_COLUMN[upgradeId];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<LevelRow>(
      `SELECT money::text,
              dead_drop_quiet_keys_level,
              dead_drop_bot_blanket_level,
              dead_drop_quick_cool_level,
              dead_drop_soft_restart_level
       FROM player_state
       WHERE account_id = $1
       FOR UPDATE`,
      [accountId],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    const levels = levelsFromRow(row);
    const current =
      upgradeId === "quiet_keys"
        ? levels.quietKeys
        : upgradeId === "bot_blanket"
          ? levels.botBlanket
          : upgradeId === "quick_cool"
            ? levels.quickCool
            : levels.softRestart;
    const listCost = deadDropDonutNextCost(current);
    if (listCost == null) {
      throw Object.assign(
        new Error(`${DEAD_DROP_DONUT_UPGRADE_NAMES[upgradeId]} is already maxed`),
        { statusCode: 400, code: "DEAD_DROP_MAX_LEVEL" },
      );
    }
    const { purchasePrice } = await import("@h4ck/shared");
    const { syndicateDiscountFor } = await import("./syndicateUpgrades.js");
    const donutSyn = await syndicateDiscountFor(
      accountId,
      "donut_rebate",
      client,
    );
    const cost = purchasePrice(listCost, false, donutSyn);
    if (moneyLessThan(row.money, cost)) {
      throw Object.assign(new Error("Not enough money"), {
        statusCode: 400,
        code: "INSUFFICIENT_FUNDS",
      });
    }
    await applyMoneyDelta(
      client,
      accountId,
      -cost,
      "dead_drop_donut_upgrade",
      `Dead Drop Donut ${DEAD_DROP_DONUT_UPGRADE_NAMES[upgradeId]} level ${current + 1}`,
    );
    // Idempotent at a given level: only one row can advance past `current`
    // while holding FOR UPDATE; a second concurrent buy sees the new level.
    const { rowCount } = await client.query(
      `UPDATE player_state
       SET ${column} = ${column} + 1,
           updated_at = now()
       WHERE account_id = $1
         AND ${column} = $2
         AND ${column} < $3`,
      [accountId, current, DEAD_DROP_DONUT_MAX_LEVEL],
    );
    if ((rowCount ?? 0) !== 1) {
      throw Object.assign(
        new Error("Upgrade already applied or at maximum"),
        { statusCode: 409, code: "DEAD_DROP_IDEMPOTENT" },
      );
    }
    const tracking = await applyTrackingDecay(client, accountId);
    const { rows: afterRows } = await client.query<LevelRow>(
      `SELECT money::text,
              dead_drop_quiet_keys_level,
              dead_drop_bot_blanket_level,
              dead_drop_quick_cool_level,
              dead_drop_soft_restart_level
       FROM player_state
       WHERE account_id = $1`,
      [accountId],
    );
    await client.query("COMMIT");
    const after = afterRows[0]!;
    return {
      ok: true,
      paid: cost,
      ...buildStatus(
        true,
        Number(after.money),
        tracking,
        levelsFromRow(after),
      ),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
