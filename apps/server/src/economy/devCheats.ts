/**
 * DEV-only economy helpers. Callers must gate with config.devCheats /
 * computeDevCheatsEnabled — this module still re-checks before mutating.
 */
import { DEV_MONEY_GRANT } from "@h4ck/shared";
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
 * Explicit DEV grant: credit a fixed amount (`DEV_MONEY_GRANT`) once.
 * No auto floor — callers decide how many times to click.
 */
export async function grantDevMoney(
  accountId: string,
  amount: number = DEV_MONEY_GRANT,
): Promise<{ money: number; granted: number }> {
  assertDevCheatsEnabled();
  if (!Number.isFinite(amount) || amount <= 0) {
    throw Object.assign(new Error("Invalid grant amount"), {
      statusCode: 400,
    });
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
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      amount,
      "dev_cheat",
      `DEV grant +${amount}`,
    );
    await client.query("COMMIT");
    return { money: balanceAfter, granted: amount };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
