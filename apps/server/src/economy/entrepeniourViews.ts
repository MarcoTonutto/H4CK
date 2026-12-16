import {
  COMPANY_NEGATIVE_CLOSE_DAYS,
  INDUSTRY_SECTORS,
  SEAT_DAILY_MANAGEMENT_COST,
  WORLD_NATIONS,
  blockServicesIncomeMultiplier,
  employeeCapForSeatCount,
  isIndustrySectorId,
  isWorldNationId,
  sabotageIncomeMultiplier,
  seatDailyGrossIncome,
  seatDailyManagementTotal,
  stateWorldTargetId,
  sumEmployeeProductivity,
  type CompanyApplicationView,
  type CompanyCashLedgerEntry,
  type CompanyFinanceView,
  type CompanyNegativeCashStatus,
  type CompanySeatView,
  type IndustrySectorId,
  type PlayerCompanyView,
  type TemporaryEffectView,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import {
  listAllActiveTemporaryEffectsGrouped,
  temporaryEffectSubjectKey,
} from "../h4ck/temporaryEffects.js";
import { getLiveAffinity, getLiveNationMod } from "./nationPrefs.js";
import type {
  CompanyLedgerRow,
  CompanyRow,
  EmployeeRow,
  SeatRow,
} from "./entrepeniourTypes.js";

async function seatViews(
  seats: SeatRow[],
  sectorId: IndustrySectorId,
  sumProd: number,
  effectsBySubject: Map<string, TemporaryEffectView[]>,
  client?: PoolClient,
): Promise<CompanySeatView[]> {
  const out: CompanySeatView[] = [];
  for (const s of seats) {
    if (!isWorldNationId(s.nation_id)) {
      throw Object.assign(new Error("Seat nation seed missing"), {
        statusCode: 500,
      });
    }
    const nationId = s.nation_id;
    const nationMod = await getLiveNationMod(
      nationId,
      sectorId,
      s.is_hq,
      client,
    );
    const blockEffects = (
      effectsBySubject.get(
        temporaryEffectSubjectKey("state", stateWorldTargetId(nationId)),
      ) ?? []
    ).filter((e) => e.effectType === "block_services");
    const seatGross = seatDailyGrossIncome(sumProd, nationMod);
    out.push({
      id: s.id,
      nationId,
      nationName: WORLD_NATIONS[nationId].name,
      isHq: s.is_hq,
      nationMod,
      dailyIncome: Math.floor(
        seatGross * blockServicesIncomeMultiplier(blockEffects),
      ),
      dailyManagementCost: SEAT_DAILY_MANAGEMENT_COST,
      openedAt: s.opened_at.toISOString(),
    });
  }
  return out;
}

function financeFromParts(
  cash: number,
  seatDailyIncomes: readonly number[],
  employees: EmployeeRow[],
  seatCount: number,
  ledger: CompanyLedgerRow[],
  incomeMult = 1,
  stockBuybackReserve = 0,
): CompanyFinanceView {
  const gross = seatDailyIncomes.reduce((sum, n) => sum + n, 0);
  const dailyIncome = Math.floor(gross * incomeMult);
  const dailySalaries = employees.reduce(
    (sum, e) => sum + Math.max(0, e.daily_salary),
    0,
  );
  const dailySeatManagement = seatDailyManagementTotal(seatCount);
  const dailyExpenses = dailySalaries + dailySeatManagement;
  return {
    cash,
    stockBuybackReserve,
    dailyIncome,
    dailySalaries,
    dailySeatManagement,
    dailyExpenses,
    dailyNet: dailyIncome - dailyExpenses,
    recentLedger: ledger.map(
      (row): CompanyCashLedgerEntry => ({
        id: row.id,
        amount: Number(row.amount),
        balanceAfter: Number(row.balance_after),
        kind: row.kind,
        memo: row.memo,
        gameDay: row.game_day,
        createdAt: row.created_at.toISOString(),
      }),
    ),
  };
}

async function viewFromRows(
  company: CompanyRow,
  employees: EmployeeRow[],
  seats: SeatRow[],
  ledger: CompanyLedgerRow[],
  client?: PoolClient,
): Promise<PlayerCompanyView> {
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
  const sumProd = sumEmployeeProductivity(prods);
  const affinity = await getLiveAffinity(nationId, sectorId, client);
  const nationMod = await getLiveNationMod(nationId, sectorId, true, client);
  const cash = Number(company.cash);
  const seatCount = Math.max(1, seats.length);
  const effectsBySubject = await listAllActiveTemporaryEffectsGrouped(
    client ?? pool,
  );
  const seatList = await seatViews(
    seats,
    sectorId,
    sumProd,
    effectsBySubject,
    client,
  );
  const sabotageEffects = (
    effectsBySubject.get(temporaryEffectSubjectKey("company", company.id)) ??
    []
  ).filter((e) => e.effectType === "sabotage");
  const incomeMult = sabotageIncomeMultiplier(sabotageEffects);
  const sabotage =
    sabotageEffects.length > 0
      ? {
          activeCount: sabotageEffects.length,
          incomeMult,
          expiresAt:
            sabotageEffects
              .map((e) => e.expiresAt)
              .sort()[0] ?? null,
        }
      : null;
  const seatsOpenedCount = Math.max(
    1,
    Number(company.seats_opened_count ?? seatCount),
  );
  const negativeCash = buildNegativeCashStatus(
    cash,
    company.negative_since_game_day ?? null,
    Boolean(company.negative_warning_sent),
  );
  return {
    id: company.id,
    name: company.name,
    hqNationId: nationId,
    hqNationName: nation.name,
    sectorId,
    sectorName: sector.name,
    sectorSide: sector.side,
    foundedAt: company.founded_at.toISOString(),
    productivity: sumProd,
    nationMod,
    sectorAffinity: affinity,
    cash,
    employeeCap: employeeCapForSeatCount(seatCount),
    employeeCount: employees.length,
    seats: seatList,
    employees: employees.map((e) => ({
      accountId: e.account_id,
      nick: e.nick,
      productivity: e.productivity,
      lastProdGameDay: e.last_prod_game_day,
      isFounder: e.is_founder,
      dailySalary: e.daily_salary,
      absenceDays: e.absence_days,
    })),
    finance: financeFromParts(
      cash,
      seatList.map((s) => s.dailyIncome),
      employees,
      seatCount,
      ledger,
      incomeMult,
      Number(company.stock_buyback_reserve ?? 0),
    ),
    sabotage,
    seatsOpenedCount,
    negativeCash,
  };
}

function daysBetweenGameDays(fromDay: string, toDay: string): number {
  const [y1, m1, d1] = fromDay.split("-").map(Number);
  const [y2, m2, d2] = toDay.split("-").map(Number);
  const a = Date.UTC(y1!, m1! - 1, d1!);
  const b = Date.UTC(y2!, m2! - 1, d2!);
  return Math.round((b - a) / 86_400_000);
}

function buildNegativeCashStatus(
  cash: number,
  sinceGameDay: string | null,
  warningSent: boolean,
): CompanyNegativeCashStatus | null {
  if (!(cash < 0) || !sinceGameDay) return null;
  const today = getGlobalClock().gameDayUtc;
  const daysNegative = Math.max(0, daysBetweenGameDays(sinceGameDay, today) + 1);
  return {
    sinceGameDay,
    daysNegative,
    daysUntilClose: Math.max(0, COMPANY_NEGATIVE_CLOSE_DAYS - daysNegative),
    warningSent,
  };
}

async function loadSeats(
  client: PoolClient | typeof pool,
  companyId: string,
): Promise<SeatRow[]> {
  const { rows } = await client.query<SeatRow>(
    `SELECT id, company_id, nation_id, is_hq, opened_at
     FROM company_seats
     WHERE company_id = $1
     ORDER BY is_hq DESC, opened_at ASC`,
    [companyId],
  );
  return rows;
}

async function loadLedger(
  client: PoolClient | typeof pool,
  companyId: string,
  /** Enough rows for a multi-point balance line chart. */
  limit = 60,
): Promise<CompanyLedgerRow[]> {
  const { rows } = await client.query<CompanyLedgerRow>(
    `SELECT id, amount::text, balance_after::text, kind, memo,
            game_day::text, created_at
     FROM company_cash_ledger
     WHERE company_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [companyId, limit],
  );
  return rows;
}

async function loadEmployees(
  client: PoolClient | typeof pool,
  companyId: string,
): Promise<EmployeeRow[]> {
  const { rows } = await client.query<{
    company_id: string;
    account_id: string;
    productivity: number;
    last_prod_game_day: string | null;
    is_founder: boolean;
    daily_salary: string;
    absence_days: number;
    nick: string | null;
  }>(
    `SELECT e.company_id, e.account_id, e.productivity,
            e.last_prod_game_day::text, e.is_founder,
            e.daily_salary::text, e.absence_days,
            p.nick
     FROM company_employees e
     LEFT JOIN userfaces_profiles p ON p.account_id = e.account_id
     JOIN accounts a ON a.id = e.account_id
       AND a.anonymized_at IS NULL
     WHERE e.company_id = $1
     ORDER BY e.is_founder DESC, e.joined_at ASC`,
    [companyId],
  );
  return rows.map((row) => ({
    ...row,
    daily_salary: Number(row.daily_salary),
  }));
}

async function materializeCompanyView(
  company: CompanyRow,
): Promise<PlayerCompanyView> {
  const [employees, seats, ledger] = await Promise.all([
    loadEmployees(pool, company.id),
    loadSeats(pool, company.id),
    loadLedger(pool, company.id),
  ]);

  // Ensure HQ seat exists for legacy rows (migration should cover; belt+suspenders)
  if (seats.length === 0) {
    await pool.query(
      `INSERT INTO company_seats (company_id, nation_id, is_hq, opened_at)
       VALUES ($1, $2, TRUE, $3)
       ON CONFLICT (company_id, nation_id) DO NOTHING`,
      [company.id, company.hq_nation_id, company.founded_at],
    );
    const refreshed = await loadSeats(pool, company.id);
    return await viewFromRows(company, employees, refreshed, ledger);
  }

  return await viewFromRows(company, employees, seats, ledger);
}

export async function loadCompanyForOwner(
  accountId: string,
): Promise<PlayerCompanyView | null> {
  const { rows: companies } = await pool.query<CompanyRow>(
    `SELECT id, owner_account_id, name, hq_nation_id, sector_id, founded_at,
            cash::text, stock_buyback_reserve::text, seats_opened_count,
            negative_since_game_day::text, negative_warning_sent
     FROM player_companies WHERE owner_account_id = $1`,
    [accountId],
  );
  const company = companies[0];
  if (!company) return null;
  return materializeCompanyView(company);
}

/**
 * Prefer owned company (boss); else company where the account is an employee (read-only).
 */
export async function loadCompanyForViewer(
  accountId: string,
): Promise<{ company: PlayerCompanyView; canManage: boolean } | null> {
  const owned = await loadCompanyForOwner(accountId);
  if (owned) {
    return { company: owned, canManage: true };
  }

  const { rows: companies } = await pool.query<CompanyRow>(
    `SELECT c.id, c.owner_account_id, c.name, c.hq_nation_id, c.sector_id,
            c.founded_at, c.cash::text, c.stock_buyback_reserve::text,
            c.seats_opened_count,
            c.negative_since_game_day::text, c.negative_warning_sent
     FROM company_employees e
     JOIN player_companies c ON c.id = e.company_id
     WHERE e.account_id = $1
     ORDER BY e.joined_at ASC
     LIMIT 1`,
    [accountId],
  );
  const company = companies[0];
  if (!company) return null;
  return {
    company: await materializeCompanyView(company),
    canManage: company.owner_account_id === accountId,
  };
}

export async function loadIncomingApplications(
  companyId: string,
): Promise<CompanyApplicationView[]> {
  const { rows } = await pool.query<{
    id: string;
    company_id: string;
    company_name: string;
    applicant_account_id: string;
    applicant_nick: string | null;
    status: string;
    created_at: Date;
  }>(
    `SELECT a.id, a.company_id, c.name AS company_name,
            a.applicant_account_id, p.nick AS applicant_nick,
            a.status, a.created_at
     FROM company_job_applications a
     JOIN player_companies c ON c.id = a.company_id
     LEFT JOIN userfaces_profiles p ON p.account_id = a.applicant_account_id
     WHERE a.company_id = $1 AND a.status = 'pending'
       AND EXISTS (
         SELECT 1 FROM accounts aa
         WHERE aa.id = a.applicant_account_id AND aa.anonymized_at IS NULL
       )
     ORDER BY a.created_at ASC`,
    [companyId],
  );
  return rows.map((r) => ({
    id: r.id,
    companyId: r.company_id,
    companyName: r.company_name,
    applicantAccountId: r.applicant_account_id,
    applicantNick: r.applicant_nick,
    status: "pending" as const,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function loadMyApplications(
  accountId: string,
): Promise<CompanyApplicationView[]> {
  const { rows } = await pool.query<{
    id: string;
    company_id: string;
    company_name: string;
    applicant_account_id: string;
    applicant_nick: string | null;
    status: string;
    created_at: Date;
  }>(
    `SELECT a.id, a.company_id, c.name AS company_name,
            a.applicant_account_id, p.nick AS applicant_nick,
            a.status, a.created_at
     FROM company_job_applications a
     JOIN player_companies c ON c.id = a.company_id
     LEFT JOIN userfaces_profiles p ON p.account_id = a.applicant_account_id
     WHERE a.applicant_account_id = $1 AND a.status = 'pending'
     ORDER BY a.created_at ASC`,
    [accountId],
  );
  return rows.map((r) => ({
    id: r.id,
    companyId: r.company_id,
    companyName: r.company_name,
    applicantAccountId: r.applicant_account_id,
    applicantNick: r.applicant_nick,
    status: "pending" as const,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function loadEmployeeMembershipSummary(
  accountId: string,
): Promise<{ companyName: string; isFounder: boolean } | null> {
  const { rows } = await pool.query<{
    company_name: string;
    is_founder: boolean;
  }>(
    `SELECT c.name AS company_name, e.is_founder
     FROM company_employees e
     JOIN player_companies c ON c.id = e.company_id
     WHERE e.account_id = $1
     LIMIT 1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) return null;
  return { companyName: row.company_name, isFounder: row.is_founder };
}
