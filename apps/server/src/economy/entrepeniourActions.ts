import {
  COMPANY_FOUNDING_COST,
  COMPANY_NAME_MAX,
  COMPANY_NAME_MIN,
  COMPANY_SALARY_ALWAYS_ALLOWED,
  COMPANY_SALARY_REVENUE_LOOKBACK_DAYS,
  DEFAULT_EMPLOYEE_DAILY_SALARY,
  HQ_MOVE_COST,
  MIN_COMPANY_INVEST,
  MIN_EMPLOYEE_DAILY_SALARY,
  WORLD_NATIONS,
  employeeCapForSeatCount,
  isIndustrySectorId,
  isWorldNationId,
  nextSeatOpenCost,
  purchasePrice,
  type CompanyApplicationView,
  type IndustrySectorId,
  type PlayerCompanyView,
  type WorldNationId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import {
  createNotification,
  notifyCompanyAutoClosed,
} from "../notifications/service.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyBigInt, moneyLessThan } from "./moneySafe.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import {
  applyCompanyCashDelta,
  companyMaxDailySalaryPerPerson,
} from "./entrepeniourCash.js";
import type { CompanyRow } from "./entrepeniourTypes.js";
import { loadCompanyForOwner } from "./entrepeniourViews.js";
import { delistCompanyWithRefundInTransaction } from "./stockAndTonicDelist.js";

async function cancelPendingApplicationsForAccount(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  await client.query(
    `UPDATE company_job_applications
     SET status = 'cancelled', updated_at = now()
     WHERE applicant_account_id = $1 AND status = 'pending'`,
    [accountId],
  );
}

/**
 * Insert an employee if headcount cap allows. Caller holds company row lock.
 */
async function insertEmployeeIfCapAllows(
  client: PoolClient,
  opts: {
    companyId: string;
    accountId: string;
    gameDay: string;
    dailySalary?: number;
  },
): Promise<void> {
  const { rows: seatRows } = await client.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM company_seats WHERE company_id = $1`,
    [opts.companyId],
  );
  const seatCount = Math.max(1, Number(seatRows[0]?.n ?? 1));
  const cap = employeeCapForSeatCount(seatCount);

  const { rows: countRows } = await client.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM company_employees WHERE company_id = $1`,
    [opts.companyId],
  );
  const employeeCount = Number(countRows[0]?.n ?? 0);
  if (employeeCount >= cap) {
    throw Object.assign(
      new Error(`Headcount full (${employeeCount}/${cap})`),
      { statusCode: 409 },
    );
  }

  const { rows: already } = await client.query(
    `SELECT 1 FROM company_employees WHERE account_id = $1`,
    [opts.accountId],
  );
  if (already.length > 0) {
    throw Object.assign(
      new Error("That player already works at a company"),
      { statusCode: 409 },
    );
  }

  const salary = opts.dailySalary ?? DEFAULT_EMPLOYEE_DAILY_SALARY;
  if (!Number.isInteger(salary) || salary < MIN_EMPLOYEE_DAILY_SALARY) {
    throw Object.assign(
      new Error(
        `Daily salary must be an integer ≥ ${MIN_EMPLOYEE_DAILY_SALARY}`,
      ),
      { statusCode: 400 },
    );
  }
  const { maxDailySalary } = await companyMaxDailySalaryPerPerson(
    opts.companyId,
    opts.gameDay,
    client,
  );
  if (salary > maxDailySalary) {
    throw Object.assign(
      new Error(
        `Daily salary cannot exceed ${maxDailySalary.toLocaleString("en-US")} per person`,
      ),
      { statusCode: 400 },
    );
  }
  await client.query(
    `INSERT INTO company_employees
       (company_id, account_id, productivity, last_prod_game_day, is_founder,
        daily_salary, absence_days)
     VALUES ($1, $2, 1, $3::date, FALSE, $4, 0)`,
    [opts.companyId, opts.accountId, opts.gameDay, salary],
  );
  // Mutual exclusivity: player-company employment drops the public NPC job.
  await client.query(
    `UPDATE player_state
     SET active_job_id = NULL, updated_at = now()
     WHERE account_id = $1 AND active_job_id IS NOT NULL`,
    [opts.accountId],
  );
  await cancelPendingApplicationsForAccount(client, opts.accountId);
}

export async function foundCompany(
  accountId: string,
  opts: { name: string; nationId: string; sectorId: string },
): Promise<PlayerCompanyView> {
  await assertAccountNotPoliceLocked(accountId);

  if (!(await isAppInstalled(accountId, "entrepeniour"))) {
    throw Object.assign(new Error("Entrepeniour is not installed"), {
      statusCode: 403,
    });
  }

  const name = opts.name.trim();
  if (
    name.length < COMPANY_NAME_MIN ||
    name.length > COMPANY_NAME_MAX
  ) {
    throw Object.assign(
      new Error(
        `Company name must be ${COMPANY_NAME_MIN} to ${COMPANY_NAME_MAX} characters`,
      ),
      { statusCode: 400 },
    );
  }
  if (!isWorldNationId(opts.nationId)) {
    throw Object.assign(new Error("Unknown nation"), { statusCode: 400 });
  }
  if (!isIndustrySectorId(opts.sectorId)) {
    throw Object.assign(new Error("Unknown industry sector"), {
      statusCode: 400,
    });
  }
  const nationId = opts.nationId as WorldNationId;
  const sectorId = opts.sectorId as IndustrySectorId;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [accountId],
    );

    const { rows: existing } = await client.query(
      `SELECT 1 FROM player_companies WHERE owner_account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (existing.length > 0) {
      throw Object.assign(new Error("You already founded a company"), {
        statusCode: 409,
      });
    }

    const { rows: stateRows } = await client.query<{
      money: string;
      active_job_id: string | null;
    }>(
      `SELECT money::text, active_job_id FROM player_state
       WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const state = stateRows[0];
    if (!state) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }

    const accountantDiscount = state.active_job_id === "accountant";
    const price = purchasePrice(COMPANY_FOUNDING_COST, accountantDiscount);
    if (price > 0) {
      if (moneyLessThan(state.money, price)) {
        throw Object.assign(new Error("Insufficient funds"), {
          statusCode: 400,
        });
      }
      await applyMoneyDelta(
        client,
        accountId,
        -price,
        "company_found",
        `Founded ${name} in ${WORLD_NATIONS[nationId].name}`,
      );
    }

    const today = getGlobalClock().gameDayUtc;
    const { rows: created } = await client.query<CompanyRow>(
      `INSERT INTO player_companies
         (owner_account_id, name, hq_nation_id, sector_id, cash,
          seats_opened_count)
       VALUES ($1, $2, $3, $4, 0, 1)
       RETURNING id, owner_account_id, name, hq_nation_id, sector_id,
                 founded_at, cash::text, seats_opened_count`,
      [accountId, name, nationId, sectorId],
    );
    const company = created[0]!;

    await client.query(
      `INSERT INTO company_seats (company_id, nation_id, is_hq, opened_at)
       VALUES ($1, $2, TRUE, now())`,
      [company.id, nationId],
    );

    const { rows: alreadyEmployed } = await client.query(
      `SELECT 1 FROM company_employees WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (alreadyEmployed.length > 0) {
      throw Object.assign(
        new Error("Leave your current company before founding one"),
        { statusCode: 409 },
      );
    }

    await client.query(
      `INSERT INTO company_employees
         (company_id, account_id, productivity, last_prod_game_day, is_founder,
          daily_salary, absence_days)
       VALUES ($1, $2, 1, $3::date, TRUE, $4, 0)`,
      [company.id, accountId, today, DEFAULT_EMPLOYEE_DAILY_SALARY],
    );
    // Mutual exclusivity: founding a player company drops the public NPC job.
    await client.query(
      `UPDATE player_state
       SET active_job_id = NULL, updated_at = now()
       WHERE account_id = $1 AND active_job_id IS NOT NULL`,
      [accountId],
    );
    await cancelPendingApplicationsForAccount(client, accountId);

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const view = await loadCompanyForOwner(accountId);
  if (!view) {
    throw Object.assign(new Error("Company missing after founding"), {
      statusCode: 500,
    });
  }
  return view;
}

/** Boss removes a non-founder employee. */
export async function fireEmployee(
  ownerAccountId: string,
  employeeAccountId: string,
): Promise<PlayerCompanyView> {
  await assertAccountNotPoliceLocked(ownerAccountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companies } = await client.query<{ id: string }>(
      `SELECT id FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(
        new Error("Only the company owner can fire employees"),
        { statusCode: 403 },
      );
    }

    const { rows: emp } = await client.query<{ is_founder: boolean }>(
      `SELECT is_founder FROM company_employees
       WHERE company_id = $1 AND account_id = $2 FOR UPDATE`,
      [company.id, employeeAccountId],
    );
    const row = emp[0];
    if (!row) {
      throw Object.assign(new Error("Employee not found"), { statusCode: 404 });
    }
    if (row.is_founder) {
      throw Object.assign(new Error("Cannot fire the founder"), {
        statusCode: 400,
      });
    }

    await client.query(
      `DELETE FROM company_employees
       WHERE company_id = $1 AND account_id = $2`,
      [company.id, employeeAccountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const view = await loadCompanyForOwner(ownerAccountId);
  if (!view) {
    throw Object.assign(new Error("Company missing"), { statusCode: 500 });
  }
  return view;
}

/** Unemployed player applies to a company with open slots (via WorkWorkWork). */
export async function applyToCompany(
  applicantAccountId: string,
  companyId: string,
): Promise<{ application: CompanyApplicationView }> {
  await assertAccountNotPoliceLocked(applicantAccountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: employed } = await client.query(
      `SELECT 1 FROM company_employees WHERE account_id = $1`,
      [applicantAccountId],
    );
    if (employed.length > 0) {
      throw Object.assign(
        new Error("Leave your current company before applying"),
        { statusCode: 409 },
      );
    }

    const { rows: companies } = await client.query<{
      id: string;
      name: string;
      owner_account_id: string;
    }>(
      `SELECT id, name, owner_account_id FROM player_companies
       WHERE id = $1 FOR UPDATE`,
      [companyId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(new Error("Company not found"), { statusCode: 404 });
    }
    if (company.owner_account_id === applicantAccountId) {
      throw Object.assign(new Error("You already own this company"), {
        statusCode: 400,
      });
    }

    const { rows: seatRows } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM company_seats WHERE company_id = $1`,
      [company.id],
    );
    const seatCount = Math.max(1, Number(seatRows[0]?.n ?? 1));
    const cap = employeeCapForSeatCount(seatCount);
    const { rows: countRows } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM company_employees WHERE company_id = $1`,
      [company.id],
    );
    const employeeCount = Number(countRows[0]?.n ?? 0);
    if (employeeCount >= cap) {
      throw Object.assign(
        new Error(`Headcount full (${employeeCount}/${cap})`),
        { statusCode: 409 },
      );
    }

    const { rows: pending } = await client.query(
      `SELECT 1 FROM company_job_applications
       WHERE applicant_account_id = $1 AND status = 'pending'`,
      [applicantAccountId],
    );
    if (pending.length > 0) {
      throw Object.assign(
        new Error("You already have a pending application"),
        { statusCode: 409 },
      );
    }

    const { rows: created } = await client.query<{
      id: string;
      created_at: Date;
    }>(
      `INSERT INTO company_job_applications
         (company_id, applicant_account_id, status)
       VALUES ($1, $2, 'pending')
       RETURNING id, created_at`,
      [company.id, applicantAccountId],
    );
    const app = created[0]!;

    const { rows: nickRows } = await client.query<{ nick: string | null }>(
      `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
      [applicantAccountId],
    );
    const applicantNick = nickRows[0]?.nick ?? null;

    await client.query("COMMIT");

    // Best-effort OS notifications after the application is durable.
    try {
      await createNotification(applicantAccountId, {
        kind: "system",
        title: "Application sent",
        body: `Your application to ${company.name} was submitted. Wait for the boss to respond.`,
        href: { app: "workworkwork" },
        meta: {
          companyId: company.id,
          applicationId: app.id,
          role: "applicant",
        },
      });
      await createNotification(company.owner_account_id, {
        kind: "system",
        title: "New job applicant",
        body: applicantNick
          ? `@${applicantNick} applied to join ${company.name}. Review applicants in Entrepeniour.`
          : `A player applied to join ${company.name}. Review applicants in Entrepeniour.`,
        href: { app: "entrepeniour" },
        meta: {
          companyId: company.id,
          applicationId: app.id,
          applicantAccountId,
          applicantNick,
          role: "boss",
        },
      });
    } catch {
      // Application already committed — do not fail the apply on notify errors.
    }

    return {
      application: {
        id: app.id,
        companyId: company.id,
        companyName: company.name,
        applicantAccountId,
        applicantNick,
        status: "pending",
        createdAt: app.created_at.toISOString(),
      },
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Boss accepts a pending application → hire. */
export async function acceptApplication(
  ownerAccountId: string,
  applicationId: string,
): Promise<PlayerCompanyView> {
  await assertAccountNotPoliceLocked(ownerAccountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companies } = await client.query<{ id: string }>(
      `SELECT id FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(
        new Error("Only the company owner can accept applications"),
        { statusCode: 403 },
      );
    }

    const { rows: apps } = await client.query<{
      id: string;
      company_id: string;
      applicant_account_id: string;
      status: string;
    }>(
      `SELECT id, company_id, applicant_account_id, status
       FROM company_job_applications
       WHERE id = $1 FOR UPDATE`,
      [applicationId],
    );
    const application = apps[0];
    if (!application || application.company_id !== company.id) {
      throw Object.assign(new Error("Application not found"), {
        statusCode: 404,
      });
    }
    if (application.status !== "pending") {
      throw Object.assign(new Error("Application is no longer pending"), {
        statusCode: 409,
      });
    }

    await insertEmployeeIfCapAllows(client, {
      companyId: company.id,
      accountId: application.applicant_account_id,
      gameDay: getGlobalClock().gameDayUtc,
    });

    await client.query(
      `UPDATE company_job_applications
       SET status = 'accepted', updated_at = now()
       WHERE id = $1`,
      [applicationId],
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const view = await loadCompanyForOwner(ownerAccountId);
  if (!view) {
    throw Object.assign(new Error("Company missing"), { statusCode: 500 });
  }
  return view;
}

/** Boss rejects a pending application. */
export async function rejectApplication(
  ownerAccountId: string,
  applicationId: string,
): Promise<{ ok: true }> {
  await assertAccountNotPoliceLocked(ownerAccountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companies } = await client.query<{ id: string }>(
      `SELECT id FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(
        new Error("Only the company owner can reject applications"),
        { statusCode: 403 },
      );
    }

    const { rows: updated } = await client.query(
      `UPDATE company_job_applications
       SET status = 'rejected', updated_at = now()
       WHERE id = $1 AND company_id = $2 AND status = 'pending'
       RETURNING id`,
      [applicationId, company.id],
    );
    if (updated.length === 0) {
      throw Object.assign(new Error("Application not found"), {
        statusCode: 404,
      });
    }
    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Non-founder employee leaves their company. */
export async function leaveCompany(
  accountId: string,
): Promise<{ ok: true }> {
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      company_id: string;
      is_founder: boolean;
    }>(
      `SELECT company_id, is_founder FROM company_employees
       WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("You are not employed at a company"), {
        statusCode: 404,
      });
    }
    if (row.is_founder) {
      throw Object.assign(
        new Error("Founders cannot leave; the company stays with you"),
        { statusCode: 400 },
      );
    }

    await client.query(
      `DELETE FROM company_employees
       WHERE company_id = $1 AND account_id = $2`,
      [row.company_id, accountId],
    );
    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function setEmployeeSalary(
  ownerAccountId: string,
  employeeAccountId: string,
  dailySalary: number,
): Promise<PlayerCompanyView> {
  await assertAccountNotPoliceLocked(ownerAccountId);

  if (!Number.isInteger(dailySalary) || dailySalary < MIN_EMPLOYEE_DAILY_SALARY) {
    throw Object.assign(
      new Error(
        `Daily salary must be an integer ≥ ${MIN_EMPLOYEE_DAILY_SALARY}`,
      ),
      { statusCode: 400 },
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companies } = await client.query<{ id: string }>(
      `SELECT id FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(
        new Error("Only the company owner can edit salaries"),
        { statusCode: 403 },
      );
    }

    const { rows: empRows } = await client.query<{
      account_id: string;
      is_founder: boolean;
      daily_salary: number;
    }>(
      `SELECT account_id, is_founder, daily_salary
       FROM company_employees
       WHERE company_id = $1
       FOR UPDATE`,
      [company.id],
    );
    const target = empRows.find((e) => e.account_id === employeeAccountId);
    if (!target) {
      throw Object.assign(new Error("Employee not found"), { statusCode: 404 });
    }

    const today = getGlobalClock().gameDayUtc;
    const { maxDailySalary, lookbackIncomeTotal } =
      await companyMaxDailySalaryPerPerson(company.id, today, client);
    if (dailySalary > maxDailySalary) {
      throw Object.assign(
        new Error(
          `Daily salary cannot exceed ${maxDailySalary.toLocaleString("en-US")} ` +
            `per person (always up to ${COMPANY_SALARY_ALWAYS_ALLOWED.toLocaleString("en-US")}; ` +
            `above that, up to 5% of this company's gross income over the last ` +
            `${COMPANY_SALARY_REVENUE_LOOKBACK_DAYS} game days` +
            `${lookbackIncomeTotal > 0 ? ` — lookback income ${lookbackIncomeTotal.toLocaleString("en-US")}` : ""}).`,
        ),
        { statusCode: 400 },
      );
    }

    const { rows: updated } = await client.query(
      `UPDATE company_employees
       SET daily_salary = $3, updated_at = now()
       WHERE company_id = $1 AND account_id = $2
       RETURNING account_id`,
      [company.id, employeeAccountId, dailySalary],
    );
    if (updated.length === 0) {
      throw Object.assign(new Error("Employee not found"), { statusCode: 404 });
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const view = await loadCompanyForOwner(ownerAccountId);
  if (!view) {
    throw Object.assign(new Error("Company missing"), { statusCode: 500 });
  }
  return view;
}

export async function investInCompany(
  ownerAccountId: string,
  amount: number,
): Promise<PlayerCompanyView> {
  await assertAccountNotPoliceLocked(ownerAccountId);

  if (!Number.isInteger(amount) || amount < MIN_COMPANY_INVEST) {
    throw Object.assign(
      new Error(`Invest amount must be an integer ≥ ${MIN_COMPANY_INVEST}`),
      { statusCode: 400 },
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companies } = await client.query<{ id: string; name: string }>(
      `SELECT id, name FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(
        new Error("Only the company owner can invest"),
        { statusCode: 403 },
      );
    }

    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [ownerAccountId],
    );
    await client.query(
      `SELECT money FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );

    await applyMoneyDelta(
      client,
      ownerAccountId,
      -amount,
      "company_invest",
      `Invested in ${company.name}`,
    );
    await applyCompanyCashDelta(
      client,
      company.id,
      amount,
      "invest",
      "Owner investment",
      getGlobalClock().gameDayUtc,
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const view = await loadCompanyForOwner(ownerAccountId);
  if (!view) {
    throw Object.assign(new Error("Company missing"), { statusCode: 500 });
  }
  return view;
}

export async function openCompanySeat(
  ownerAccountId: string,
  nationIdRaw: string,
): Promise<PlayerCompanyView> {
  await assertAccountNotPoliceLocked(ownerAccountId);

  if (!isWorldNationId(nationIdRaw)) {
    throw Object.assign(new Error("Unknown nation"), { statusCode: 400 });
  }
  const nationId = nationIdRaw as WorldNationId;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companies } = await client.query<CompanyRow>(
      `SELECT id, owner_account_id, name, hq_nation_id, sector_id, founded_at,
              cash::text, seats_opened_count
       FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(
        new Error("Only the company owner can open seats"),
        { statusCode: 403 },
      );
    }
    if (company.hq_nation_id === nationId) {
      throw Object.assign(new Error("HQ seat already exists in that nation"), {
        statusCode: 409,
      });
    }

    // Lock existing seats under the company row lock to serialize opens and
    // compute progressive price from lifetime seats_opened_count.
    const { rows: lockedSeats } = await client.query<{
      id: string;
      nation_id: string;
    }>(
      `SELECT id, nation_id FROM company_seats
       WHERE company_id = $1
       FOR UPDATE`,
      [company.id],
    );
    if (lockedSeats.some((s) => s.nation_id === nationId)) {
      throw Object.assign(new Error("Seat already open in that nation"), {
        statusCode: 409,
      });
    }
    const seatsOpenedCount = Math.max(
      1,
      Number(company.seats_opened_count ?? Math.max(1, lockedSeats.length)),
    );
    const listPrice = nextSeatOpenCost(seatsOpenedCount);

    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [ownerAccountId],
    );
    const { rows: stateRows } = await client.query<{
      money: string;
      active_job_id: string | null;
    }>(
      `SELECT money::text, active_job_id FROM player_state
       WHERE account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const state = stateRows[0];
    if (!state) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    const accountantDiscount = state.active_job_id === "accountant";
    const price = purchasePrice(listPrice, accountantDiscount);
    if (moneyLessThan(state.money, price)) {
      throw Object.assign(
        new Error(
          `Insufficient funds (need ${price.toLocaleString("en-US")} for next seat)`,
        ),
        { statusCode: 400, code: "INSUFFICIENT_FUNDS" },
      );
    }

    if (price > 0) {
      await applyMoneyDelta(
        client,
        ownerAccountId,
        -price,
        "company_seat_open",
        `Opened seat in ${WORLD_NATIONS[nationId].name} (${price.toLocaleString("en-US")})`,
      );
    }

    await client.query(
      `INSERT INTO company_seats (company_id, nation_id, is_hq, opened_at)
       VALUES ($1, $2, FALSE, now())`,
      [company.id, nationId],
    );
    await client.query(
      `UPDATE player_companies
       SET seats_opened_count = seats_opened_count + 1,
           updated_at = now()
       WHERE id = $1`,
      [company.id],
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const view = await loadCompanyForOwner(ownerAccountId);
  if (!view) {
    throw Object.assign(new Error("Company missing"), { statusCode: 500 });
  }
  return view;
}

/**
 * Close a non-HQ seat. HQ must be moved first. Last seat cannot be closed
 * (there is no manual company close; auto-close handles insolvency).
 * Employees stay on the company (they are not assigned to seats).
 */
export async function closeCompanySeat(
  ownerAccountId: string,
  seatId: string,
): Promise<PlayerCompanyView> {
  await assertAccountNotPoliceLocked(ownerAccountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companies } = await client.query<{ id: string }>(
      `SELECT id FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(
        new Error("Only the company owner can close seats"),
        { statusCode: 403 },
      );
    }

    const { rows: seats } = await client.query<{
      id: string;
      nation_id: string;
      is_hq: boolean;
    }>(
      `SELECT id, nation_id, is_hq FROM company_seats
       WHERE company_id = $1
       FOR UPDATE`,
      [company.id],
    );
    const seat = seats.find((s) => s.id === seatId);
    if (!seat) {
      throw Object.assign(new Error("Seat not found"), { statusCode: 404 });
    }
    if (seat.is_hq) {
      throw Object.assign(
        new Error("Move HQ to another seat before closing this one"),
        { statusCode: 409 },
      );
    }
    if (seats.length <= 1) {
      throw Object.assign(
        new Error("Cannot close the last seat"),
        { statusCode: 409 },
      );
    }

    await client.query(`DELETE FROM company_seats WHERE id = $1`, [seat.id]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const view = await loadCompanyForOwner(ownerAccountId);
  if (!view) {
    throw Object.assign(new Error("Company missing"), { statusCode: 500 });
  }
  return view;
}

/** Move HQ to another existing seat. Costs HQ_MOVE_COST from boss wallet. */
export async function moveCompanyHq(
  ownerAccountId: string,
  seatId: string,
): Promise<PlayerCompanyView> {
  await assertAccountNotPoliceLocked(ownerAccountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companies } = await client.query<CompanyRow>(
      `SELECT id, owner_account_id, name, hq_nation_id, sector_id, founded_at,
              cash::text
       FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companies[0];
    if (!company) {
      throw Object.assign(
        new Error("Only the company owner can move HQ"),
        { statusCode: 403 },
      );
    }

    const { rows: seats } = await client.query<{
      id: string;
      nation_id: string;
      is_hq: boolean;
    }>(
      `SELECT id, nation_id, is_hq FROM company_seats
       WHERE company_id = $1
       FOR UPDATE`,
      [company.id],
    );
    const seat = seats.find((s) => s.id === seatId);
    if (!seat) {
      throw Object.assign(new Error("Seat not found"), { statusCode: 404 });
    }
    if (!isWorldNationId(seat.nation_id)) {
      throw Object.assign(new Error("Unknown seat nation"), { statusCode: 500 });
    }
    if (seat.is_hq) {
      throw Object.assign(new Error("That seat is already HQ"), {
        statusCode: 409,
      });
    }

    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [ownerAccountId],
    );
    const { rows: stateRows } = await client.query<{
      money: string;
      active_job_id: string | null;
    }>(
      `SELECT money::text, active_job_id FROM player_state
       WHERE account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const state = stateRows[0];
    if (!state) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    const accountantDiscount = state.active_job_id === "accountant";
    const price = purchasePrice(HQ_MOVE_COST, accountantDiscount);
    if (moneyLessThan(state.money, price)) {
      throw Object.assign(
        new Error(
          `Insufficient funds (need ${price.toLocaleString("en-US")} to move HQ)`,
        ),
        { statusCode: 400, code: "INSUFFICIENT_FUNDS" },
      );
    }

    if (price > 0) {
      await applyMoneyDelta(
        client,
        ownerAccountId,
        -price,
        "company_hq_move",
        `Moved HQ to ${WORLD_NATIONS[seat.nation_id].name} (${price.toLocaleString("en-US")})`,
      );
    }

    await client.query(
      `UPDATE company_seats SET is_hq = FALSE
       WHERE company_id = $1 AND is_hq = TRUE`,
      [company.id],
    );
    await client.query(
      `UPDATE company_seats SET is_hq = TRUE WHERE id = $1`,
      [seat.id],
    );
    await client.query(
      `UPDATE player_companies
       SET hq_nation_id = $2, updated_at = now()
       WHERE id = $1`,
      [company.id, seat.nation_id],
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const view = await loadCompanyForOwner(ownerAccountId);
  if (!view) {
    throw Object.assign(new Error("Company missing"), { statusCode: 500 });
  }
  return view;
}

/**
 * Auto-close a company after continuous negative cash.
 * Caller holds the company row lock inside an open transaction.
 *
 * Debt rule: if the boss wallet covers the full debt, take it.
 * If not, apply company-upgrade reduction instead of any payment.
 * There are no company upgrade types yet, so that step is a no-op.
 */
export async function autoCloseCompanyInTransaction(
  client: PoolClient,
  company: {
    id: string;
    owner_account_id: string;
    name: string;
    cash: string;
  },
  gameDay: string,
): Promise<void> {
  const debt = moneyBigInt(company.cash) < 0n ? -moneyBigInt(company.cash) : 0n;
  const debtNumber = Number(debt);

  const { rows: employees } = await client.query<{ account_id: string }>(
    `SELECT account_id FROM company_employees WHERE company_id = $1`,
    [company.id],
  );

  await client.query(
    `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [company.owner_account_id],
  );
  const { rows: stateRows } = await client.query<{ money: string }>(
    `SELECT money::text FROM player_state
     WHERE account_id = $1 FOR UPDATE`,
    [company.owner_account_id],
  );
  const bossMoney = stateRows[0]?.money ?? "0";
  let debtPaid = 0;
  let upgradesReduced = false;

  if (debt > 0n) {
    if (!moneyLessThan(bossMoney, debt)) {
      debtPaid = debtNumber;
      await applyMoneyDelta(
        client,
        company.owner_account_id,
        -debtPaid,
        "company_debt",
        `Company debt from ${company.name}`,
      );
      if (debtPaid > 0) {
        await applyCompanyCashDelta(
          client,
          company.id,
          debtPaid,
          "debt_settlement",
          `Boss covered company debt`,
          gameDay,
          { allowNegative: true },
        );
      }
    } else {
      // Boss cannot cover the full debt: upgrade reduction instead of payment.
      // No company upgrade axes exist yet; reduction is intentionally a no-op.
      upgradesReduced = true;
    }
  }

  const { rows: cashRows } = await client.query<{ cash: string }>(
    `SELECT cash::text FROM player_companies WHERE id = $1`,
    [company.id],
  );
  const residualCash = cashRows[0]?.cash ?? company.cash;
  await delistCompanyWithRefundInTransaction(
    client,
    {
      id: company.id,
      name: company.name,
      cash: residualCash,
    },
    gameDay,
  );

  await client.query(`DELETE FROM player_companies WHERE id = $1`, [
    company.id,
  ]);

  try {
    await notifyCompanyAutoClosed(company.owner_account_id, {
      companyName: company.name,
      debt: debtNumber,
      debtPaid,
      upgradesReduced,
      role: "boss",
      gameDay,
    });
    for (const emp of employees) {
      if (emp.account_id === company.owner_account_id) continue;
      await notifyCompanyAutoClosed(emp.account_id, {
        companyName: company.name,
        debt: debtNumber,
        debtPaid: 0,
        upgradesReduced: false,
        role: "employee",
        gameDay,
      });
    }
  } catch {
    /* notify must not fail close */
  }
}
