import {
  COMPANY_FOUNDING_COST,
  EMPLOYEE_CAP_PER_EXTRA_SEAT,
  ENTREPENIOUR_CANONICAL,
  ENTREPENIOUR_PRICE,
  formatMoney,
  HQ_MOVE_COST,
  INDUSTRY_SECTOR_LIST,
  INDUSTRY_SECTORS,
  INITIAL_EMPLOYEE_CAP,
  SEAT_DAILY_MANAGEMENT_COST,
  WORLD_NATION_LIST,
  WORLD_NATIONS,
  companyDailyGrossIncomeFromSeats,
  employeeCapForSeatCount,
  isIndustrySectorId,
  isWorldNationId,
  nextSeatOpenCost,
  purchasePrice,
  type CompanyApplicationView,
  type CompanyBoardListing,
  type EntrepeniourStatusResponse,
  type WorkCompanyBoardResponse,
  type WorkEmployerDeskResponse,
  type WorldNationId,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { getLiveNationMod } from "./nationPrefs.js";
import { moneyLessThan } from "./moneySafe.js";
import { isAppInstalled } from "./store.js";
import { hasAccountantDiscount } from "./entrepeniourCash.js";
import {
  loadCompanyForOwner,
  loadCompanyForViewer,
  loadEmployeeMembershipSummary,
  loadIncomingApplications,
  loadMyApplications,
} from "./entrepeniourViews.js";
import { getEntrepeniourListingStatus } from "./stockAndTonicViews.js";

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
            CASE WHEN owner.anonymized_at IS NULL THEN uf.nick ELSE NULL END AS owner_nick,
            (SELECT COUNT(*)::text FROM company_employees e
              WHERE e.company_id = c.id) AS employee_count,
            (SELECT COUNT(*)::text FROM company_seats s
              WHERE s.company_id = c.id) AS seat_count,
            (SELECT COALESCE(SUM(e.productivity), 0)::text
              FROM company_employees e
              WHERE e.company_id = c.id) AS productivity
     FROM player_companies c
     LEFT JOIN userfaces_profiles uf ON uf.account_id = c.owner_account_id
     LEFT JOIN accounts owner ON owner.id = c.owner_account_id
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

export async function getEntrepeniourStatus(
  accountId: string,
): Promise<EntrepeniourStatusResponse> {
  const installed = await isAppInstalled(accountId, "entrepeniour");
  const accountantDiscount = await hasAccountantDiscount(accountId);
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const moneyText = rows[0]?.money ?? "0";
  const money = Number(moneyText);
  const foundingCostNow = purchasePrice(
    COMPANY_FOUNDING_COST,
    accountantDiscount,
  );
  const membership = installed ? await loadCompanyForViewer(accountId) : null;
  const clock = getGlobalClock();

  // Boss desk only: non-founder employees use WorkWorkWork.
  const canManage = membership?.canManage ?? false;
  const company = canManage ? (membership?.company ?? null) : null;
  const seatsOpenedForPrice = Math.max(
    1,
    company?.seatsOpenedCount ?? company?.seats.length ?? 1,
  );
  const seatOpenCost = nextSeatOpenCost(seatsOpenedForPrice);
  const seatOpenCostNow = purchasePrice(seatOpenCost, accountantDiscount);
  const hqMoveCost = HQ_MOVE_COST;
  const hqMoveCostNow = purchasePrice(hqMoveCost, accountantDiscount);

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

  const stockListing = await getEntrepeniourListingStatus(
    accountId,
    company
      ? {
          id: company.id,
          cash: company.cash,
          foundedAt: company.foundedAt,
        }
      : null,
  );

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
      installed &&
      !company &&
      !employedElsewhere &&
      !moneyLessThan(moneyText, foundingCostNow),
    seatOpenCost,
    seatOpenCostNow,
    canAffordNextSeat: !moneyLessThan(moneyText, seatOpenCostNow),
    hqMoveCost,
    hqMoveCostNow,
    canAffordHqMove: !moneyLessThan(moneyText, hqMoveCostNow),
    seatDailyManagementCost: SEAT_DAILY_MANAGEMENT_COST,
    initialEmployeeCap: INITIAL_EMPLOYEE_CAP,
    employeeCapPerExtraSeat: EMPLOYEE_CAP_PER_EXTRA_SEAT,
    stockListing,
    note: company
      ? "Your company desk: hire, fire, salaries, cashflow, invest, seats, and Stock&Tonic listing. Each nation seat earns from team productivity and nation bonus. Salaries pay all-or-nothing from company cash: if the treasury cannot cover everyone, nobody is paid that day."
      : employedElsewhere
        ? `You work at ${employerName ?? "a player company"}. Open WorkWorkWork for your employee desk. Entrepeniour is for founding and running your own company.`
        : `Found and manage your own company here. Search and join player companies in WorkWorkWork. Incorporation is free. Unlocking the app in Store costs ${formatMoney(ENTREPENIOUR_PRICE)}.`,
  };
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
        ? "You own this company: manage it in Entrepeniour."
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
