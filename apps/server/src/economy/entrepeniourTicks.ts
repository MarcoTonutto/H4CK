import {
  COMPANY_NEGATIVE_CLOSE_DAYS,
  COMPANY_NEGATIVE_WARNING_DAYS,
  applyEmployeeMissedDays,
  applyEmployeeProductivityDay,
  isIndustrySectorId,
  isWorldNationId,
  blockServicesIncomeMultiplier,
  sabotageIncomeMultiplier,
  seatDailyGrossIncome,
  seatDailyManagementTotal,
  stateWorldTargetId,
  sumEmployeeProductivity,
  type IndustrySectorId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import {
  listAllActiveTemporaryEffectsGrouped,
  temporaryEffectSubjectKey,
} from "../h4ck/temporaryEffects.js";
import {
  notifyCompanyCashNegative,
  notifyCompanyCashNegativeWarning,
  notifyCompanyIncomeReduced,
} from "../notifications/service.js";
import { applyMoneyDelta } from "./ledger.js";
import { getLiveNationMod } from "./nationPrefs.js";
import { autoCloseCompanyInTransaction } from "./entrepeniourActions.js";
import { applyCompanyCashDelta } from "./entrepeniourCash.js";
import { maybePayAutomaticDividend } from "./stockAndTonicDividends.js";
import { applyStockMidnightForCompany } from "./stockAndTonicPrice.js";

/**
 * Tick employee productivity for this account on login / attendance.
 * Catch up missed days then apply today's login gain (idempotent per game day).
 */
export async function tickEmployeeProductivityOnLogin(
  accountId: string,
  now: Date = new Date(),
): Promise<void> {
  const today = getGlobalClock(now).gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      company_id: string;
      productivity: number;
      last_prod_game_day: string | null;
      absence_days: number;
    }>(
      `SELECT company_id, productivity, last_prod_game_day::text, absence_days
       FROM company_employees
       WHERE account_id = $1
       FOR UPDATE`,
      [accountId],
    );

    for (const row of rows) {
      let prod = row.productivity;
      let last = row.last_prod_game_day;

      if (last && last >= today) {
        continue;
      }

      if (last) {
        const missed = daysBetween(last, today) - 1;
        if (missed > 0) {
          prod = applyEmployeeMissedDays(prod, missed);
        }
      }

      prod = applyEmployeeProductivityDay(prod, true);
      await client.query(
        `UPDATE company_employees
         SET productivity = $3,
             last_prod_game_day = $4::date,
             absence_days = 0,
             updated_at = now()
         WHERE company_id = $1 AND account_id = $2`,
        [row.company_id, accountId, prod, today],
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Midnight catch-up: apply miss day for employees who did not log in
 * on the game day that just ended.
 */
function addGameDays(gameDay: string, days: number): string {
  const [ys, ms, ds] = gameDay.split("-");
  const dt = new Date(Date.UTC(Number(ys), Number(ms) - 1, Number(ds)));
  dt.setUTCDate(dt.getUTCDate() + days);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function runMidnightEmployeeProductivity(
  now: Date = new Date(),
): Promise<{ settledDay: string | null; updated: number }> {
  const clock = getGlobalClock(now);
  const endedDay = addGameDays(clock.gameDayUtc, -1);
  const worldKey = "employee_prod_last_settled_game_day";

  const client = await pool.connect();
  let updated = 0;
  let settledDay: string | null = endedDay;
  try {
    await client.query("BEGIN");
    const { rows: worldRows } = await client.query<{ value: string }>(
      `SELECT value FROM world_state WHERE key = $1 FOR UPDATE`,
      [worldKey],
    );
    const lastSettled = worldRows[0]?.value ?? null;
    if (lastSettled && lastSettled >= endedDay) {
      await client.query("COMMIT");
      return { settledDay: null, updated: 0 };
    }

    let cursor = lastSettled ? addGameDays(lastSettled, 1) : endedDay;
    while (cursor <= endedDay) {
      updated += await settleEmployeeMissDay(client, cursor);
      cursor = addGameDays(cursor, 1);
    }

    await client.query(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()`,
      [worldKey, endedDay],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return { settledDay, updated };
}

async function settleEmployeeMissDay(
  client: PoolClient,
  gameDay: string,
): Promise<number> {
  const { rows } = await client.query<{
    company_id: string;
    account_id: string;
    productivity: number;
    last_prod_game_day: string | null;
    absence_days: number;
  }>(
    `SELECT company_id, account_id, productivity, last_prod_game_day::text,
            absence_days
     FROM company_employees
     FOR UPDATE`,
  );

  let updated = 0;
  for (const row of rows) {
    if (row.last_prod_game_day && row.last_prod_game_day >= gameDay) {
      continue;
    }
    if (row.last_prod_game_day === gameDay) continue;

    const next = applyEmployeeProductivityDay(row.productivity, false);
    await client.query(
      `UPDATE company_employees
       SET productivity = $3,
           last_prod_game_day = $4::date,
           absence_days = absence_days + 1,
           updated_at = now()
       WHERE company_id = $1 AND account_id = $2`,
      [row.company_id, row.account_id, next, gameDay],
    );
    updated += 1;
  }
  return updated;
}

/**
 * Midnight company cash settlement: +income, −salaries (always paid in full),
 * −seat management (always charged in full). Negative cash is allowed.
 * Continuous red for COMPANY_NEGATIVE_CLOSE_DAYS → auto-close.
 * Idempotent per game day via world_state.
 */
export async function runMidnightCompanyFinance(
  now: Date = new Date(),
): Promise<{ settledDay: string | null; companies: number }> {
  const clock = getGlobalClock(now);
  const endedDay = addGameDays(clock.gameDayUtc, -1);
  const worldKey = "company_finance_last_settled_game_day";

  const client = await pool.connect();
  let companiesSettled = 0;
  try {
    await client.query("BEGIN");
    const { rows: worldRows } = await client.query<{ value: string }>(
      `SELECT value FROM world_state WHERE key = $1 FOR UPDATE`,
      [worldKey],
    );
    const lastSettled = worldRows[0]?.value ?? null;
    if (lastSettled && lastSettled >= endedDay) {
      await client.query("COMMIT");
      return { settledDay: null, companies: 0 };
    }

    let cursor = lastSettled ? addGameDays(lastSettled, 1) : endedDay;
    while (cursor <= endedDay) {
      companiesSettled += await settleCompanyFinanceDay(client, cursor);
      cursor = addGameDays(cursor, 1);
    }

    await client.query(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()`,
      [worldKey, endedDay],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return { settledDay: endedDay, companies: companiesSettled };
}

async function settleCompanyFinanceDay(
  client: PoolClient,
  gameDay: string,
): Promise<number> {
  const { rows: companies } = await client.query<{
    id: string;
    owner_account_id: string;
    name: string;
    hq_nation_id: string;
    sector_id: string;
    cash: string;
    negative_since_game_day: string | null;
    negative_warning_sent: boolean;
  }>(
    `SELECT id, owner_account_id, name, hq_nation_id, sector_id, cash::text,
            negative_since_game_day::text, negative_warning_sent
     FROM player_companies
     FOR UPDATE`,
  );

  const effectsBySubject = await listAllActiveTemporaryEffectsGrouped(client);
  let settled = 0;
  for (const company of companies) {
    if (!isWorldNationId(company.hq_nation_id)) continue;
    if (!isIndustrySectorId(company.sector_id)) continue;
    const sectorId = company.sector_id as IndustrySectorId;

    const { rows: employees } = await client.query<{
      account_id: string;
      productivity: number;
      daily_salary: number;
      is_founder: boolean;
    }>(
      `SELECT account_id, productivity, daily_salary, is_founder
       FROM company_employees
       WHERE company_id = $1
       FOR UPDATE`,
      [company.id],
    );
    const { rows: seatRows } = await client.query<{
      nation_id: string;
      is_hq: boolean;
    }>(
      `SELECT nation_id, is_hq FROM company_seats WHERE company_id = $1`,
      [company.id],
    );
    const seatCount = Math.max(1, seatRows.length);
    const sumProd = sumEmployeeProductivity(
      employees.map((e) => e.productivity),
    );
    let seatGross = 0;
    for (const s of seatRows) {
      if (!isWorldNationId(s.nation_id)) continue;
      const nationMod = await getLiveNationMod(
        s.nation_id,
        sectorId,
        s.is_hq,
        client,
      );
      let seatIncome = seatDailyGrossIncome(sumProd, nationMod);
      const stateId = stateWorldTargetId(s.nation_id);
      const blockEffects = (
        effectsBySubject.get(temporaryEffectSubjectKey("state", stateId)) ?? []
      ).filter((e) => e.effectType === "block_services");
      seatIncome = Math.floor(
        seatIncome * blockServicesIncomeMultiplier(blockEffects),
      );
      seatGross += seatIncome;
    }
    const sabotageEffects = (
      effectsBySubject.get(temporaryEffectSubjectKey("company", company.id)) ??
      []
    ).filter((e) => e.effectType === "sabotage");
    const incomeMult = sabotageIncomeMultiplier(sabotageEffects);
    const income = Math.floor(seatGross * incomeMult);
    let cash = Number(company.cash);
    let dayExpenses = 0;

    if (income > 0) {
      const notes: string[] = [
        `Σprod ${sumProd} across ${seatCount} seat${seatCount === 1 ? "" : "s"}`,
      ];
      if (incomeMult < 1) notes.push(`sabotage ×${incomeMult}`);
      if (income < seatGross) {
        notes.push("nation services block");
      }
      const { balanceAfter } = await applyCompanyCashDelta(
        client,
        company.id,
        income,
        "income",
        `Daily income (${notes.join("; ")})`,
        gameDay,
        { allowNegative: true },
      );
      cash = balanceAfter;
    }

    if (incomeMult < 1 && seatGross > 0) {
      try {
        await notifyCompanyIncomeReduced(company.owner_account_id, {
          companyName: company.name,
          incomeBefore: seatGross,
          incomeAfter: income,
          incomeMult,
          activeCount: sabotageEffects.length,
          gameDay,
        });
      } catch {
        /* midnight notify must not fail finance */
      }
    }

    const management = seatDailyManagementTotal(seatCount);
    if (management > 0) {
      dayExpenses += management;
      const { balanceAfter } = await applyCompanyCashDelta(
        client,
        company.id,
        -management,
        "seat_management",
        `Seat management (${seatCount} seat${seatCount === 1 ? "" : "s"})`,
        gameDay,
        { allowNegative: true },
      );
      cash = balanceAfter;
    }

    const nonFounders = employees.filter((e) => !e.is_founder);
    const founders = employees.filter((e) => e.is_founder);

    // Pay every employee the full set salary even if company cash goes negative.
    for (const emp of nonFounders) {
      if (emp.daily_salary <= 0) continue;
      const due = emp.daily_salary;
      dayExpenses += due;
      const { balanceAfter } = await applyCompanyCashDelta(
        client,
        company.id,
        -due,
        "salaries",
        `Salary → employee`,
        gameDay,
        { allowNegative: true },
      );
      cash = balanceAfter;
      await client.query(
        `INSERT INTO player_state (account_id) VALUES ($1)
         ON CONFLICT DO NOTHING`,
        [emp.account_id],
      );
      await applyMoneyDelta(
        client,
        emp.account_id,
        due,
        "company_salary",
        `Salary from ${company.name}`,
      );
    }

    for (const emp of founders) {
      if (emp.daily_salary <= 0) continue;
      const due = emp.daily_salary;
      dayExpenses += due;
      const { balanceAfter } = await applyCompanyCashDelta(
        client,
        company.id,
        -due,
        "salaries",
        `Founder salary`,
        gameDay,
        { allowNegative: true },
      );
      cash = balanceAfter;
      await client.query(
        `INSERT INTO player_state (account_id) VALUES ($1)
         ON CONFLICT DO NOTHING`,
        [emp.account_id],
      );
      await applyMoneyDelta(
        client,
        emp.account_id,
        due,
        "company_salary",
        `Salary from ${company.name}`,
      );
    }

    // Dividends after salaries (all-or-nothing). Then price follows fundamentals.
    await maybePayAutomaticDividend(
      client,
      { id: company.id, name: company.name },
      gameDay,
    );
    const { rows: cashAfterDiv } = await client.query<{ cash: string }>(
      `SELECT cash::text FROM player_companies WHERE id = $1`,
      [company.id],
    );
    cash = Number(cashAfterDiv[0]?.cash ?? cash);
    const dayNet = income - dayExpenses;
    await applyStockMidnightForCompany(
      client,
      company.id,
      dayNet,
      cash,
      gameDay,
    );

    await trackNegativeCashAndMaybeClose(
      client,
      {
        id: company.id,
        owner_account_id: company.owner_account_id,
        name: company.name,
        cash: String(cash),
        negative_since_game_day: company.negative_since_game_day,
        negative_warning_sent: company.negative_warning_sent,
      },
      employees.map((e) => e.account_id),
      cash,
      gameDay,
    );

    settled += 1;
  }
  return settled;
}

async function trackNegativeCashAndMaybeClose(
  client: PoolClient,
  company: {
    id: string;
    owner_account_id: string;
    name: string;
    cash: string;
    negative_since_game_day: string | null;
    negative_warning_sent: boolean;
  },
  employeeAccountIds: string[],
  cash: number,
  gameDay: string,
): Promise<void> {
  if (cash >= 0) {
    if (company.negative_since_game_day || company.negative_warning_sent) {
      await client.query(
        `UPDATE player_companies
         SET negative_since_game_day = NULL,
             negative_warning_sent = FALSE,
             updated_at = now()
         WHERE id = $1`,
        [company.id],
      );
    }
    return;
  }

  let since = company.negative_since_game_day;
  let warningSent = company.negative_warning_sent;
  if (!since) {
    since = gameDay;
    await client.query(
      `UPDATE player_companies
       SET negative_since_game_day = $2::date,
           negative_warning_sent = FALSE,
           updated_at = now()
       WHERE id = $1`,
      [company.id, since],
    );
    const daysUntilClose = COMPANY_NEGATIVE_CLOSE_DAYS;
    try {
      await notifyCompanyCashNegative(company.owner_account_id, {
        companyName: company.name,
        cash,
        daysUntilClose,
        role: "boss",
        gameDay,
      });
      for (const accountId of employeeAccountIds) {
        if (accountId === company.owner_account_id) continue;
        await notifyCompanyCashNegative(accountId, {
          companyName: company.name,
          cash,
          daysUntilClose,
          role: "employee",
          gameDay,
        });
      }
    } catch {
      /* notify must not fail finance */
    }
  }

  const daysNegative = daysBetween(since, gameDay) + 1;
  if (
    !warningSent &&
    daysNegative >= COMPANY_NEGATIVE_WARNING_DAYS &&
    daysNegative < COMPANY_NEGATIVE_CLOSE_DAYS
  ) {
    const daysUntilClose = COMPANY_NEGATIVE_CLOSE_DAYS - daysNegative;
    await client.query(
      `UPDATE player_companies
       SET negative_warning_sent = TRUE, updated_at = now()
       WHERE id = $1`,
      [company.id],
    );
    try {
      await notifyCompanyCashNegativeWarning(company.owner_account_id, {
        companyName: company.name,
        daysUntilClose,
        role: "boss",
        gameDay,
      });
      for (const accountId of employeeAccountIds) {
        if (accountId === company.owner_account_id) continue;
        await notifyCompanyCashNegativeWarning(accountId, {
          companyName: company.name,
          daysUntilClose,
          role: "employee",
          gameDay,
        });
      }
    } catch {
      /* notify must not fail finance */
    }
  }

  if (daysNegative >= COMPANY_NEGATIVE_CLOSE_DAYS) {
    await autoCloseCompanyInTransaction(
      client,
      {
        id: company.id,
        owner_account_id: company.owner_account_id,
        name: company.name,
        cash: String(cash),
      },
      gameDay,
    );
  }
}

function daysBetween(fromDay: string, toDay: string): number {
  const [y1, m1, d1] = fromDay.split("-").map(Number);
  const [y2, m2, d2] = toDay.split("-").map(Number);
  const a = Date.UTC(y1!, m1! - 1, d1!);
  const b = Date.UTC(y2!, m2! - 1, d2!);
  return Math.round((b - a) / 86_400_000);
}
