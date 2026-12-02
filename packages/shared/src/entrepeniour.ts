/**
 * Entrepeniour founding + employee productivity (alpha lock 2026-12-02).
 */

import { type IndustrySector, type IndustrySectorId } from "./sectors.js";
import {
  type WorldNation,
  type WorldNationId,
  nationModForSector,
} from "./world.js";

/**
 * Founding a company is free. The 1M sink is the Store unlock
 * (`ENTREPENIOUR_PRICE`), not incorporation.
 */
export const COMPANY_FOUNDING_COST = 0;

export const EMPLOYEE_PROD_MIN = 1;
export const EMPLOYEE_PROD_BASE_CAP = 100;
export const EMPLOYEE_PROD_LOGIN_GAIN = 12;
export const EMPLOYEE_PROD_MISS_LOSS = 5;
export const EMPLOYEE_PROD_OVERDRIVE_GAIN = 1;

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

/**
 * company = (Σ employee_prod / N) × nationMod
 */
export function companyProductivity(
  employeeProds: readonly number[],
  nationMod: number,
): number {
  if (employeeProds.length === 0) return 0;
  const sum = employeeProds.reduce((a, b) => a + Math.max(0, b), 0);
  const avg = sum / employeeProds.length;
  return Math.round(avg * nationMod * 1000) / 1000;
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

export const COMPANY_NAME_MIN = 3;
export const COMPANY_NAME_MAX = 40;

export interface PlayerCompanyView {
  id: string;
  name: string;
  hqNationId: WorldNationId;
  hqNationName: string;
  sectorId: IndustrySectorId;
  sectorName: string;
  sectorSide: "right" | "left";
  foundedAt: string;
  /** Average employee prod × HQ nationMod */
  productivity: number;
  nationMod: number;
  sectorAffinity: number;
  employees: CompanyEmployeeView[];
}

export interface CompanyEmployeeView {
  accountId: string;
  nick: string | null;
  productivity: number;
  lastProdGameDay: string | null;
  isFounder: boolean;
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
  gameDayUtc: string;
  canFound: boolean;
  note: string;
}

export interface FoundCompanyRequest {
  name: string;
  nationId: WorldNationId;
  sectorId: IndustrySectorId;
}
