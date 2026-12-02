/**
 * Resolve player-founded companies as H4CK company targets.
 * Sec = 100 + Σ employee productivity (live from company_employees).
 */
import {
  companyTargetSecurity,
  playerCompanyDataStock,
  sumEmployeeProductivity,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { query } from "../db/pool.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function looksLikeUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export interface PlayerCompanyTargetRow {
  id: string;
  label: string;
  ownerAccountId: string;
  cash: number;
  productivitySum: number;
  employeeCount: number;
  dataStock: number;
  secTarget: number;
}

type Queryable = {
  query: PoolClient["query"];
};

async function runQuery<T extends Record<string, unknown>>(
  client: Queryable | undefined,
  sql: string,
  params: unknown[],
): Promise<T[]> {
  if (client) {
    const result = await client.query<T>(sql, params);
    return result.rows;
  }
  const result = await query<T>(sql, params);
  return result.rows;
}

export async function resolvePlayerCompanyTarget(
  companyId: string,
  opts: { client?: PoolClient } = {},
): Promise<PlayerCompanyTargetRow | null> {
  if (!looksLikeUuid(companyId)) return null;

  const companies = await runQuery<{
    id: string;
    name: string;
    owner_account_id: string;
    cash: string;
  }>(
    opts.client,
    `SELECT id::text, name, owner_account_id::text, cash::text
     FROM player_companies
     WHERE id = $1::uuid
     LIMIT 1`,
    [companyId],
  );
  const company = companies[0];
  if (!company) return null;

  const employees = await runQuery<{ productivity: number }>(
    opts.client,
    `SELECT productivity FROM company_employees WHERE company_id = $1::uuid`,
    [company.id],
  );
  const prods = employees.map((e) => e.productivity);
  const productivitySum = sumEmployeeProductivity(prods);
  const employeeCount = Math.max(1, employees.length);
  const secTarget = companyTargetSecurity(productivitySum);

  return {
    id: company.id,
    label: company.name,
    ownerAccountId: company.owner_account_id,
    cash: Number(company.cash),
    productivitySum,
    employeeCount,
    dataStock: playerCompanyDataStock(employeeCount),
    secTarget,
  };
}

export async function listPlayerCompanyTargets(opts: {
  excludeOwnerAccountId?: string;
  /** Case-insensitive name substring filter */
  q?: string;
  limit?: number;
  client?: PoolClient;
}): Promise<PlayerCompanyTargetRow[]> {
  const limit = Math.max(1, Math.min(200, opts.limit ?? 100));
  const params: unknown[] = [];
  const where: string[] = [];
  if (opts.excludeOwnerAccountId) {
    params.push(opts.excludeOwnerAccountId);
    where.push(`c.owner_account_id <> $${params.length}::uuid`);
  }
  const q = opts.q?.trim() ?? "";
  if (q) {
    params.push(q);
    where.push(`c.name ILIKE '%' || $${params.length} || '%'`);
  }
  params.push(limit);
  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const rows = await runQuery<{
    id: string;
    name: string;
    owner_account_id: string;
    cash: string;
    productivity_sum: string;
    employee_count: string;
  }>(
    opts.client,
    `SELECT c.id::text,
            c.name,
            c.owner_account_id::text,
            c.cash::text,
            COALESCE(SUM(e.productivity), 0)::text AS productivity_sum,
            COUNT(e.account_id)::text AS employee_count
     FROM player_companies c
     LEFT JOIN company_employees e ON e.company_id = c.id
     ${whereSql}
     GROUP BY c.id, c.name, c.owner_account_id, c.cash
     ORDER BY lower(c.name), c.id
     LIMIT $${params.length}`,
    params,
  );

  return rows.map((row) => {
    const productivitySum = Number(row.productivity_sum);
    const employeeCount = Math.max(1, Number(row.employee_count));
    return {
      id: row.id,
      label: row.name,
      ownerAccountId: row.owner_account_id,
      cash: Number(row.cash),
      productivitySum,
      employeeCount,
      dataStock: playerCompanyDataStock(employeeCount),
      secTarget: companyTargetSecurity(productivitySum),
    };
  });
}
