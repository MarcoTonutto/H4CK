/**
 * Authoritative memory gates + H4CK / BigBlackMarket / AI entry points.
 */
import { pool } from "../db/pool.js";
import { startHack } from "../h4ck/service.js";
import { attemptStartAi as startAiGate } from "../h4ck/service.js";
import {
  assertMemoryNotFull,
  getMemoryRow,
  lockMemoryRow,
} from "./memory.js";
import { isAppInstalled } from "./store.js";

/**
 * Starts a Steal data job when memory has space.
 * `targetId` may be a world target id, player UUID, or UserFaces nick.
 * Defaults to the easiest NPC seed when omitted (compat with older callers).
 */
export async function attemptStealData(
  accountId: string,
  targetId?: string,
): Promise<{
  ok: true;
  deferred?: boolean;
  message?: string;
  jobId?: string;
  endsAt?: string;
}> {
  const mem = await getMemoryRow(accountId);
  assertMemoryNotFull(mem, "stealData");

  const installed = await isAppInstalled(accountId, "h4ck");
  if (!installed) {
    // Preserve pre-H4CK-app gate behaviour for ServerHub smoke callers
    return {
      ok: true,
      deferred: true,
      message:
        "Memory has free space. Install H4CK from Store to start Steal data.",
    };
  }

  const resolvedTargetId = targetId ?? "npc-cafe-wifi";
  let targetKind: "npc" | "company" | "state" | "player" = "npc";
  if (resolvedTargetId.startsWith("company-")) targetKind = "company";
  else if (resolvedTargetId.startsWith("state-")) targetKind = "state";
  else if (!resolvedTargetId.startsWith("npc-")) targetKind = "player";

  const job = await startHack(accountId, {
    hackType: "steal_data",
    targetId: resolvedTargetId,
    targetKind,
  });

  return {
    ok: true,
    jobId: job.id,
    endsAt: job.endsAt,
    message: `Steal data started on ${job.targetLabel}`,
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

export async function attemptStartAi(
  accountId: string,
  agentId?: string,
): Promise<{ ok: true; deferred: true; message: string }> {
  return startAiGate(accountId, agentId);
}
