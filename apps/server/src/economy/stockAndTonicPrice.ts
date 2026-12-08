import {
  stockCompanyCapitalForValuation,
  stockFairValuePerShare,
  stockMidnightPriceStep,
  stockUpdateNetEma,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { recordPricePoint } from "./stockAndTonicViews.js";

/**
 * After a company finance day settles, update net EMA + fair value + price.
 * Hacks never touch price directly: they change income/cash first, then this runs.
 * Valuation capital = free cash + locked buyback reserve.
 */
export async function applyStockMidnightForCompany(
  client: PoolClient,
  companyId: string,
  dayNet: number,
  cashAfter: number,
  gameDay: string,
): Promise<void> {
  const { rows } = await client.query<{
    id: string;
    status: string;
    price: string;
    fair_value: string;
    net_ema: number;
    day_close_reference: string;
    total_shares: string;
  }>(
    `SELECT id, status, price::text, fair_value::text, net_ema,
            day_close_reference::text, total_shares::text
     FROM stock_listings
     WHERE company_id = $1 AND status = 'listed'
     FOR UPDATE`,
    [companyId],
  );
  const listing = rows[0];
  if (!listing) return;

  const { rows: reserveRows } = await client.query<{ reserve: string }>(
    `SELECT stock_buyback_reserve::text AS reserve
     FROM player_companies WHERE id = $1`,
    [companyId],
  );
  const reserve = Number(reserveRows[0]?.reserve ?? 0);

  const netEma = stockUpdateNetEma(listing.net_ema, dayNet);
  const fair = stockFairValuePerShare({
    cash: stockCompanyCapitalForValuation(cashAfter, reserve),
    netEma,
    totalShares: Number(listing.total_shares),
  });
  const noiseU01 =
    (Math.abs(
      hashString(`${listing.id}:${gameDay}`) % 10_000,
    ) +
      0.5) /
    10_000;
  const nextPrice = stockMidnightPriceStep({
    price: Number(listing.price),
    fair,
    dayCloseReference: Number(listing.day_close_reference),
    noiseU01,
  });

  await client.query(
    `UPDATE stock_listings
     SET net_ema = $2,
         fair_value = $3,
         price = $4,
         day_close_reference = $4,
         updated_at = now()
     WHERE id = $1`,
    [listing.id, netEma, fair, nextPrice],
  );
  await recordPricePoint(
    client,
    listing.id,
    nextPrice,
    fair,
    "midnight",
    gameDay,
  );
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
