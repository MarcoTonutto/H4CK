import type { PoolClient } from "pg";
import { type CompanyCashLedgerKind } from "@h4ck/shared";
import { pool } from "../db/pool.js";

export async function hasAccountantDiscount(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ active_job_id: string | null }>(
    `SELECT active_job_id FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.active_job_id === "accountant";
}

/**
 * Company treasury delta. Negative cash is allowed (seat management and
 * other forced charges; continuous red triggers auto-close). Salaries use
 * all-or-nothing and only debit when cash covers the full payroll.
 * `allowNegative` is kept for callers but ignored: red cash is a
 * first-class company state.
 */
export async function applyCompanyCashDelta(
  client: PoolClient,
  companyId: string,
  amount: number,
  kind: CompanyCashLedgerKind | string,
  memo: string,
  gameDay: string | null = null,
  _opts: { allowNegative?: boolean } = {},
): Promise<{ balanceAfter: number }> {
  if (!Number.isInteger(amount) || amount === 0) {
    throw new Error("Company cash delta must be a non-zero integer");
  }

  const { rows } = await client.query<{ cash: string }>(
    `UPDATE player_companies
     SET cash = cash + $2,
         updated_at = now()
     WHERE id = $1
     RETURNING cash::text`,
    [companyId, amount],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Company missing"), { statusCode: 500 });
  }
  const cashText = row.cash;

  await client.query(
    `INSERT INTO company_cash_ledger
       (company_id, amount, balance_after, kind, memo, game_day)
     VALUES ($1, $2, $3::bigint, $4, $5, $6::date)`,
    [companyId, amount, cashText, kind, memo, gameDay],
  );
  return { balanceAfter: Number(cashText) };
}

/**
 * Pay a Stock&Tonic sale to the bank out of company cash. All-or-nothing:
 * returns null and changes nothing when cash does not cover the amount.
 */
export async function spendCompanyCashForBuyback(
  client: PoolClient,
  companyId: string,
  amount: number,
  memo: string,
  gameDay: string | null = null,
): Promise<{ balanceAfter: number } | null> {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("Buyback spend must be a positive integer");
  }
  const { rows } = await client.query<{ cash: string }>(
    `UPDATE player_companies
     SET cash = cash - $2,
         updated_at = now()
     WHERE id = $1 AND cash >= $2
     RETURNING cash::text`,
    [companyId, amount],
  );
  const row = rows[0];
  if (!row) return null;
  await client.query(
    `INSERT INTO company_cash_ledger
       (company_id, amount, balance_after, kind, memo, game_day)
     VALUES ($1, $2, $3::bigint, 'stock_buyback', $4, $5::date)`,
    [companyId, -amount, row.cash, memo, gameDay],
  );
  return { balanceAfter: Number(row.cash) };
}
