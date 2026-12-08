/**
 * Entrepeniour founding + Your company dashboard (alpha lock 2026-12-02).
 */

import { type IndustrySector, type IndustrySectorId } from "./sectors.js";
import {
  type WorldNation,
  type WorldNationId,
  nationModForSector,
} from "./world.js";
import type { EntrepeniourListingStatus } from "./stock-and-tonic.js";

/**
 * Founding a company is free. The Store unlock sink is
 * (`ENTREPENIOUR_PRICE`), not incorporation.
 */
export const COMPANY_FOUNDING_COST = 0;

export const EMPLOYEE_PROD_MIN = 1;
export const EMPLOYEE_PROD_BASE_CAP = 100;
export const EMPLOYEE_PROD_LOGIN_GAIN = 12;
export const EMPLOYEE_PROD_MISS_LOSS = 5;
export const EMPLOYEE_PROD_OVERDRIVE_GAIN = 1;

/** Initial headcount cap with HQ seat only (locked 2026-12-02). */
export const INITIAL_EMPLOYEE_CAP = 10;
/**
 * Each seat beyond HQ raises the headcount cap by this amount (locked).
 * HQ alone = 10; HQ + 1 branch = 15; no seat-count cap.
 */
export const EMPLOYEE_CAP_PER_EXTRA_SEAT = 5;

/** Flat daily management cost per seat (HQ included), paid from company cash. */
export const SEAT_DAILY_MANAGEMENT_COST = 10_000;
/**
 * Wallet cost for the first additional seat / branch (HQ is free with founding).
 * Each further seat costs × {@link SEAT_OPEN_COST_MULTIPLIER} of the previous
 * (10M → 30M → 90M → 270M …). Server computes from seat count; do not trust client.
 */
export const SEAT_OPEN_BASE_COST = 10_000_000;
export const SEAT_OPEN_COST_MULTIPLIER = 3;

/**
 * Wallet cost for the boss to move HQ to another existing seat
 * (locked 2026-12-07). Paid from the boss MoneyBank account.
 */
export const HQ_MOVE_COST = 10_000_000;

/**
 * Continuous game days (UTC midnight settle) with company cash below zero
 * before automatic company close (locked 2026-12-07).
 */
export const COMPANY_NEGATIVE_CLOSE_DAYS = 30;

/**
 * After this many continuous red game days, warn that auto-close is near
 * (7 days left when close threshold is 30).
 */
export const COMPANY_NEGATIVE_WARNING_DAYS = 23;

/**
 * Default / bounds for editable employee daily salaries (company expense).
 * Floor 0 allowed (locked 2026-12-02).
 * Per-person daily ceiling (Marco 2026-12-08): always up to
 * {@link COMPANY_SALARY_ALWAYS_ALLOWED}; above that,
 * {@link maxDailySalaryFromLookbackIncome}.
 * Applies to founder and employees, all player companies (listed or not).
 * No combat / extract gate (locked 2026-12-06).
 * Salaries are always paid in full even if company cash goes negative
 * (locked 2026-12-07).
 */
export const DEFAULT_EMPLOYEE_DAILY_SALARY = 100;
export const MIN_EMPLOYEE_DAILY_SALARY = 0;

/** Daily salary up to this amount is always allowed per person. */
export const COMPANY_SALARY_ALWAYS_ALLOWED = 10_000;

/**
 * Share of last-{@link COMPANY_SALARY_REVENUE_LOOKBACK_DAYS}-days gross income
 * that may raise the per-person daily salary ceiling above the always-allowed
 * floor. Per person (not split across headcount).
 */
export const COMPANY_SALARY_REVENUE_SHARE = 0.05;

/** Lookback window (game days, inclusive) for gross income (`kind=income`). */
export const COMPANY_SALARY_REVENUE_LOOKBACK_DAYS = 30;

/**
 * Per-person daily salary ceiling from lookback gross income.
 *
 * Interpretation (simplest, locked in code):
 * `avgDaily = sumIncomeLookback / 30`, then
 * `max(10_000, floor(0.05 × avgDaily × 30))`
 * ≡ `max(10_000, floor(0.05 × sumIncomeLookback))`.
 * `sumIncomeLookback` = Σ company_cash_ledger amounts with kind `income`
 * and game_day in the last 30 inclusive game days.
 */
export function maxDailySalaryFromLookbackIncome(
  incomeSumLastLookbackDays: number,
): number {
  const sum = Math.max(0, Math.floor(incomeSumLastLookbackDays));
  const fromRevenue = Math.floor(COMPANY_SALARY_REVENUE_SHARE * sum);
  return Math.max(COMPANY_SALARY_ALWAYS_ALLOWED, fromRevenue);
}

/**
 * Gross daily income per seat (FINAL economy, no leveling):
 * `floor(260 × seatProdSum^1.30 × seatNationMod)`.
 * `seatProdSum` = Σ employee_prod (company-wide). Total = sum of seat incomes.
 */
export const COMPANY_INCOME_PER_PROD = 260;
/** Exponent on seatProdSum before ×260 × nationMod. */
export const COMPANY_INCOME_PROD_EXPONENT = 1.3;

/** Minimum invest transfer from player wallet → company cash. */
export const MIN_COMPANY_INVEST = 1;

/** Canonical Store / docs spelling (intentional brand misspell of Entrepreneur). */
export const ENTREPENIOUR_CANONICAL = "Entrepeniour";

/**
 * Wrong spellings shown on home / app open — never the previous one.
 * Pool excludes the exact canonical when possible so chrome feels broken.
 */
export const ENTREPENIOUR_MISSPELLINGS = [
  "Entrepreniour",
  "Entrepenour",
  "Entreprenour",
  "Enterpeniour",
  "Entrepenier",
  "Entrepreniur",
  "Entrepeneur",
  "Entrepenueur",
  "Entrapeniour",
  "Entrepenioor",
  "Entrepaniour",
  "Intrepeniour",
  "Entrepenoir",
  "Entreprenior",
  "Entrepeniuor",
  "Entrepeniur",
  "Entrepreniuer",
  "Entrepeniuer",
  "Entrepeniouer",
  "Entrepeneour",
  "Entrepraneur",
  "Entrepeniowr",
  "Entrepneiour",
  "Entrpeniour",
  "Entrepreniour!",
  "Entrepeni0ur",
  "Entrepeniou",
  "Entreprenour",
  "Entrepeniourr",
  "Eentrepeniour",
] as const;

export function randomEntrepeniourSpelling(
  previous?: string | null,
): string {
  const pool = ENTREPENIOUR_MISSPELLINGS.filter((s) => s !== previous);
  const pickFrom = pool.length > 0 ? pool : ENTREPENIOUR_MISSPELLINGS;
  const idx = Math.floor(Math.random() * pickFrom.length);
  return pickFrom[idx]!;
}

/**
 * One game-day transition for a single employee.
 * Login ≤100: +12 (capped at 100). Login ≥100: +1 overdrive.
 * Miss while >100: snap to 100. Further / base misses: −5 (floor 1).
 */
export function applyEmployeeProductivityDay(
  current: number,
  attended: boolean,
): number {
  const prod = Math.max(EMPLOYEE_PROD_MIN, Math.floor(current));
  if (attended) {
    if (prod >= EMPLOYEE_PROD_BASE_CAP) {
      return prod + EMPLOYEE_PROD_OVERDRIVE_GAIN;
    }
    return Math.min(EMPLOYEE_PROD_BASE_CAP, prod + EMPLOYEE_PROD_LOGIN_GAIN);
  }
  if (prod > EMPLOYEE_PROD_BASE_CAP) {
    return EMPLOYEE_PROD_BASE_CAP;
  }
  return Math.max(EMPLOYEE_PROD_MIN, prod - EMPLOYEE_PROD_MISS_LOSS);
}

/** Apply N missed days in sequence (midnight catch-up). */
export function applyEmployeeMissedDays(
  current: number,
  missedDays: number,
): number {
  let prod = current;
  const n = Math.max(0, Math.floor(missedDays));
  for (let i = 0; i < n; i++) {
    prod = applyEmployeeProductivityDay(prod, false);
  }
  return prod;
}

/** Raw workforce productivity: Σ employee_prod (SUM, not average). */
export function sumEmployeeProductivity(
  employeeProds: readonly number[],
): number {
  if (employeeProds.length === 0) return 0;
  return employeeProds.reduce((a, b) => a + Math.max(0, b), 0);
}

/**
 * Modulated productivity for one nation/seat:
 * `(Σ employee_prod) × nationMod`. HQ nationMod includes ×1.5.
 */
export function companyProductivity(
  employeeProds: readonly number[],
  nationMod: number,
): number {
  const sum = sumEmployeeProductivity(employeeProds);
  if (sum <= 0) return 0;
  return Math.round(sum * nationMod * 1000) / 1000;
}

export function companyProductivityForHq(
  employeeProds: readonly number[],
  nationId: WorldNationId,
  sectorId: IndustrySectorId,
): number {
  return companyProductivity(
    employeeProds,
    nationModForSector(nationId, sectorId, true),
  );
}

/**
 * One seat's gross daily income:
 * `floor(260 × seatProdSum^1.30 × seatNationMod)`.
 */
export function seatDailyGrossIncome(
  seatProdSum: number,
  nationMod: number,
): number {
  if (!Number.isFinite(seatProdSum) || seatProdSum <= 0) return 0;
  if (!Number.isFinite(nationMod) || nationMod <= 0) return 0;
  return Math.floor(
    COMPANY_INCOME_PER_PROD *
      Math.pow(seatProdSum, COMPANY_INCOME_PROD_EXPONENT) *
      nationMod,
  );
}

/**
 * Wallet cost to open the next additional seat.
 * `seatsOpenedCount` is the lifetime open counter (HQ counts as 1; never
 * decreases when a seat is closed). First extra → 10M; each further ×3.
 */
export function nextSeatOpenCost(seatsOpenedCount: number): number {
  const opened = Math.max(1, Math.floor(seatsOpenedCount));
  const extraIndex = opened - 1;
  return Math.floor(
    SEAT_OPEN_BASE_COST * Math.pow(SEAT_OPEN_COST_MULTIPLIER, extraIndex),
  );
}

/**
 * Multinational income: each seat (incl. HQ) earns with its own nationMod
 * on the same seatProdSum^1.30 curve, then incomes are summed. No seat-count cap.
 */
export function companyDailyGrossIncomeFromSeats(
  seatProdSum: number,
  seatNationMods: readonly number[],
): number {
  if (seatNationMods.length === 0) return 0;
  return seatNationMods.reduce(
    (acc, mod) => acc + seatDailyGrossIncome(seatProdSum, mod),
    0,
  );
}

/**
 * Headcount cap from seat count (HQ counts as 1):
 * `INITIAL_EMPLOYEE_CAP + (seats − 1) × EMPLOYEE_CAP_PER_EXTRA_SEAT`.
 */
export function employeeCapForSeatCount(seatCount: number): number {
  const seats = Math.max(1, Math.floor(seatCount));
  return (
    INITIAL_EMPLOYEE_CAP +
    Math.max(0, seats - 1) * EMPLOYEE_CAP_PER_EXTRA_SEAT
  );
}

export function seatDailyManagementTotal(seatCount: number): number {
  return Math.max(0, Math.floor(seatCount)) * SEAT_DAILY_MANAGEMENT_COST;
}

export const COMPANY_NAME_MIN = 3;
export const COMPANY_NAME_MAX = 40;

export type CompanyCashLedgerKind =
  | "income"
  | "salaries"
  | "seat_management"
  | "invest"
  | "salary_payout"
  | "scam_loss"
  | "debt_settlement"
  | "company_close"
  | "ipo_proceeds"
  | "stock_buyback"
  | "stock_buyback_reserve_lock"
  | "stock_buyback_reserve_release"
  | "stock_dividend"
  | "stock_delist";

export interface CompanySeatView {
  id: string;
  nationId: WorldNationId;
  nationName: string;
  isHq: boolean;
  /** Precomputed nationMod for this seat (HQ includes ×1.5). */
  nationMod: number;
  /** Projected daily gross income for this seat alone. */
  dailyIncome: number;
  dailyManagementCost: number;
  openedAt: string;
}

/** Red-cash auto-close progress for the boss desk (null when cash ≥ 0). */
export interface CompanyNegativeCashStatus {
  /** First continuous game day the company stayed negative. */
  sinceGameDay: string;
  /** How many continuous UTC game days cash has been below zero. */
  daysNegative: number;
  /** Game days left before automatic close (0 = closes on this settle). */
  daysUntilClose: number;
  /** True after the mid-window warning was sent. */
  warningSent: boolean;
}

export interface CompanyCashLedgerEntry {
  id: string;
  amount: number;
  balanceAfter: number;
  kind: CompanyCashLedgerKind | string;
  memo: string;
  gameDay: string | null;
  createdAt: string;
}

export interface CompanyFinanceView {
  cash: number;
  /**
   * Locked Stock&Tonic bank buyback reserve (not usable for salaries/dividends).
   * Released into residual cash at delisting.
   */
  stockBuybackReserve: number;
  /** Projected gross income for the next settlement (server-authoritative). */
  dailyIncome: number;
  /** Sum of employee daily salaries. */
  dailySalaries: number;
  /** Sum of seat management costs. */
  dailySeatManagement: number;
  /** salaries + seat management. */
  dailyExpenses: number;
  /** income − expenses (can be negative). */
  dailyNet: number;
  /**
   * Per-person daily salary ceiling (founder and each employee).
   * Server-authoritative from last-30-days gross income.
   */
  maxDailySalaryPerPerson: number;
  /** Σ kind=income ledger amounts in the salary lookback window. */
  salaryLookbackIncomeTotal: number;
  recentLedger: CompanyCashLedgerEntry[];
}

/** Active production sabotage on the viewer's company (Entrepeniour). */
export interface CompanySabotageStatus {
  activeCount: number;
  /** Multiplier already applied to {@link CompanyFinanceView.dailyIncome}. */
  incomeMult: number;
  /** Soonest expiry among active sabotage effects (ISO), or null. */
  expiresAt: string | null;
}

export interface PlayerCompanyView {
  id: string;
  name: string;
  hqNationId: WorldNationId;
  hqNationName: string;
  sectorId: IndustrySectorId;
  sectorName: string;
  sectorSide: "right" | "left";
  foundedAt: string;
  /**
   * Σ employee prod (raw sum, server-authoritative).
   * Seat incomes apply nationMod separately — do not fold HQ mod in here.
   */
  productivity: number;
  /** Precomputed HQ nationMod — no formula text needed in UI. */
  nationMod: number;
  sectorAffinity: number;
  cash: number;
  employeeCap: number;
  employeeCount: number;
  seats: CompanySeatView[];
  employees: CompanyEmployeeView[];
  finance: CompanyFinanceView;
  /** Present when at least one production sabotage is active. */
  sabotage: CompanySabotageStatus | null;
  /**
   * Lifetime seat opens (HQ = 1). Drives next open price; closing a seat
   * does not lower this counter.
   */
  seatsOpenedCount: number;
  /** Present while company cash is negative. */
  negativeCash: CompanyNegativeCashStatus | null;
}

export interface CompanyEmployeeView {
  accountId: string;
  nick: string | null;
  productivity: number;
  lastProdGameDay: string | null;
  isFounder: boolean;
  dailySalary: number;
  absenceDays: number;
}

/** Compact listing for apply-to-join when the viewer has no company yet. */
export interface OpenCompanyListing {
  id: string;
  name: string;
  hqNationId: WorldNationId;
  hqNationName: string;
  sectorId: IndustrySectorId;
  sectorName: string;
  ownerNick: string | null;
  employeeCount: number;
  employeeCap: number;
  openSlots: number;
}

/**
 * Richer company card for WorkWorkWork search + rankings
 * (best by productivity, newest by foundedAt).
 */
export interface CompanyBoardListing extends OpenCompanyListing {
  /** Σ employee productivity (raw). */
  productivity: number;
  /** Projected daily gross income (all seats). */
  dailyIncome: number;
  foundedAt: string;
}

export type CompanyApplicationStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "cancelled";

export interface CompanyApplicationView {
  id: string;
  companyId: string;
  companyName: string;
  applicantAccountId: string;
  applicantNick: string | null;
  status: CompanyApplicationStatus;
  createdAt: string;
}

/** WorkWorkWork player-company board (search + rankings + applications). */
export interface WorkCompanyBoardResponse {
  query: string;
  /** Live name search hits (empty query → []). */
  searchResults: CompanyBoardListing[];
  /** Top companies by productivity. */
  bestCompanies: CompanyBoardListing[];
  /** Newest companies by foundedAt. */
  newCompanies: CompanyBoardListing[];
  myApplications: CompanyApplicationView[];
  /** True when the viewer already works at any player company. */
  employedAtPlayerCompany: boolean;
  /** True when the viewer owns a company (Entrepeniour boss). */
  ownsCompany: boolean;
  gameDayUtc: string;
}

/**
 * Read-only employee desk in WorkWorkWork (non-founder employment only).
 * Owners manage via Entrepeniour; founders are not shown this desk.
 */
export interface WorkEmployerDeskResponse {
  employed: boolean;
  canLeave: boolean;
  company: PlayerCompanyView | null;
  /**
   * Daily income ledger points for the oldschool period chart
   * (kind=income rows → balance field = amount that day).
   */
  incomeSeries: Array<{
    dayUtc: string;
    at: string;
    balance: number;
  }>;
  gameDayUtc: string;
  note: string;
}

export interface EntrepeniourStatusResponse {
  installed: boolean;
  money: number;
  foundingCost: number;
  foundingCostNow: number;
  accountantDiscount: boolean;
  /** Canonical brand for Store; UI chrome uses random misspellings client-side */
  brandCanonical: string;
  sectors: IndustrySector[];
  nations: WorldNation[];
  company: PlayerCompanyView | null;
  /**
   * True when the viewer is the company owner/founder.
   * Only the boss may edit salaries, invest, accept/reject applicants, fire, or open seats; others are read-only.
   */
  canManage: boolean;
  /** True when viewer is a non-founder employee of `company` (may Leave). */
  canLeave: boolean;
  /** Pending applications into the viewer's company (owner only). */
  incomingApplications: CompanyApplicationView[];
  /** Viewer's own pending applications (when not yet employed). */
  myApplications: CompanyApplicationView[];
  /**
   * @deprecated Join/search lives in WorkWorkWork. Always [] from Entrepeniour.
   */
  openCompanies: OpenCompanyListing[];
  /**
   * When the viewer is a non-founder employee, Entrepeniour is boss-only —
   * point them at WorkWorkWork for the employee desk.
   */
  employedElsewhere: boolean;
  employerName: string | null;
  gameDayUtc: string;
  canFound: boolean;
  /**
   * Wallet list price for the next extra seat (progressive: 10M × 3^n).
   * Based on lifetime `seatsOpenedCount` (closing a seat does not lower it).
   * Accountant discount may apply via `seatOpenCostNow`.
   */
  seatOpenCost: number;
  seatOpenCostNow: number;
  /** True when the viewer can afford `seatOpenCostNow` from wallet. */
  canAffordNextSeat: boolean;
  /** Wallet list price to move HQ to another existing seat. */
  hqMoveCost: number;
  hqMoveCostNow: number;
  /** True when the viewer can afford `hqMoveCostNow` from wallet. */
  canAffordHqMove: boolean;
  seatDailyManagementCost: number;
  initialEmployeeCap: number;
  employeeCapPerExtraSeat: number;
  /** Stock&Tonic listing / dividend controls for the boss desk. */
  stockListing: EntrepeniourListingStatus;
  note: string;
}

export interface FoundCompanyRequest {
  name: string;
  nationId: WorldNationId;
  sectorId: IndustrySectorId;
}

export interface SetEmployeeSalaryRequest {
  accountId: string;
  dailySalary: number;
}

export interface InvestCompanyRequest {
  amount: number;
}

export interface OpenSeatRequest {
  nationId: WorldNationId;
}

export interface CloseSeatRequest {
  seatId: string;
}

export interface MoveHqRequest {
  seatId: string;
}

export interface FireEmployeeRequest {
  accountId: string;
}

export interface ApplyToCompanyRequest {
  companyId: string;
}

export interface ApplicationActionRequest {
  applicationId: string;
}
