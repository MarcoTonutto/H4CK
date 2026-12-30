/**
 * Daily Scam limit on new players. The midnight balance and the money taken
 * today both come from the money ledger, the only path that moves wallet
 * money, so the reset happens exactly at midnight without a worker.
 */
import {
  NEW_PLAYER_SCAM_LIMIT_CODE,
  computeScamTake,
  exceedsNewPlayerScamLimit,
  isNewPlayerScamLimited,
  newPlayerScamDailyLimit,
  newPlayerScamLimitMessage,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { query } from "../db/pool.js";
import { playDaysSince } from "./newbie.js";

export interface NewPlayerScamBudget {
  balance: number;
  midnightBalance: number;
  limit: number;
  taken: number;
}

type Runner = Pick<PoolClient, "query">;
const poolRunner = { query } as unknown as Runner;

/** Returns null when the player is past the protected days. */
export async function loadNewPlayerScamBudget(
  victimId: string,
  db: Runner = poolRunner,
  now?: Date,
): Promise<NewPlayerScamBudget | null> {
  const { rows } = await db.query<{ created_at: Date; db_now: Date }>(
    `SELECT created_at, now() AS db_now FROM accounts WHERE id = $1`,
    [victimId],
  );
  const account = rows[0];
  if (!account) return null;
  // The transaction time also stamps the ledger row written for this Scam.
  const at = now ?? account.db_now;
  if (!isNewPlayerScamLimited(playDaysSince(account.created_at, at))) {
    return null;
  }

  // One statement keeps the balance and the ledger on the same snapshot.
  const { rows: moneyRows } = await db.query<{
    balance: string;
    net: string;
    taken: string;
  }>(
    `SELECT ps.money::text AS balance,
            COALESCE(SUM(l.amount), 0)::text AS net,
            COALESCE(-SUM(l.amount) FILTER (WHERE l.kind = 'scam_loss'), 0)::text AS taken
     FROM player_state ps
     LEFT JOIN money_ledger l
       ON l.account_id = ps.account_id AND l.created_at >= $2
     WHERE ps.account_id = $1
     GROUP BY ps.money`,
    [victimId, getGlobalClock(at).midnightUtc],
  );
  const money = moneyRows[0];
  if (!money) return null;
  const balance = Number(money.balance);
  const midnightBalance = Math.max(0, balance - Number(money.net));
  return {
    balance,
    midnightBalance,
    limit: newPlayerScamDailyLimit(midnightBalance),
    taken: Math.max(0, Number(money.taken)),
  };
}

/** Budget left once every Scam already running on this player has landed. */
async function projectRunningScams(
  db: Runner,
  victimId: string,
  budget: NewPlayerScamBudget,
): Promise<{ balance: number; taken: number }> {
  const { rows } = await db.query<{ reserved_packet_qty: number | null }>(
    `SELECT reserved_packet_qty FROM hack_jobs
     WHERE status = 'running' AND hack_type = 'scam'
       AND target_kind = 'player' AND target_id = $1
     ORDER BY ends_at`,
    [victimId],
  );
  let { balance, taken } = budget;
  for (const row of rows) {
    const take = computeScamTake(balance, Number(row.reserved_packet_qty ?? 0));
    balance -= take;
    taken += take;
  }
  return { balance, taken };
}

async function evaluateStart(
  db: Runner,
  victimId: string,
  packetQty: number,
): Promise<{ allowed: boolean; smallerScamFits: boolean }> {
  const budget = await loadNewPlayerScamBudget(victimId, db);
  if (!budget) return { allowed: true, smallerScamFits: true };
  const { balance, taken } = await projectRunningScams(db, victimId, budget);
  const fits = (qty: number) =>
    !exceedsNewPlayerScamLimit({
      limit: budget.limit,
      taken,
      take: computeScamTake(balance, qty),
    });
  if (fits(packetQty)) return { allowed: true, smallerScamFits: true };
  return {
    allowed: false,
    smallerScamFits: packetQty > 1 && taken < budget.limit && fits(1),
  };
}

export async function newPlayerScamFits(
  victimId: string,
  packetQty: number,
): Promise<boolean> {
  return (await evaluateStart(poolRunner, victimId, packetQty)).allowed;
}

/** Refuses the whole Scam at start. Call inside the start transaction. */
export async function assertNewPlayerScamAllowed(
  client: PoolClient,
  victimId: string,
  packetQty: number,
): Promise<void> {
  // An advisory lock serializes starts without locking a second wallet row,
  // which could deadlock when two players scam each other.
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtext('new_player_scam_limit'), hashtext($1))`,
    [victimId],
  );
  const verdict = await evaluateStart(client, victimId, packetQty);
  if (verdict.allowed) return;
  throw Object.assign(
    new Error(newPlayerScamLimitMessage(verdict.smallerScamFits)),
    { statusCode: 409, code: NEW_PLAYER_SCAM_LIMIT_CODE },
  );
}

/**
 * Final check when the Scam ends. The caller holds the victim's wallet lock.
 * Covers a balance that grew during the job and jobs that cross midnight.
 */
export async function newPlayerScamExceedsAtSettle(
  client: PoolClient,
  victimId: string,
  take: number,
): Promise<boolean> {
  const budget = await loadNewPlayerScamBudget(victimId, client);
  if (!budget) return false;
  return exceedsNewPlayerScamLimit({
    limit: budget.limit,
    taken: budget.taken,
    take,
  });
}
