/**
 * BigBlackMarket virus bounties: buy orders for exact qty of ready viruses
 * of one type. Reuses listing TTL and 2%+2% fee helpers. Poster escrows
 * buyer total at post; cancel or expire refunds; fill is all or nothing.
 * Disk space is not required: a ready virus does not occupy Disk.
 */
import {
  MARKET_LISTING_TTL_DAYS,
  VIRUS_TYPE_NAMES,
  bigBlackMarketBuyerTotal,
  bigBlackMarketFee,
  bigBlackMarketSellerPayout,
  isVirusTypeId,
  formatMoney,
  type MarketVirusBounty,
  type VirusTypeId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "./ledger.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import { completeDueVirusWork } from "./virus.js";
import { loadLockKeys, clearVirusLock } from "./itemLock.js";

interface VirusBountyRow {
  id: string;
  poster_account_id: string;
  virus_type: VirusTypeId;
  qty: number;
  price: string;
  escrow_amount: string;
  status: "active" | "filled" | "expired" | "cancelled";
  created_at: Date;
  expires_at: Date;
  filled_at: Date | null;
  filler_account_id: string | null;
  poster_nick: string | null;
}

async function requireMarketInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "MARKET_NOT_INSTALLED" },
    );
  }
}

function bountyToView(
  row: VirusBountyRow,
  viewerId: string,
  viewerOwnedQty: number,
): MarketVirusBounty {
  return {
    id: row.id,
    posterAccountId: row.poster_account_id,
    posterNick: row.poster_nick ?? "Unknown",
    virusType: row.virus_type,
    virusName: VIRUS_TYPE_NAMES[row.virus_type],
    qty: row.qty,
    price: Number(row.price),
    status: row.status,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    mine: row.poster_account_id === viewerId,
    viewerOwnedQty,
  };
}

async function countReadyViruses(
  runner: PoolClient | typeof pool,
  accountId: string,
  virusType: VirusTypeId,
): Promise<number> {
  const { rows } = await runner.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n
     FROM viruses
     WHERE owner_account_id = $1
       AND virus_type = $2
       AND status = 'ready'`,
    [accountId, virusType],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function expireDueVirusBounties(
  client?: PoolClient,
): Promise<number> {
  const ownClient = !client;
  const runner = client ?? (await pool.connect());
  try {
    if (ownClient) await runner.query("BEGIN");

    const { rows } = await runner.query<{
      id: string;
      poster_account_id: string;
      escrow_amount: string;
      virus_type: VirusTypeId;
      qty: number;
    }>(
      `SELECT id, poster_account_id, escrow_amount::text, virus_type, qty
       FROM market_virus_bounties
       WHERE status = 'active'
         AND expires_at <= now()
       FOR UPDATE`,
    );

    for (const row of rows) {
      const escrow = Number(row.escrow_amount);
      await runner.query(
        `UPDATE market_virus_bounties SET status = 'expired' WHERE id = $1`,
        [row.id],
      );
      if (escrow > 0) {
        await applyMoneyDelta(
          runner,
          row.poster_account_id,
          escrow,
          "bounty_refund",
          `BigBlackMarket virus bounty expired · ${VIRUS_TYPE_NAMES[row.virus_type]} ×${formatMoney(Number(row.qty))}`,
        );
      }
    }

    if (ownClient) await runner.query("COMMIT");
    return rows.length;
  } catch (err) {
    if (ownClient) await runner.query("ROLLBACK");
    throw err;
  } finally {
    if (ownClient) runner.release();
  }
}

export async function listActiveVirusBounties(
  viewerId: string,
): Promise<MarketVirusBounty[]> {
  await completeDueVirusWork();
  await expireDueVirusBounties();
  const { rows } = await pool.query<VirusBountyRow>(
    `SELECT mb.*, uf.nick AS poster_nick
     FROM market_virus_bounties mb
     LEFT JOIN userfaces_profiles uf ON uf.account_id = mb.poster_account_id
     JOIN accounts poster ON poster.id = mb.poster_account_id
       AND poster.anonymized_at IS NULL
     WHERE mb.status = 'active'
       AND mb.expires_at > now()
     ORDER BY mb.created_at DESC`,
  );

  const ownedByType = new Map<VirusTypeId, number>();
  for (const row of rows) {
    if (ownedByType.has(row.virus_type)) continue;
    ownedByType.set(
      row.virus_type,
      await countReadyViruses(pool, viewerId, row.virus_type),
    );
  }

  return rows.map((row) =>
    bountyToView(row, viewerId, ownedByType.get(row.virus_type) ?? 0),
  );
}

export async function createMarketVirusBounty(
  accountId: string,
  virusType: string,
  qty: number,
  price: number,
): Promise<MarketVirusBounty> {
  await requireMarketInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);
  if (!isVirusTypeId(virusType)) {
    throw Object.assign(new Error("Unknown virus type"), { statusCode: 400 });
  }
  if (!Number.isInteger(price) || price < 0) {
    throw Object.assign(new Error("Price must be a non-negative integer"), {
      statusCode: 400,
    });
  }
  const wantQty = Math.max(0, Math.floor(qty));
  if (!Number.isInteger(wantQty) || wantQty <= 0) {
    throw Object.assign(new Error("Quantity must be a positive integer"), {
      statusCode: 400,
    });
  }

  const escrow = bigBlackMarketBuyerTotal(price);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueVirusBounties(client);
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        -escrow,
        "bounty_escrow",
        `BigBlackMarket virus bounty · ${VIRUS_TYPE_NAMES[virusType]} ×${formatMoney(wantQty)}`,
      );
    }
    const { rows } = await client.query<VirusBountyRow>(
      `INSERT INTO market_virus_bounties (
         poster_account_id, virus_type, qty, price, escrow_amount, status, expires_at
       ) VALUES (
         $1, $2, $3, $4, $5, 'active',
         now() + ($6::text || ' days')::interval
       )
       RETURNING *, NULL::text AS poster_nick`,
      [
        accountId,
        virusType,
        wantQty,
        price,
        escrow,
        String(MARKET_LISTING_TTL_DAYS),
      ],
    );
    await client.query("COMMIT");
    const nick = await pool.query<{ nick: string | null }>(
      `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
      [accountId],
    );
    return bountyToView(
      { ...rows[0]!, poster_nick: nick.rows[0]?.nick ?? null },
      accountId,
      0,
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelMarketVirusBounty(
  accountId: string,
  bountyId: string,
): Promise<{ ok: true }> {
  await requireMarketInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueVirusBounties(client);
    const { rows } = await client.query<{
      id: string;
      poster_account_id: string;
      status: string;
      escrow_amount: string;
      virus_type: VirusTypeId;
      qty: number;
    }>(
      `SELECT id, poster_account_id, status, escrow_amount::text, virus_type, qty
       FROM market_virus_bounties
       WHERE id = $1
       FOR UPDATE`,
      [bountyId],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Bounty not found"), { statusCode: 404 });
    }
    if (row.poster_account_id !== accountId) {
      throw Object.assign(new Error("Not your bounty"), { statusCode: 403 });
    }
    if (row.status !== "active") {
      throw Object.assign(new Error("Bounty is no longer active"), {
        statusCode: 409,
      });
    }
    await client.query(
      `UPDATE market_virus_bounties SET status = 'cancelled' WHERE id = $1`,
      [bountyId],
    );
    const escrow = Number(row.escrow_amount);
    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        escrow,
        "bounty_refund",
        `BigBlackMarket virus bounty cancelled · ${VIRUS_TYPE_NAMES[row.virus_type]} ×${formatMoney(Number(row.qty))}`,
      );
    }
    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function fillMarketVirusBounty(
  fillerId: string,
  bountyId: string,
): Promise<{ ok: true; paid: number; qty: number }> {
  await requireMarketInstalled(fillerId);
  await assertAccountNotPoliceLocked(fillerId);
  await completeDueVirusWork();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueVirusBounties(client);
    const { rows: bountyRows } = await client.query<{
      id: string;
      poster_account_id: string;
      virus_type: VirusTypeId;
      qty: number;
      price: string;
      escrow_amount: string;
      status: string;
      expires_at: Date;
    }>(
      `SELECT id, poster_account_id, virus_type, qty, price::text,
              escrow_amount::text, status, expires_at
       FROM market_virus_bounties
       WHERE id = $1
       FOR UPDATE`,
      [bountyId],
    );
    const bounty = bountyRows[0];
    if (!bounty) {
      throw Object.assign(new Error("Bounty not found"), { statusCode: 404 });
    }
    if (
      bounty.status !== "active" ||
      bounty.expires_at.getTime() <= Date.now()
    ) {
      throw Object.assign(new Error("Bounty is no longer available"), {
        statusCode: 409,
        code: "BOUNTY_GONE",
      });
    }
    if (bounty.poster_account_id === fillerId) {
      throw Object.assign(new Error("Cannot fill your own bounty"), {
        statusCode: 400,
      });
    }
    const { rows: posterRows } = await client.query<{
      anonymized_at: Date | null;
    }>(`SELECT anonymized_at FROM accounts WHERE id = $1`, [
      bounty.poster_account_id,
    ]);
    if (!posterRows[0] || posterRows[0].anonymized_at) {
      throw Object.assign(new Error("Bounty is no longer available"), {
        statusCode: 409,
        code: "BOUNTY_GONE",
      });
    }

    const virusLocks = await loadLockKeys(fillerId, "virus", client);
    const { rows: virusRows } = await client.query<{ id: string }>(
      `SELECT id FROM viruses
       WHERE owner_account_id = $1
         AND virus_type = $2
         AND status = 'ready'
       ORDER BY created_at ASC
       FOR UPDATE`,
      [fillerId, bounty.virus_type],
    );
    const unlocked = virusRows.filter((row) => !virusLocks.has(row.id));
    if (unlocked.length < bounty.qty) {
      throw Object.assign(
        new Error(
          virusRows.length >= bounty.qty
            ? "This item is locked. Unlock it from BigBlackMarket."
            : `Not enough ready viruses. Need ${formatMoney(bounty.qty)}, have ${formatMoney(unlocked.length)}`,
        ),
        {
          statusCode: virusRows.length >= bounty.qty ? 409 : 400,
          code: virusRows.length >= bounty.qty ? "ITEM_LOCKED" : "INSUFFICIENT_VIRUSES",
        },
      );
    }

    const ids = unlocked.slice(0, bounty.qty).map((row) => row.id);
    await client.query(
      `UPDATE viruses
       SET owner_account_id = $2, updated_at = now()
       WHERE id = ANY($1::uuid[])`,
      [ids, bounty.poster_account_id],
    );
    for (const id of ids) {
      await clearVirusLock(id, client);
    }

    const price = Number(bounty.price);
    const sellerPayout = bigBlackMarketSellerPayout(price);
    const sideFee = bigBlackMarketFee(price);
    if (sellerPayout > 0) {
      await applyMoneyDelta(
        client,
        fillerId,
        sellerPayout,
        "bounty_payout",
        `BigBlackMarket virus bounty · ${VIRUS_TYPE_NAMES[bounty.virus_type]} ×${formatMoney(Number(bounty.qty))}` +
          (sideFee > 0 ? ` (−${formatMoney(sideFee)} fee)` : ""),
      );
    }

    await client.query(
      `UPDATE market_virus_bounties
       SET status = 'filled', filled_at = now(), filler_account_id = $2
       WHERE id = $1`,
      [bountyId, fillerId],
    );
    await client.query("COMMIT");
    return { ok: true, paid: sellerPayout, qty: bounty.qty };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelClosedAccountVirusBounties(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  const { rows } = await client.query<{
    id: string;
    escrow_amount: string;
    virus_type: VirusTypeId;
    qty: number;
  }>(
    `SELECT id, escrow_amount::text, virus_type, qty
     FROM market_virus_bounties
     WHERE poster_account_id = $1 AND status = 'active'
     FOR UPDATE`,
    [accountId],
  );
  for (const row of rows) {
    await client.query(
      `UPDATE market_virus_bounties SET status = 'cancelled' WHERE id = $1`,
      [row.id],
    );
    const escrow = Number(row.escrow_amount);
    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        escrow,
        "bounty_refund",
        `BigBlackMarket virus bounty cancelled · ${VIRUS_TYPE_NAMES[row.virus_type]} ×${formatMoney(Number(row.qty))}`,
      );
    }
  }
}
