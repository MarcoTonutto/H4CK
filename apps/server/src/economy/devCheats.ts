/**
 * DEV-only economy helpers. Callers must gate with config.devCheats /
 * computeDevCheatsEnabled — this module still re-checks before mutating.
 */
import { DEV_MONEY_FLOOR } from "@h4ck/shared";
import { config } from "../config.js";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "./ledger.js";

export function assertDevCheatsEnabled(): void {
  if (!config.devCheats) {
    throw Object.assign(new Error("Not found"), {
      statusCode: 404,
      code: "DEV_CHEATS_OFF",
    });
  }
}

/**
 * If balance is below the DEV floor, credit the difference (ledger kind
 * `dev_cheat`). No-op when cheats are off or already at/above floor.
 */
export async function ensureDevMoneyFloor(
  accountId: string,
  floor: number = DEV_MONEY_FLOOR,
): Promise<{ money: number; toppedUp: number }> {
  if (!config.devCheats) {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    return { money: Number(rows[0]?.money ?? 0), toppedUp: 0 };
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state
       WHERE account_id = $1
       FOR UPDATE`,
      [accountId],
    );
    if (!rows[0]) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    const current = Number(rows[0].money);
    if (current >= floor) {
      await client.query("COMMIT");
      return { money: current, toppedUp: 0 };
    }
    const delta = floor - current;
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      delta,
      "dev_cheat",
      `DEV floor top-up → ${floor}`,
    );
    await client.query("COMMIT");
    return { money: balanceAfter, toppedUp: delta };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Explicit refill to the DEV floor (MoneyBank button). Always brings
 * balance up to floor when below; no-op if already ≥ floor.
 */
export async function grantDevMoneyFloor(
  accountId: string,
  floor: number = DEV_MONEY_FLOOR,
): Promise<{ money: number; toppedUp: number }> {
  assertDevCheatsEnabled();
  return ensureDevMoneyFloor(accountId, floor);
}
