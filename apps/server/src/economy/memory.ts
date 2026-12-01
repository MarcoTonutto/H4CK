import {
  MEMORY_CAP_FIRST_SERVER,
  MEMORY_CAP_NO_SERVER,
  isMemoryFull,
  type MemoryStatus,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { query } from "../db/pool.js";

export interface MemoryRow {
  memory_cap: number;
  memory_used: number;
  has_server: boolean;
}

export function memoryStatusFromRow(row: MemoryRow): MemoryStatus {
  const full = isMemoryFull(row.memory_used, row.memory_cap);
  return {
    used: row.memory_used,
    cap: row.memory_cap,
    full,
    blocks: {
      stealData: full,
      newBackup: full,
      buyData: full,
      startAi: full,
    },
  };
}

export function expectedCap(hasServer: boolean): number {
  return hasServer ? MEMORY_CAP_FIRST_SERVER : MEMORY_CAP_NO_SERVER;
}

export async function getMemoryRow(accountId: string): Promise<MemoryRow> {
  const { rows } = await query<MemoryRow>(
    `SELECT memory_cap, memory_used, has_server
     FROM player_state
     WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }
  return row;
}

export async function getMemoryStatus(accountId: string): Promise<MemoryStatus> {
  return memoryStatusFromRow(await getMemoryRow(accountId));
}

/**
 * Throws 409 when memory is full — shared gate for Steal data / Backup / buy data.
 */
export function assertMemoryNotFull(
  row: MemoryRow,
  action: "stealData" | "newBackup" | "buyData" | "startAi",
): void {
  if (!isMemoryFull(row.memory_used, row.memory_cap)) return;
  const labels = {
    stealData: "Steal data",
    newBackup: "Backup",
    buyData: "Buy data",
    startAi: "Start AI",
  } as const;
  throw Object.assign(
    new Error(`Memory full — ${labels[action]} blocked until you free space`),
    { statusCode: 409, code: "MEMORY_FULL", action },
  );
}

export async function lockMemoryRow(
  client: PoolClient,
  accountId: string,
): Promise<MemoryRow> {
  const { rows } = await client.query<MemoryRow>(
    `SELECT memory_cap, memory_used, has_server
     FROM player_state
     WHERE account_id = $1
     FOR UPDATE`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }
  return row;
}

/**
 * Dev/test helper: set memory usage (H4CK packets not wired yet).
 * Keeps usage within cap.
 */
export async function setMemoryUsedForTests(
  client: PoolClient,
  accountId: string,
  used: number,
): Promise<MemoryRow> {
  const { rows } = await client.query<MemoryRow>(
    `UPDATE player_state
     SET memory_used = LEAST(memory_cap, GREATEST(0, $2::int)),
         updated_at = now()
     WHERE account_id = $1
     RETURNING memory_cap, memory_used, has_server`,
    [accountId, used],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Player state missing"), { statusCode: 500 });
  }
  return row;
}
