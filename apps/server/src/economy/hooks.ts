/**
 * Authoritative memory gates + H4CK / BigBlackMarket / AI entry points.
 */
import { startHack } from "../h4ck/service.js";
import { attemptStartAi as startAiGate } from "../h4ck/service.js";
import { buyMarketListing } from "./market.js";
import { buyVirusListing } from "./virus.js";
import { assertMemoryNotFull, getMemoryRow } from "./memory.js";
import { isAppInstalled } from "./store.js";
import { formatMoney } from "@h4ck/shared";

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
        "Disk has free space. Install H4CK from Store to start Steal data.",
    };
  }

  const resolvedTargetId = targetId ?? "npc-duna-the-dog";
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

/**
 * Purchase a BigBlackMarket listing (requires install + free memory ≥ qty).
 * Early memory-full gate keeps Store/ServerHub smoke behaviour when listing is a stub.
 */
export async function attemptBuyData(
  accountId: string,
  opts: { listingId?: string; qty?: number } = {},
): Promise<{
  ok: true;
  paid: number;
  balanceAfter: number;
  qty: number;
  packetId: string;
  message: string;
}> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403 },
    );
  }

  const mem = await getMemoryRow(accountId);
  assertMemoryNotFull(mem, "buyData");

  if (!opts.listingId) {
    throw Object.assign(new Error("listingId is required"), {
      statusCode: 400,
    });
  }

  try {
    const result = await buyMarketListing(accountId, opts.listingId);
    return {
      ...result,
      message: `Bought ${formatMoney(result.qty)} data for ${formatMoney(result.paid)}`,
    };
  } catch (err) {
    const status =
      err && typeof err === "object" && "statusCode" in err
        ? Number((err as { statusCode: number }).statusCode)
        : 0;
    if (status !== 404) throw err;
    const bought = await buyVirusListing(accountId, opts.listingId, "market");
    if (!bought) throw err;
    const { rows } = await (
      await import("../db/pool.js")
    ).pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    return {
      ok: true as const,
      paid: 0,
      balanceAfter: Number(rows[0]?.money ?? 0),
      qty: 0,
      packetId: opts.listingId,
      message: "Bought listing",
    };
  }
}

export async function attemptStartAi(
  accountId: string,
  agentId?: string,
): Promise<{ ok: true; deferred: true; message: string }> {
  return startAiGate(accountId, agentId);
}
