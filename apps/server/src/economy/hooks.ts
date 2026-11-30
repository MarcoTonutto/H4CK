/**
 * Authoritative memory gates for actions that H4CK / BigBlackMarket
 * will fully implement later. These hooks already refuse when memory is full.
 */
import { pool } from "../db/pool.js";
import {
  assertMemoryNotFull,
  getMemoryRow,
  lockMemoryRow,
} from "./memory.js";
import { isAppInstalled } from "./store.js";

export async function attemptStealData(
  accountId: string,
  _targetId?: string,
): Promise<{ ok: true; deferred: true; message: string }> {
  const mem = await getMemoryRow(accountId);
  assertMemoryNotFull(mem, "stealData");

  // H4CK job loop not wired in this slice — gate only.
  return {
    ok: true,
    deferred: true,
    message:
      "Memory has free space. Steal data job loop lands in the H4CK slice.",
  };
}

export async function attemptBuyData(
  accountId: string,
  opts: { listingId?: string; qty?: number } = {},
): Promise<{ ok: true; deferred: true; message: string }> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed — buy it from Store"),
      { statusCode: 403 },
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mem = await lockMemoryRow(client, accountId);
    assertMemoryNotFull(mem, "buyData");
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const qtyNote =
    opts.qty !== undefined ? ` (requested qty ${opts.qty})` : "";
  const listingNote = opts.listingId
    ? ` listing=${opts.listingId}`
    : " (no listing yet)";

  return {
    ok: true,
    deferred: true,
    message: `Memory has free space. P2P buy lands with full BigBlackMarket${listingNote}${qtyNote}.`,
  };
}
