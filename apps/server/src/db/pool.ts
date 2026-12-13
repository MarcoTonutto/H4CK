import pg from "pg";
import { config } from "../config.js";

const { Pool } = pg;

/** CHOICE: 20 vs Postgres production max_connections 40 (room for worker). */
const POOL_MAX = 20;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 15_000,
});

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  return pool.query<T>(text, params);
}
