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
 * Move free cash into the locked Stock&Tonic buyback reserve at IPO.
 * Reserve cannot fund salaries or dividends.
 */
export async function lockBuybackReserveFromCash(
  client: PoolClient,
  companyId: string,
  amount: number,
  gameDay: string | null = null,
): Promise<{ cashAfter: number; reserveAfter: number }> {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("Buyback reserve lock must be a positive integer");
  }
  const { rows } = await client.query<{ cash: string; reserve: string }>(
    `UPDATE player_companies
     SET cash = cash - $2,
         stock_buyback_reserve = stock_buyback_reserve + $2,
         updated_at = now()
     WHERE id = $1 AND cash >= $2
     RETURNING cash::text, stock_buyback_reserve::text AS reserve`,
    [companyId, amount],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(
      new Error("Insufficient free cash to lock buyback reserve"),
      { statusCode: 400 },
    );
  }
  await client.query(
    `INSERT INTO company_cash_ledger
       (company_id, amount, balance_after, kind, memo, game_day)
     VALUES ($1, $2, $3::bigint, 'stock_buyback_reserve_lock', $4, $5::date)`,
    [
      companyId,
      -amount,
      row.cash,
      `Lock ${amount} into Stock&Tonic buyback reserve`,
      gameDay,
    ],
  );
  return { cashAfter: Number(row.cash), reserveAfter: Number(row.reserve) };
}

/**
 * Spend from locked buyback reserve (player→bank sell). Does not touch free cash.
 * All-or-nothing: refuses if reserve < amount.
 */
export async function spendBuybackReserve(
  client: PoolClient,
  companyId: string,
  amount: number,
  memo: string,
  gameDay: string | null = null,
): Promise<{ reserveAfter: number; cash: number }> {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("Buyback reserve spend must be a positive integer");
  }
  const { rows } = await client.query<{ cash: string; reserve: string }>(
    `UPDATE player_companies
     SET stock_buyback_reserve = stock_buyback_reserve - $2,
         updated_at = now()
     WHERE id = $1 AND stock_buyback_reserve >= $2
     RETURNING cash::text, stock_buyback_reserve::text AS reserve`,
    [companyId, amount],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(
      new Error(
        "Bank buyback reserve cannot cover this sale right now. Try a smaller quantity later.",
      ),
      { statusCode: 400 },
    );
  }
  await client.query(
    `INSERT INTO company_cash_ledger
       (company_id, amount, balance_after, kind, memo, game_day)
     VALUES ($1, $2, $3::bigint, 'stock_buyback', $4, $5::date)`,
    [companyId, -amount, row.cash, memo, gameDay],
  );
  return { reserveAfter: Number(row.reserve), cash: Number(row.cash) };
}

/**
 * Release remaining buyback reserve into free cash (delisting residual pool).
 */
export async function releaseBuybackReserveToCash(
  client: PoolClient,
  companyId: string,
  gameDay: string | null = null,
): Promise<{ cashAfter: number; released: number }> {
  const { rows: before } = await client.query<{ reserve: string }>(
    `SELECT stock_buyback_reserve::text AS reserve
     FROM player_companies WHERE id = $1 FOR UPDATE`,
    [companyId],
  );
  const released = Number(before[0]?.reserve ?? 0);
  if (released <= 0) {
    const { rows: cashRows } = await client.query<{ cash: string }>(
      `SELECT cash::text FROM player_companies WHERE id = $1`,
      [companyId],
    );
    return { cashAfter: Number(cashRows[0]?.cash ?? 0), released: 0 };
  }
  const { rows } = await client.query<{ cash: string }>(
    `UPDATE player_companies
     SET cash = cash + stock_buyback_reserve,
         stock_buyback_reserve = 0,
         updated_at = now()
     WHERE id = $1
     RETURNING cash::text`,
    [companyId],
  );
  const cashAfter = Number(rows[0]?.cash ?? 0);
  await client.query(
    `INSERT INTO company_cash_ledger
       (company_id, amount, balance_after, kind, memo, game_day)
     VALUES ($1, $2, $3::bigint, 'stock_buyback_reserve_release', $4, $5::date)`,
    [
      companyId,
      released,
      cashAfter,
      `Release buyback reserve into residual cash`,
      gameDay,
    ],
  );
  return { cashAfter, released };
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
