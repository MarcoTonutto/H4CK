import {
  COMPANY_FOUNDING_COST,
  COMPANY_NAME_MAX,
  COMPANY_NAME_MIN,
  DEFAULT_EMPLOYEE_DAILY_SALARY,
  EMPLOYEE_CAP_PER_EXTRA_SEAT,
  ENTREPENIOUR_CANONICAL,
  ENTREPENIOUR_EXTRACT_MIN_COMBAT,
  INDUSTRY_SECTOR_LIST,
  INDUSTRY_SECTORS,
  INITIAL_EMPLOYEE_CAP,
  MIN_COMPANY_INVEST,
  MIN_EMPLOYEE_DAILY_SALARY,
  SEAT_DAILY_MANAGEMENT_COST,
  WORLD_NATION_LIST,
  WORLD_NATIONS,
  applyEmployeeMissedDays,
  applyEmployeeProductivityDay,
  combatLevel,
  companyDailyGrossIncomeFromSeats,
  employeeCapForSeatCount,
  isIndustrySectorId,
  isWorldNationId,
  nextSeatOpenCost,
  purchasePrice,
  seatDailyGrossIncome,
  seatDailyManagementTotal,
  sumEmployeeProductivity,
  type CompanyApplicationView,
  type CompanyBoardListing,
  type CompanyCashLedgerEntry,
  type CompanyCashLedgerKind,
  type CompanyFinanceView,
  type CompanySeatView,
  type EntrepeniourStatusResponse,
  type IndustrySectorId,
  type PlayerCompanyView,
  type WorkCompanyBoardResponse,
  type WorkEmployerDeskResponse,
  type WorldNationId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { createNotification } from "../notifications/service.js";
import { applyMoneyDelta } from "./ledger.js";
import { getLiveAffinity, getLiveNationMod } from "./nationPrefs.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";

interface CompanyRow {
  id: string;
  owner_account_id: string;
  name: string;
  hq_nation_id: string;
  sector_id: string;
  founded_at: Date;
  cash: string;
}

interface EmployeeRow {
  company_id: string;
  account_id: string;
  productivity: number;
  last_prod_game_day: string | null;
  is_founder: boolean;
  daily_salary: number;
  absence_days: number;
  nick: string | null;
}

interface SeatRow {
  id: string;
  company_id: string;
  nation_id: string;
  is_hq: boolean;
  opened_at: Date;
}

interface CompanyLedgerRow {
  id: string;
  amount: string;
  balance_after: string;
  kind: string;
  memo: string;
  game_day: string | null;
  created_at: Date;
}

async function hasAccountantDiscount(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ active_job_id: string | null }>(
    `SELECT active_job_id FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.active_job_id === "accountant";
}

export async function applyCompanyCashDelta(
  client: PoolClient,
  companyId: string,
  amount: number,
  kind: CompanyCashLedgerKind | string,
  memo: string,
  gameDay: string | null = null,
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
  const balanceAfter = Number(row.cash);
  if (balanceAfter < 0) {
    throw Object.assign(new Error("Insufficient company funds"), {
      statusCode: 400,
    });
  }

  await client.query(
    `INSERT INTO company_cash_ledger
       (company_id, amount, balance_after, kind, memo, game_day)
     VALUES ($1, $2, $3, $4, $5, $6::date)`,
    [companyId, amount, balanceAfter, kind, memo, gameDay],
  );
  return { balanceAfter };
}

async function seatViews(
  seats: SeatRow[],
  sectorId: IndustrySectorId,
  sumProd: number,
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
    out.push({
      id: s.id,
      nationId,
      nationName: WORLD_NATIONS[nationId].name,
      isHq: s.is_hq,
      nationMod,
      dailyIncome: seatDailyGrossIncome(sumProd, nationMod),
      dailyManagementCost: SEAT_DAILY_MANAGEMENT_COST,
      openedAt: s.opened_at.toISOString(),
    });
  }
  return out;
}

function financeFromParts(
  cash: number,
  sumProd: number,
  seatMods: readonly number[],
  employees: EmployeeRow[],
  seatCount: number,
  ledger: CompanyLedgerRow[],
): CompanyFinanceView {
  const dailyIncome = companyDailyGrossIncomeFromSeats(sumProd, seatMods);
  const dailySalaries = employees.reduce(
    (sum, e) => sum + Math.max(0, e.daily_salary),
    0,
  );
  const dailySeatManagement = seatDailyManagementTotal(seatCount);
  const dailyExpenses = dailySalaries + dailySeatManagement;
  return {
    cash,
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
  const seatList = await seatViews(seats, sectorId, sumProd, client);
  const seatMods = seatList.map((s) => s.nationMod);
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
      sumProd,
      seatMods,
      employees,
      seatCount,
      ledger,
    ),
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
  const { rows } = await client.query<EmployeeRow>(
    `SELECT e.company_id, e.account_id, e.productivity,
            e.last_prod_game_day::text, e.is_founder,
            e.daily_salary, e.absence_days,
            p.nick
     FROM company_employees e
     LEFT JOIN userfaces_profiles p ON p.account_id = e.account_id
     WHERE e.company_id = $1
     ORDER BY e.is_founder DESC, e.joined_at ASC`,
    [companyId],
  );
  return rows;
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

async function loadCompanyForOwner(
  accountId: string,
): Promise<PlayerCompanyView | null> {
  const { rows: companies } = await pool.query<CompanyRow>(
    `SELECT id, owner_account_id, name, hq_nation_id, sector_id, founded_at,
            cash::text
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
async function loadCompanyForViewer(
  accountId: string,
): Promise<{ company: PlayerCompanyView; canManage: boolean } | null> {
  const owned = await loadCompanyForOwner(accountId);
  if (owned) {
    return { company: owned, canManage: true };
  }

  const { rows: companies } = await pool.query<CompanyRow>(
    `SELECT c.id, c.owner_account_id, c.name, c.hq_nation_id, c.sector_id,
            c.founded_at, c.cash::text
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

async function loadIncomingApplications(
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

async function loadMyApplications(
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

interface BoardCompanyRow {
  id: string;
  name: string;
  hq_nation_id: string;
  sector_id: string;
  owner_nick: string | null;
  employee_count: string;
  seat_count: string;
  productivity: string;
  founded_at: Date;
}

function boardListingFromRow(row: BoardCompanyRow): CompanyBoardListing | null {
  if (!isWorldNationId(row.hq_nation_id)) return null;
  if (!isIndustrySectorId(row.sector_id)) return null;
  const seatCount = Math.max(1, Number(row.seat_count) || 1);
  const employeeCount = Number(row.employee_count) || 0;
  const employeeCap = employeeCapForSeatCount(seatCount);
  const openSlots = Math.max(0, employeeCap - employeeCount);
  const productivity = Number(row.productivity) || 0;
  return {
    id: row.id,
    name: row.name,
    hqNationId: row.hq_nation_id,
    hqNationName: WORLD_NATIONS[row.hq_nation_id].name,
    sectorId: row.sector_id,
    sectorName: INDUSTRY_SECTORS[row.sector_id].name,
    ownerNick: row.owner_nick,
    employeeCount,
    employeeCap,
    openSlots,
    productivity,
    dailyIncome: 0,
    foundedAt: row.founded_at.toISOString(),
  };
}

async function attachSeatIncomes(
  listings: CompanyBoardListing[],
): Promise<CompanyBoardListing[]> {
  if (listings.length === 0) return listings;
  const ids = listings.map((l) => l.id);
  const { rows } = await pool.query<{
    company_id: string;
    nation_id: string;
    is_hq: boolean;
  }>(
    `SELECT company_id, nation_id, is_hq
     FROM company_seats
     WHERE company_id = ANY($1::uuid[])`,
    [ids],
  );
  const seatsByCompany = new Map<string, { nationId: string; isHq: boolean }[]>();
  for (const row of rows) {
    if (!isWorldNationId(row.nation_id)) continue;
    const list = seatsByCompany.get(row.company_id) ?? [];
    list.push({ nationId: row.nation_id, isHq: row.is_hq });
    seatsByCompany.set(row.company_id, list);
  }

  const out: CompanyBoardListing[] = [];
  for (const listing of listings) {
    const seats = seatsByCompany.get(listing.id) ?? [
      { nationId: listing.hqNationId, isHq: true },
    ];
    const mods: number[] = [];
    for (const s of seats) {
      mods.push(
        await getLiveNationMod(
          s.nationId as WorldNationId,
          listing.sectorId,
          s.isHq,
        ),
      );
    }
    out.push({
      ...listing,
      dailyIncome: companyDailyGrossIncomeFromSeats(listing.productivity, mods),
    });
  }
  return out;
}

async function loadCompanyBoardListings(opts: {
  excludeOwnerId?: string;
  nameQuery?: string;
  openSlotsOnly?: boolean;
  order: "new" | "best";
  limit: number;
}): Promise<CompanyBoardListing[]> {
  const params: unknown[] = [];
  const where: string[] = [];

  if (opts.excludeOwnerId) {
    params.push(opts.excludeOwnerId);
    where.push(`c.owner_account_id <> $${params.length}`);
  }
  if (opts.nameQuery && opts.nameQuery.trim().length > 0) {
    params.push(`%${opts.nameQuery.trim().toLowerCase()}%`);
    where.push(`lower(c.name) LIKE $${params.length}`);
  }

  const orderSql =
    opts.order === "best"
      ? `ORDER BY productivity DESC, c.founded_at DESC`
      : `ORDER BY c.founded_at DESC`;

  params.push(Math.max(1, Math.min(100, opts.limit)));
  const limitParam = `$${params.length}`;
  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const { rows } = await pool.query<BoardCompanyRow>(
    `SELECT c.id, c.name, c.hq_nation_id, c.sector_id, c.founded_at,
            uf.nick AS owner_nick,
            (SELECT COUNT(*)::text FROM company_employees e
              WHERE e.company_id = c.id) AS employee_count,
            (SELECT COUNT(*)::text FROM company_seats s
              WHERE s.company_id = c.id) AS seat_count,
            (SELECT COALESCE(SUM(e.productivity), 0)::text
              FROM company_employees e
              WHERE e.company_id = c.id) AS productivity
     FROM player_companies c
     LEFT JOIN userfaces_profiles uf ON uf.account_id = c.owner_account_id
     ${whereSql}
     ${orderSql}
     LIMIT ${limitParam}`,
    params,
  );

  const listings: CompanyBoardListing[] = [];
  for (const row of rows) {
    const listing = boardListingFromRow(row);
    if (!listing) continue;
    if (opts.openSlotsOnly && listing.openSlots <= 0) continue;
    listings.push(listing);
  }
  return attachSeatIncomes(listings);
}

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
  const membership = installed ? await loadCompanyForViewer(accountId) : null;
  const clock = getGlobalClock();

  // Boss desk only: non-founder employees use WorkWorkWork.
  const canManage = membership?.canManage ?? false;
  const company = canManage ? (membership?.company ?? null) : null;
  const seatCountForPrice = Math.max(1, company?.seats.length ?? 1);
  const seatOpenCost = nextSeatOpenCost(seatCountForPrice);
  const seatOpenCostNow = purchasePrice(seatOpenCost, accountantDiscount);

  let employedElsewhere = false;
  let employerName: string | null = null;
  if (membership && !canManage) {
    employedElsewhere = true;
    employerName = membership.company.name;
  } else if (!membership) {
    const employed = await loadEmployeeMembershipSummary(accountId);
    if (employed && !employed.isFounder) {
      employedElsewhere = true;
      employerName = employed.companyName;
    }
  }

  const incomingApplications =
    installed && canManage && company
      ? await loadIncomingApplications(company.id)
      : [];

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
    canManage,
    canLeave: false,
    incomingApplications,
    myApplications: [],
    openCompanies: [],
    employedElsewhere,
    employerName,
    gameDayUtc: clock.gameDayUtc,
    canFound:
      installed && !company && !employedElsewhere && money >= foundingCostNow,
    seatOpenCost,
    seatOpenCostNow,
    canAffordNextSeat: money >= seatOpenCostNow,
    seatDailyManagementCost: SEAT_DAILY_MANAGEMENT_COST,
    initialEmployeeCap: INITIAL_EMPLOYEE_CAP,
    employeeCapPerExtraSeat: EMPLOYEE_CAP_PER_EXTRA_SEAT,
    note: company
      ? "Your company desk: hire/fire, salaries, cashflow, invest, seats. Income = floor(260 × prod^1.30 × nationMod) per seat. Founder salary needs combat 9+ (no net % cap)."
      : employedElsewhere
        ? `You work at ${employerName ?? "a player company"}. Open WorkWorkWork for your employee desk. Entrepeniour is for founding and running your own company.`
        : "Found and manage your own company here. Search and join player companies in WorkWorkWork. Incorporation is free. The 1,000,000 sink is the Store unlock.",
  };
}

async function loadEmployeeMembershipSummary(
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

/** WorkWorkWork: search + best/new rankings for player companies. */
export async function getWorkCompanyBoard(
  accountId: string,
  query = "",
): Promise<WorkCompanyBoardResponse> {
  const clock = getGlobalClock();
  const q = query.trim().slice(0, 40);
  const membership = await loadEmployeeMembershipSummary(accountId);
  const ownsCompany = Boolean(membership?.isFounder) ||
    Boolean(await loadCompanyForOwner(accountId));
  const employedAtPlayerCompany = membership !== null;

  const [searchResults, bestCompanies, newCompanies, myApplications] =
    await Promise.all([
      q.length > 0
        ? loadCompanyBoardListings({
            nameQuery: q,
            order: "best",
            limit: 24,
          })
        : Promise.resolve([] as CompanyBoardListing[]),
      loadCompanyBoardListings({ order: "best", limit: 8 }),
      loadCompanyBoardListings({ order: "new", limit: 8 }),
      employedAtPlayerCompany
        ? Promise.resolve([] as CompanyApplicationView[])
        : loadMyApplications(accountId),
    ]);

  return {
    query: q,
    searchResults,
    bestCompanies,
    newCompanies,
    myApplications,
    employedAtPlayerCompany,
    ownsCompany,
    gameDayUtc: clock.gameDayUtc,
  };
}

/** WorkWorkWork: read-only employee desk + chart series. */
export async function getWorkEmployerDesk(
  accountId: string,
): Promise<WorkEmployerDeskResponse> {
  const clock = getGlobalClock();
  const membership = await loadCompanyForViewer(accountId);
  if (!membership || membership.canManage) {
    return {
      employed: false,
      canLeave: false,
      company: null,
      incomeSeries: [],
      gameDayUtc: clock.gameDayUtc,
      note: membership?.canManage
        ? "You own this company — manage it in Entrepeniour."
        : "You are not employed at a player company.",
    };
  }

  const company = membership.company;
  const incomeSeries = company.finance.recentLedger
    .filter((e) => e.kind === "income")
    .map((e) => ({
      dayUtc: e.gameDay ?? e.createdAt.slice(0, 10),
      at: e.createdAt,
      balance: e.amount,
    }))
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.dayUtc))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  return {
    employed: true,
    canLeave: true,
    company,
    incomeSeries,
    gameDayUtc: clock.gameDayUtc,
    note: "Employee desk (read-only). Leave anytime; only the owner hires, fires, edits pay, invests, or opens seats in Entrepeniour.",
  };
}

export type PlayerCompanyWorkRole = "none" | "employee" | "owner";

export async function getPlayerCompanyWorkRole(
  accountId: string,
): Promise<{
  role: PlayerCompanyWorkRole;
  companyName: string | null;
  canLeave: boolean;
}> {
  const owned = await loadCompanyForOwner(accountId);
  if (owned) {
    return { role: "owner", companyName: owned.name, canLeave: false };
  }
  const membership = await loadEmployeeMembershipSummary(accountId);
  if (membership && !membership.isFounder) {
    return {
      role: "employee",
      companyName: membership.companyName,
      canLeave: true,
    };
  }
  if (membership?.isFounder) {
    return {
      role: "owner",
      companyName: membership.companyName,
      canLeave: false,
    };
  }
  return { role: "none", companyName: null, canLeave: false };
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
         (owner_account_id, name, hq_nation_id, sector_id, cash)
       VALUES ($1, $2, $3, $4, 0)
       RETURNING id, owner_account_id, name, hq_nation_id, sector_id,
                 founded_at, cash::text`,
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

    // Founder wallet extract: combat gate on set; paid at midnight settle
    // (no net-% cap — company pays the set salary when cash allows).
    if (target.is_founder && dailySalary > 0) {
      const { rows: axisRows } = await client.query<{
        has_server: boolean;
        power_level: number;
        speed_level: number;
      }>(
        `SELECT has_server, power_level, speed_level
         FROM player_state WHERE account_id = $1`,
        [ownerAccountId],
      );
      const axis = axisRows[0];
      const cl = combatLevel(
        Boolean(axis?.has_server),
        axis?.power_level ?? 0,
        axis?.speed_level ?? 0,
      );
      if (cl < ENTREPENIOUR_EXTRACT_MIN_COMBAT) {
        throw Object.assign(
          new Error(
            `Founder salary requires combat level ${ENTREPENIOUR_EXTRACT_MIN_COMBAT}+ (min of CPU and Bandwidth). Yours is ${cl}.`,
          ),
          { statusCode: 400, code: "FOUNDER_COMBAT_GATE" },
        );
      }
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
              cash::text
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
    // compute progressive price from authoritative seat count.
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
    const currentSeatCount = Math.max(1, lockedSeats.length);
    const listPrice = nextSeatOpenCost(currentSeatCount);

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
    if (Number(state.money) < price) {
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
 * Midnight company cash settlement: +income, −salaries (paid to employees),
 * −seat management. Idempotent per game day via world_state.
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
  }>(
    `SELECT id, owner_account_id, name, hq_nation_id, sector_id, cash::text
     FROM player_companies
     FOR UPDATE`,
  );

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
    const seatMods: number[] = [];
    for (const s of seatRows) {
      if (!isWorldNationId(s.nation_id)) {
        seatMods.push(0);
        continue;
      }
      seatMods.push(
        await getLiveNationMod(s.nation_id, sectorId, s.is_hq, client),
      );
    }
    const income = companyDailyGrossIncomeFromSeats(sumProd, seatMods);
    let cash = Number(company.cash);

    if (income > 0) {
      const { balanceAfter } = await applyCompanyCashDelta(
        client,
        company.id,
        income,
        "income",
        `Daily income (Σprod ${sumProd} across ${seatCount} seat${seatCount === 1 ? "" : "s"})`,
        gameDay,
      );
      cash = balanceAfter;
    }

    const management = seatDailyManagementTotal(seatCount);
    if (management > 0 && cash > 0) {
      const charge = Math.min(cash, management);
      if (charge > 0) {
        const { balanceAfter } = await applyCompanyCashDelta(
          client,
          company.id,
          -charge,
          "seat_management",
          `Seat management (${seatCount} seat${seatCount === 1 ? "" : "s"})`,
          gameDay,
        );
        cash = balanceAfter;
      }
    }

    const { rows: ownerAxis } = await client.query<{
      has_server: boolean;
      power_level: number;
      speed_level: number;
    }>(
      `SELECT has_server, power_level, speed_level
       FROM player_state WHERE account_id = $1`,
      [company.owner_account_id],
    );
    const ownerCombat = combatLevel(
      Boolean(ownerAxis[0]?.has_server),
      ownerAxis[0]?.power_level ?? 0,
      ownerAxis[0]?.speed_level ?? 0,
    );
    const founderCanExtract =
      ownerCombat >= ENTREPENIOUR_EXTRACT_MIN_COMBAT;

    const nonFounders = employees.filter((e) => !e.is_founder);
    const founders = employees.filter((e) => e.is_founder);
    const nonFounderSalaryTotal = nonFounders.reduce(
      (sum, e) => sum + Math.max(0, e.daily_salary),
      0,
    );

    // Pay non-founder employees first (pro-rate if treasury short).
    if (nonFounderSalaryTotal > 0 && cash > 0) {
      const payable = Math.min(cash, nonFounderSalaryTotal);
      for (const emp of nonFounders) {
        if (emp.daily_salary <= 0) continue;
        const share =
          nonFounderSalaryTotal === payable
            ? emp.daily_salary
            : Math.floor((emp.daily_salary / nonFounderSalaryTotal) * payable);
        if (share <= 0) continue;
        const { balanceAfter } = await applyCompanyCashDelta(
          client,
          company.id,
          -share,
          "salaries",
          `Salary → employee`,
          gameDay,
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
          share,
          "company_salary",
          `Salary from ${company.name}`,
        );
      }
    }

    // Founder extract: combat gate only; pays set salary up to company cash.
    // Non-founder salaries above already paid without combat gate (known).
    for (const emp of founders) {
      if (!founderCanExtract || emp.daily_salary <= 0 || cash <= 0) continue;
      const due = Math.min(emp.daily_salary, cash);
      if (due <= 0) continue;
      const { balanceAfter } = await applyCompanyCashDelta(
        client,
        company.id,
        -due,
        "salaries",
        `Founder salary`,
        gameDay,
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

    settled += 1;
  }
  return settled;
}

function daysBetween(fromDay: string, toDay: string): number {
  const [y1, m1, d1] = fromDay.split("-").map(Number);
  const [y2, m2, d2] = toDay.split("-").map(Number);
  const a = Date.UTC(y1!, m1! - 1, d1!);
  const b = Date.UTC(y2!, m2! - 1, d2!);
  return Math.round((b - a) / 86_400_000);
}
