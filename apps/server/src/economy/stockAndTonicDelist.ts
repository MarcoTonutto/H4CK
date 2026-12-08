import { stockDelistRefundPerShare } from "@h4ck/shared";
import type { PoolClient } from "pg";
import { applyMoneyDelta } from "./ledger.js";
import {
  applyCompanyCashDelta,
  releaseBuybackReserveToCash,
} from "./entrepeniourCash.js";
import { moneyBigInt } from "./moneySafe.js";

/**
 * Pro-rata residual cash refund to shareholders, then mark listing delisted.
 * Call inside the company auto-close transaction BEFORE deleting the company.
 * Listing row + price/dividend history stay as an archive (company_id SET NULL
 * on company delete; no CASCADE wipe of history).
 *
 * Buyback reserve is released into free cash first, then residual =
 * max(0, company cash). Negative cash → no refund.
 */
export async function delistCompanyWithRefundInTransaction(
  client: PoolClient,
  company: { id: string; name: string; cash: string },
  gameDay: string,
): Promise<{ refunded: number; holders: number }> {
  const { rows: listingRows } = await client.query<{
    id: string;
    total_shares: string;
    status: string;
  }>(
    `SELECT id, total_shares::text, status
     FROM stock_listings
     WHERE company_id = $1
     FOR UPDATE`,
    [company.id],
  );
  const listing = listingRows[0];
  if (!listing || listing.status !== "listed") {
    return { refunded: 0, holders: 0 };
  }

  await releaseBuybackReserveToCash(client, company.id, gameDay);
  const { rows: cashRows } = await client.query<{ cash: string }>(
    `SELECT cash::text FROM player_companies WHERE id = $1`,
    [company.id],
  );
  const cashText = cashRows[0]?.cash ?? company.cash;

  const cashBi = moneyBigInt(cashText);
  const residual = cashBi > 0n ? cashBi : 0n;
  const perShare = stockDelistRefundPerShare({
    residualCash: Number(residual),
    totalShares: Number(listing.total_shares),
  });

  const { rows: holders } = await client.query<{
    account_id: string;
    shares: string;
  }>(
    `SELECT account_id, shares::text FROM stock_holdings
     WHERE listing_id = $1 AND shares > 0
     FOR UPDATE`,
    [listing.id],
  );

  let totalRefunded = 0;
  if (perShare > 0) {
    for (const h of holders) {
      const amount = Number(BigInt(h.shares) * BigInt(perShare));
      if (amount <= 0) continue;
      totalRefunded += amount;
      await client.query(
        `INSERT INTO player_state (account_id) VALUES ($1)
         ON CONFLICT DO NOTHING`,
        [h.account_id],
      );
      await applyMoneyDelta(
        client,
        h.account_id,
        amount,
        "stock_delist_refund",
        `Stock&Tonic delist refund · ${company.name}`,
      );
    }
    if (totalRefunded > 0) {
      await applyCompanyCashDelta(
        client,
        company.id,
        -totalRefunded,
        "stock_delist",
        `Stock&Tonic delist refunds`,
        gameDay,
      );
    }
  }

  await client.query(
    `UPDATE stock_listings
     SET status = 'delisted',
         company_name = $3,
         delisted_at = now(),
         delisted_game_day = $2::date,
         bank_inventory = 0,
         updated_at = now()
     WHERE id = $1`,
    [listing.id, gameDay, company.name],
  );
  await client.query(
    `UPDATE stock_holdings SET shares = 0, updated_at = now()
     WHERE listing_id = $1`,
    [listing.id],
  );

  return { refunded: totalRefunded, holders: holders.length };
}
