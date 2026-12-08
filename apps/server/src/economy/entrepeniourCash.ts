import type { PoolClient } from "pg";
import {
  COMPANY_SALARY_REVENUE_LOOKBACK_DAYS,
  maxDailySalaryFromLookbackIncome,
  type CompanyCashLedgerKind,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";

export async function hasAccountantDiscount(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ active_job_id: string | null }>(
    `SELECT active_job_id FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.active_job_id === "accountant";
}

/**
 * Company treasury delta. Negative cash is allowed (salaries always pay;
 * continuous red triggers auto-close). `allowNegative` is kept for callers
 * but ignored: red cash is a first-class company state.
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
 * Σ `kind=income` ledger amounts with game_day in the inclusive lookback
 * ending on `asOfGameDay` (default window: 30 game days).
 */
export async function sumCompanyGrossIncomeLookback(
  companyId: string,
  asOfGameDay: string,
  client: PoolClient | typeof pool = pool,
): Promise<number> {
  const { rows } = await client.query<{ total: string }>(
    `SELECT COALESCE(SUM(amount), 0)::text AS total
     FROM company_cash_ledger
     WHERE company_id = $1
       AND kind = 'income'
       AND game_day IS NOT NULL
       AND game_day >= ($2::date - ($3::int - 1))
       AND game_day <= $2::date`,
    [companyId, asOfGameDay, COMPANY_SALARY_REVENUE_LOOKBACK_DAYS],
  );
  return Number(rows[0]?.total ?? 0);
}

export async function companyMaxDailySalaryPerPerson(
  companyId: string,
  asOfGameDay: string,
  client: PoolClient | typeof pool = pool,
): Promise<{ maxDailySalary: number; lookbackIncomeTotal: number }> {
  const lookbackIncomeTotal = await sumCompanyGrossIncomeLookback(
    companyId,
    asOfGameDay,
    client,
  );
  return {
    maxDailySalary: maxDailySalaryFromLookbackIncome(lookbackIncomeTotal),
    lookbackIncomeTotal,
  };
}
