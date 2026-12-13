/**
 * Seed Stock&Tonic listings for every world_targets company (25 today).
 * Idempotent: skips ids that already have a listing row.
 *
 * Valuation cash = worldCompanyAvailableMoney(sec) — same Sec→money curve
 * used by scam/sync. Bank split / buyback reserve reuse player formulas;
 * IPO / fair price use STOCK_NPC_FAIR_VALUE_DIVISOR (CHOICE), not 1e6 shares.
 * The 70% non-bank float has no founder holder (illiquid until a later
 * design); bank float = stockIpoBankShares().
 */
import {
  STOCK_DIVIDEND_DEFAULT_FREQUENCY,
  STOCK_IPO_TOTAL_SHARES,
  stockIpoBankShares,
  stockIpoBuybackReserveFromCash,
  stockNpcFairValuePerShare,
  stockNpcIpoInitialPrice,
  worldCompanyAvailableMoney,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { recordPricePoint } from "./stockAndTonicViews.js";

export async function ensureNpcCompanyListings(): Promise<{
  created: number;
  totalWorldCompanies: number;
}> {
  const gameDay = getGlobalClock().gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: countRows } = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM world_targets WHERE kind = 'company'`,
    );
    const totalWorldCompanies = Number(countRows[0]?.n ?? 0);

    const { rows: companies } = await client.query<{
      id: string;
      label: string;
      sec_rating: number;
    }>(
      `SELECT wt.id, wt.label, wt.sec_rating
       FROM world_targets wt
       WHERE wt.kind = 'company'
         AND NOT EXISTS (
           SELECT 1 FROM stock_listings sl
           WHERE sl.world_target_id = wt.id
         )
       ORDER BY wt.label ASC
       FOR UPDATE OF wt`,
    );

    if (companies.length === 0) {
      await client.query("COMMIT");
      return { created: 0, totalWorldCompanies };
    }

    const bankShares = stockIpoBankShares(STOCK_IPO_TOTAL_SHARES);
    let created = 0;

    for (const company of companies) {
      const cash = worldCompanyAvailableMoney(company.sec_rating);
      const initialPrice = stockNpcIpoInitialPrice({ cash, netEma: 0 });
      const fair = stockNpcFairValuePerShare({ cash, netEma: 0 });
      const reserve = stockIpoBuybackReserveFromCash(cash);
      const freeCash = Math.max(0, cash - reserve);

      const { rows: listingRows } = await client.query<{ id: string }>(
        `INSERT INTO stock_listings (
           company_id, founder_account_id, status,
           listing_kind, world_target_id,
           company_name, sector_id,
           total_shares, bank_inventory, price, fair_value, net_ema,
           day_close_reference, listed_game_day, founder_sell_unlock_game_day,
           dividend_per_share, dividend_frequency,
           npc_free_cash, npc_buyback_reserve
         ) VALUES (
           NULL, NULL, 'listed',
           'npc', $1,
           $2, '',
           $3, $4, $5, $6, 0,
           $5, $7::date, $7::date,
           0, $8,
           $9, $10
         )
         ON CONFLICT (world_target_id) DO NOTHING
         RETURNING id`,
        [
          company.id,
          company.label,
          STOCK_IPO_TOTAL_SHARES,
          bankShares,
          initialPrice,
          fair,
          gameDay,
          STOCK_DIVIDEND_DEFAULT_FREQUENCY,
          freeCash,
          reserve,
        ],
      );
      const listingId = listingRows[0]?.id;
      if (!listingId) continue;
      await recordPricePoint(
        client,
        listingId,
        initialPrice,
        fair,
        "ipo",
        gameDay,
      );
      created += 1;
    }

    await client.query("COMMIT");
    return { created, totalWorldCompanies };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
