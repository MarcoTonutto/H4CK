import type { PoolClient } from "pg";
import { query } from "../db/pool.js";
import { moneyIsNegative } from "./moneySafe.js";

export interface LedgerRow {
  id: string;
  amount: string;
  balance_after: string;
  kind: string;
  memo: string;
  created_at: Date;
}

/**
 * Credit (or debit with negative amount) money and append a ledger row.
 * Must run inside a transaction when composing with other writes.
 */
export async function applyMoneyDelta(
  client: PoolClient,
  accountId: string,
  amount: number,
  kind: string,
  memo: string,
): Promise<{ balanceAfter: number }> {
  if (!Number.isInteger(amount) || amount === 0) {
    throw new Error("Money delta must be a non-zero integer");
  }

  const { rows } = await client.query<{ money: string }>(
    `UPDATE player_state
     SET money = money + $2,
         updated_at = now()
     WHERE account_id = $1
     RETURNING money::text AS money`,
    [accountId, amount],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }

  const moneyText = row.money;
  if (moneyIsNegative(moneyText)) {
    throw Object.assign(new Error("Insufficient funds"), { statusCode: 400 });
  }

  await client.query(
    `INSERT INTO money_ledger (account_id, amount, balance_after, kind, memo)
     VALUES ($1, $2, $3::bigint, $4, $5)`,
    [accountId, amount, moneyText, kind, memo],
  );

  return { balanceAfter: Number(moneyText) };
}

export async function listLedger(
  accountId: string,
  limit = 50,
): Promise<LedgerRow[]> {
  const capped = Math.min(Math.max(limit, 1), 100);
  const { rows } = await query<LedgerRow>(
    `SELECT id, amount, balance_after, kind, memo, created_at
     FROM money_ledger
     WHERE account_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [accountId, capped],
  );
  return rows;
}
