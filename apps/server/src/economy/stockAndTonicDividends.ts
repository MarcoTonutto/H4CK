import {
  STOCK_DIVIDEND_VALUE_LOCK_DAYS,
  isStockDividendFrequency,
  stockDividendPeriodDays,
  type SetStockDividendRequest,
  type StockDividendFrequency,
  type StockListingView,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { applyMoneyDelta } from "./ledger.js";
import { applyCompanyCashDelta } from "./entrepeniourCash.js";
import { moneyBigInt } from "./moneySafe.js";
import {
  addGameDays,
  daysBetweenGameDays,
  listingViewFromRow,
  loadListingByCompanyId,
} from "./stockAndTonicViews.js";
import type { StockListingRow } from "./stockAndTonicTypes.js";

/**
 * Pay automatic or manual dividends.
 * All-or-nothing: if company cash < total due, skip entirely (no partial).
 * Wallet credits go through MoneyBank (applyMoneyDelta → notifications).
 */
export async function payDividendsInTransaction(
  client: PoolClient,
  listingId: string,
  companyId: string,
  companyName: string,
  perShare: number,
  kind: "automatic" | "manual",
  gameDay: string,
): Promise<{ paid: boolean; totalPaid: number; reason?: string }> {
  const per = Math.max(0, Math.floor(perShare));
  if (per <= 0) {
    return { paid: false, totalPaid: 0, reason: "zero" };
  }

  const { rows: holders } = await client.query<{
    account_id: string;
    shares: string;
  }>(
    `SELECT account_id, shares::text FROM stock_holdings
     WHERE listing_id = $1 AND shares > 0
     FOR UPDATE`,
    [listingId],
  );
  if (holders.length === 0) {
    return { paid: false, totalPaid: 0, reason: "no_holders" };
  }

  let totalDue = 0n;
  const payouts: { accountId: string; amount: number }[] = [];
  for (const h of holders) {
    const shares = BigInt(h.shares);
    const amount = shares * BigInt(per);
    if (amount <= 0n) continue;
    totalDue += amount;
    payouts.push({ accountId: h.account_id, amount: Number(amount) });
  }
  if (totalDue <= 0n) {
    return { paid: false, totalPaid: 0, reason: "zero" };
  }

  const { rows: cashRows } = await client.query<{ cash: string }>(
    `SELECT cash::text FROM player_companies WHERE id = $1 FOR UPDATE`,
    [companyId],
  );
  const cash = cashRows[0]?.cash ?? "0";
  if (moneyBigInt(cash) < totalDue) {
    return { paid: false, totalPaid: 0, reason: "insufficient_cash" };
  }

  const totalNumber = Number(totalDue);
  await applyCompanyCashDelta(
    client,
    companyId,
    -totalNumber,
    "stock_dividend",
    `Stock&Tonic ${kind} dividend`,
    gameDay,
  );

  for (const p of payouts) {
    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [p.accountId],
    );
    await applyMoneyDelta(
      client,
      p.accountId,
      p.amount,
      "stock_dividend",
      `Dividend from ${companyName}`,
    );
  }

  await client.query(
    `INSERT INTO stock_dividend_history
       (listing_id, per_share, total_paid, kind, game_day)
     VALUES ($1, $2, $3, $4, $5::date)`,
    [listingId, per, totalNumber, kind, gameDay],
  );

  if (kind === "automatic") {
    await client.query(
      `UPDATE stock_listings
       SET last_auto_dividend_game_day = $2::date, updated_at = now()
       WHERE id = $1`,
      [listingId, gameDay],
    );
  }

  return { paid: true, totalPaid: totalNumber };
}

/**
 * Hook after salaries in midnight company finance for one listed company.
 */
export async function maybePayAutomaticDividend(
  client: PoolClient,
  company: { id: string; name: string },
  gameDay: string,
): Promise<void> {
  const { rows } = await client.query<StockListingRow>(
    `SELECT id, company_id, founder_account_id, status,
            total_shares::text, bank_inventory::text, price::text,
            fair_value::text, net_ema, day_close_reference::text,
            listed_at, listed_game_day::text, founder_sell_unlock_game_day::text,
            delisted_at, delisted_game_day::text,
            dividend_per_share::text, dividend_frequency,
            dividend_value_locked_until::text, last_auto_dividend_game_day::text
     FROM stock_listings
     WHERE company_id = $1 AND status = 'listed'
     FOR UPDATE`,
    [company.id],
  );
  const listing = rows[0];
  if (!listing) return;

  const per = Number(listing.dividend_per_share);
  if (per <= 0) return;
  if (!isStockDividendFrequency(listing.dividend_frequency)) return;

  const period = stockDividendPeriodDays(listing.dividend_frequency);
  const last = listing.last_auto_dividend_game_day;
  if (last) {
    const elapsed = daysBetweenGameDays(last, gameDay);
    if (elapsed < period) return;
  } else {
    // First auto payment: wait one full period after listing day.
    const sinceList = daysBetweenGameDays(listing.listed_game_day, gameDay);
    if (sinceList < period) return;
  }

  await payDividendsInTransaction(
    client,
    listing.id,
    company.id,
    company.name,
    per,
    "automatic",
    gameDay,
  );
}

export async function setAutomaticDividend(
  ownerAccountId: string,
  body: SetStockDividendRequest,
): Promise<{ ok: true; listing: StockListingView }> {
  const perShare = Math.floor(body.perShare);
  if (!Number.isInteger(perShare) || perShare < 0) {
    throw Object.assign(new Error("Invalid dividend per share"), {
      statusCode: 400,
    });
  }
  if (!isStockDividendFrequency(body.frequency)) {
    throw Object.assign(new Error("Invalid dividend frequency"), {
      statusCode: 400,
    });
  }

  const gameDay = getGlobalClock().gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companyRows } = await client.query<{ id: string }>(
      `SELECT id FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companyRows[0];
    if (!company) {
      throw Object.assign(new Error("No company"), { statusCode: 400 });
    }

    const { rows } = await client.query<StockListingRow>(
      `SELECT sl.id, sl.company_id, sl.founder_account_id, sl.status,
              sl.total_shares::text, sl.bank_inventory::text, sl.price::text,
              sl.fair_value::text, sl.net_ema, sl.day_close_reference::text,
              sl.listed_at, sl.listed_game_day::text,
              sl.founder_sell_unlock_game_day::text,
              sl.delisted_at, sl.delisted_game_day::text,
              sl.dividend_per_share::text, sl.dividend_frequency,
              sl.dividend_value_locked_until::text,
              sl.last_auto_dividend_game_day::text,
              pc.name AS company_name, pc.sector_id
       FROM stock_listings sl
       JOIN player_companies pc ON pc.id = sl.company_id
       WHERE sl.company_id = $1 AND sl.status = 'listed'
       FOR UPDATE OF sl`,
      [company.id],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Company is not listed"), {
        statusCode: 400,
      });
    }
    if (
      row.dividend_value_locked_until &&
      row.dividend_value_locked_until > gameDay
    ) {
      throw Object.assign(
        new Error(
          `Dividend settings locked until ${row.dividend_value_locked_until}`,
        ),
        { statusCode: 400 },
      );
    }

    const lockUntil = addGameDays(gameDay, STOCK_DIVIDEND_VALUE_LOCK_DAYS);
    await client.query(
      `UPDATE stock_listings
       SET dividend_per_share = $2,
           dividend_frequency = $3,
           dividend_value_locked_until = $4::date,
           updated_at = now()
       WHERE id = $1`,
      [row.id, perShare, body.frequency, lockUntil],
    );

    await client.query("COMMIT");
    const listing = await loadListingByCompanyId(company.id);
    if (!listing) {
      throw Object.assign(new Error("Listing missing"), { statusCode: 500 });
    }
    return { ok: true, listing };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function payManualDividend(
  ownerAccountId: string,
  perShareRaw: number,
): Promise<{ ok: true; paid: boolean; totalPaid: number; listing: StockListingView }> {
  const perShare = Math.floor(perShareRaw);
  if (!Number.isInteger(perShare) || perShare < 1) {
    throw Object.assign(new Error("Manual dividend must be at least 1 per share"), {
      statusCode: 400,
    });
  }
  const gameDay = getGlobalClock().gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: companyRows } = await client.query<{
      id: string;
      name: string;
    }>(
      `SELECT id, name FROM player_companies
       WHERE owner_account_id = $1 FOR UPDATE`,
      [ownerAccountId],
    );
    const company = companyRows[0];
    if (!company) {
      throw Object.assign(new Error("No company"), { statusCode: 400 });
    }

    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM stock_listings
       WHERE company_id = $1 AND status = 'listed'
       FOR UPDATE`,
      [company.id],
    );
    const listingId = rows[0]?.id;
    if (!listingId) {
      throw Object.assign(new Error("Company is not listed"), {
        statusCode: 400,
      });
    }

    const result = await payDividendsInTransaction(
      client,
      listingId,
      company.id,
      company.name,
      perShare,
      "manual",
      gameDay,
    );
    if (!result.paid) {
      throw Object.assign(
        new Error(
          result.reason === "insufficient_cash"
            ? "Company cash cannot cover this dividend (no partial payments)."
            : "Could not pay dividend",
        ),
        { statusCode: 400 },
      );
    }

    await client.query("COMMIT");
    const listing = await loadListingByCompanyId(company.id);
    if (!listing) {
      throw Object.assign(new Error("Listing missing"), { statusCode: 500 });
    }
    return {
      ok: true,
      paid: true,
      totalPaid: result.totalPaid,
      listing,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export type { StockDividendFrequency };
export { listingViewFromRow };
