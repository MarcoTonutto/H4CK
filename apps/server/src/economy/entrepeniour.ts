import {
  COMPANY_FOUNDING_COST,
  COMPANY_NAME_MAX,
  COMPANY_NAME_MIN,
  ENTREPENIOUR_CANONICAL,
  INDUSTRY_SECTOR_LIST,
  INDUSTRY_SECTORS,
  WORLD_NATION_LIST,
  WORLD_NATIONS,
  applyEmployeeMissedDays,
  applyEmployeeProductivityDay,
  companyProductivityForHq,
  isIndustrySectorId,
  isWorldNationId,
  nationModForSector,
  nationSectorAffinity,
  purchasePrice,
  type EntrepeniourStatusResponse,
  type IndustrySectorId,
  type PlayerCompanyView,
  type WorldNationId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { applyMoneyDelta } from "./ledger.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";

interface CompanyRow {
  id: string;
  owner_account_id: string;
  name: string;
  hq_nation_id: string;
  sector_id: string;
  founded_at: Date;
}

interface EmployeeRow {
  company_id: string;
  account_id: string;
  productivity: number;
  last_prod_game_day: string | null;
  is_founder: boolean;
  nick: string | null;
}

async function hasAccountantDiscount(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ active_job_id: string | null }>(
    `SELECT active_job_id FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.active_job_id === "accountant";
}

function viewFromRows(
  company: CompanyRow,
  employees: EmployeeRow[],
): PlayerCompanyView {
  if (!isWorldNationId(company.hq_nation_id)) {
    throw Object.assign(new Error("Company nation seed missing"), {
      statusCode: 500,
    });
  }
  if (!isIndustrySectorId(company.sector_id)) {
    throw Object.assign(new Error("Company sector seed missing"), {
      statusCode: 500,
    });
  }
  const nationId = company.hq_nation_id;
  const sectorId = company.sector_id;
  const nation = WORLD_NATIONS[nationId];
  const sector = INDUSTRY_SECTORS[sectorId];
  const prods = employees.map((e) => e.productivity);
  const affinity = nationSectorAffinity(nationId, sectorId);
  const nationMod = nationModForSector(nationId, sectorId, true);
  return {
    id: company.id,
    name: company.name,
    hqNationId: nationId,
    hqNationName: nation.name,
    sectorId,
    sectorName: sector.name,
    sectorSide: sector.side,
    foundedAt: company.founded_at.toISOString(),
    productivity: companyProductivityForHq(prods, nationId, sectorId),
    nationMod,
    sectorAffinity: affinity,
    employees: employees.map((e) => ({
      accountId: e.account_id,
      nick: e.nick,
      productivity: e.productivity,
      lastProdGameDay: e.last_prod_game_day,
      isFounder: e.is_founder,
    })),
  };
}

async function loadCompanyForOwner(
  accountId: string,
): Promise<PlayerCompanyView | null> {
  const { rows: companies } = await pool.query<CompanyRow>(
    `SELECT id, owner_account_id, name, hq_nation_id, sector_id, founded_at
     FROM player_companies WHERE owner_account_id = $1`,
    [accountId],
  );
  const company = companies[0];
  if (!company) return null;

  const { rows: employees } = await pool.query<EmployeeRow>(
    `SELECT e.company_id, e.account_id, e.productivity,
            e.last_prod_game_day::text, e.is_founder,
            p.nick
     FROM company_employees e
     LEFT JOIN userfaces_profiles p ON p.account_id = e.account_id
     WHERE e.company_id = $1
     ORDER BY e.is_founder DESC, e.joined_at ASC`,
    [company.id],
  );
  return viewFromRows(company, employees);
}

export async function getEntrepeniourStatus(
  accountId: string,
): Promise<EntrepeniourStatusResponse> {
  const installed = await isAppInstalled(accountId, "entrepeniour");
  const accountantDiscount = await hasAccountantDiscount(accountId);
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const money = Number(rows[0]?.money ?? 0);
  const foundingCostNow = purchasePrice(
    COMPANY_FOUNDING_COST,
    accountantDiscount,
  );
  const company = installed ? await loadCompanyForOwner(accountId) : null;
  const clock = getGlobalClock();

  return {
    installed,
    money,
    foundingCost: COMPANY_FOUNDING_COST,
    foundingCostNow,
    accountantDiscount,
    brandCanonical: ENTREPENIOUR_CANONICAL,
    sectors: INDUSTRY_SECTOR_LIST,
    nations: WORLD_NATION_LIST,
    company,
    gameDayUtc: clock.gameDayUtc,
    canFound: installed && !company && money >= foundingCostNow,
    note: company
      ? "HQ productivity uses nation affinity × 1.5. Login raises employee prod."
      : "Found one company (nation + sector). Incorporation is free — the 1,000,000 sink is the Store unlock.",
  };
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
        `Company name must be ${COMPANY_NAME_MIN}–${COMPANY_NAME_MAX} characters`,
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
      if (Number(state.money) < price) {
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
         (owner_account_id, name, hq_nation_id, sector_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, owner_account_id, name, hq_nation_id, sector_id, founded_at`,
      [accountId, name, nationId, sectorId],
    );
    const company = created[0]!;

    await client.query(
      `INSERT INTO company_employees
         (company_id, account_id, productivity, last_prod_game_day, is_founder)
       VALUES ($1, $2, 1, $3::date, TRUE)`,
      [company.id, accountId, today],
    );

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
    }>(
      `SELECT company_id, productivity, last_prod_game_day::text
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
  }>(
    `SELECT company_id, account_id, productivity, last_prod_game_day::text
     FROM company_employees
     FOR UPDATE`,
  );

  let updated = 0;
  for (const row of rows) {
    if (row.last_prod_game_day && row.last_prod_game_day >= gameDay) {
      continue;
    }
    // Present that day via login tick already advanced last_prod.
    // Absent: apply one miss if last day was before this game day.
    if (row.last_prod_game_day === gameDay) continue;

    const next = applyEmployeeProductivityDay(row.productivity, false);
    await client.query(
      `UPDATE company_employees
       SET productivity = $3,
           last_prod_game_day = $4::date,
           updated_at = now()
       WHERE company_id = $1 AND account_id = $2`,
      [row.company_id, row.account_id, next, gameDay],
    );
    updated += 1;
  }
  return updated;
}

function daysBetween(fromDay: string, toDay: string): number {
  const [y1, m1, d1] = fromDay.split("-").map(Number);
  const [y2, m2, d2] = toDay.split("-").map(Number);
  const a = Date.UTC(y1!, m1! - 1, d1!);
  const b = Date.UTC(y2!, m2! - 1, d2!);
  return Math.round((b - a) / 86_400_000);
}
