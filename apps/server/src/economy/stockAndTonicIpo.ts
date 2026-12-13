import {
  STOCK_DIVIDEND_DEFAULT_FREQUENCY,
  STOCK_FOUNDER_SELL_LOCK_DAYS,
  STOCK_IPO_TOTAL_SHARES,
  stockFairValuePerShare,
  stockIpoBankShares,
  stockIpoBuybackReserveFromCash,
  stockIpoFounderShares,
  stockIpoInitialPrice,
  type StockListingView,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { lockBuybackReserveFromCash } from "./entrepeniourCash.js";
import {
  addGameDays,
  evaluateIpoEligibility,
  listingViewFromRow,
  loadListingByCompanyId,
  recordPricePoint,
} from "./stockAndTonicViews.js";
import type { StockListingRow } from "./stockAndTonicTypes.js";

/**
 * Boss-only: list the player company on Stock&Tonic.
 * Creates total shares, assigns founder lockup shares, puts bank float
 * into limited inventory. Locks buyback reserve = bank-share % of IPO cash
 * (separate from free cash). Primary sales still credit free company cash.
 */
export async function goPublic(ownerAccountId: string): Promise<{
  ok: true;
  listing: StockListingView;
}> {
  const gameDay = getGlobalClock().gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: companyRows } = await client.query<{
      id: string;
      name: string;
      owner_account_id: string;
      cash: string;
      founded_at: Date;
      sector_id: string;
    }>(
      `SELECT id, name, owner_account_id, cash::text, founded_at, sector_id
       FROM player_companies
       WHERE owner_account_id = $1
       FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companyRows[0];
    if (!company) {
      throw Object.assign(new Error("No company to list"), { statusCode: 400 });
    }

    const existing = await loadListingByCompanyId(company.id, client);
    const eligibility = evaluateIpoEligibility({
      cash: Number(company.cash),
      foundedAt: company.founded_at,
      gameDayUtc: gameDay,
      alreadyListed: existing != null,
    });
    if (!eligibility.canGoPublic) {
      throw Object.assign(
        new Error(eligibility.blockedReason ?? "Cannot go public"),
        { statusCode: 400 },
      );
    }

    const cash = Number(company.cash);
    // Price from full cash before lock; then carve bank-share % into reserve.
    const initialPrice = stockIpoInitialPrice({ cash, netEma: 0 });
    const fair = stockFairValuePerShare({ cash, netEma: 0 });
    const bankShares = stockIpoBankShares(STOCK_IPO_TOTAL_SHARES);
    const founderShares = stockIpoFounderShares(STOCK_IPO_TOTAL_SHARES);
    const unlockDay = addGameDays(gameDay, STOCK_FOUNDER_SELL_LOCK_DAYS);
    const reserveLock = stockIpoBuybackReserveFromCash(cash);
    let reserveAfter = 0;
    if (reserveLock > 0) {
      const locked = await lockBuybackReserveFromCash(
        client,
        company.id,
        reserveLock,
        gameDay,
      );
      reserveAfter = locked.reserveAfter;
    }

    const { rows: listingRows } = await client.query<StockListingRow>(
      `INSERT INTO stock_listings (
         company_id, founder_account_id, status,
         company_name, sector_id,
         total_shares, bank_inventory, price, fair_value, net_ema,
         day_close_reference, listed_game_day, founder_sell_unlock_game_day,
         dividend_per_share, dividend_frequency
       ) VALUES (
         $1, $2, 'listed',
         $10, $11,
         $3, $4, $5, $6, 0,
         $5, $7::date, $8::date,
         0, $9
       )
       RETURNING
         id, company_id, founder_account_id, status,
         total_shares::text, bank_inventory::text, price::text,
         fair_value::text, net_ema, day_close_reference::text,
         listed_at, listed_game_day::text, founder_sell_unlock_game_day::text,
         delisted_at, delisted_game_day::text,
         dividend_per_share::text, dividend_frequency,
         dividend_value_locked_until::text, last_auto_dividend_game_day::text,
         company_name, sector_id`,
      [
        company.id,
        ownerAccountId,
        STOCK_IPO_TOTAL_SHARES,
        bankShares,
        initialPrice,
        fair,
        gameDay,
        unlockDay,
        STOCK_DIVIDEND_DEFAULT_FREQUENCY,
        company.name,
        company.sector_id,
      ],
    );
    const listingRow = listingRows[0]!;

    await client.query(
      `INSERT INTO stock_holdings (listing_id, account_id, shares, avg_cost)
       VALUES ($1, $2, $3, $4)`,
      [listingRow.id, ownerAccountId, founderShares, initialPrice],
    );

    await recordPricePoint(
      client,
      listingRow.id,
      initialPrice,
      fair,
      "ipo",
      gameDay,
    );

    await client.query("COMMIT");
    return {
      ok: true,
      listing: listingViewFromRow({
        ...listingRow,
        buyback_reserve: String(reserveAfter),
      }),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
