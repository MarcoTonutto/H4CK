import {
  STOCK_AND_TONIC_FEE_RATE,
  STOCK_MAX_TRADE_QTY,
  isStockDividendFrequency,
  type EntrepeniourListingStatus,
  type StockDividendFrequency,
  type StockDividendPoint,
  type StockHoldingView,
  type StockListingView,
  type StockPricePoint,
  STOCK_IPO_MIN_AGE_DAYS,
  STOCK_IPO_MIN_CASH,
  STOCK_FOUNDER_CAN_BUY_OWN,
  STOCK_FOUNDER_SELL_LOCK_DAYS,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { moneyBigInt } from "./moneySafe.js";
import type { StockListingRow } from "./stockAndTonicTypes.js";

export function addGameDays(gameDay: string, days: number): string {
  const [ys, ms, ds] = gameDay.split("-");
  const dt = new Date(Date.UTC(Number(ys), Number(ms) - 1, Number(ds)));
  dt.setUTCDate(dt.getUTCDate() + days);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysBetweenGameDays(fromDay: string, toDay: string): number {
  const [y1, m1, d1] = fromDay.split("-").map(Number);
  const [y2, m2, d2] = toDay.split("-").map(Number);
  const a = Date.UTC(y1!, m1! - 1, d1!);
  const b = Date.UTC(y2!, m2! - 1, d2!);
  return Math.round((b - a) / 86_400_000);
}

export function gameDayFromDate(d: Date): string {
  return getGlobalClock(d).gameDayUtc;
}

const LISTING_SELECT = `
  sl.id, sl.company_id, sl.world_target_id, sl.listing_kind,
  sl.founder_account_id, sl.status,
  sl.total_shares::text, sl.bank_inventory::text, sl.price::text,
  sl.fair_value::text, sl.net_ema, sl.day_close_reference::text,
  sl.listed_at, sl.listed_game_day::text, sl.founder_sell_unlock_game_day::text,
  sl.delisted_at, sl.delisted_game_day::text,
  sl.dividend_per_share::text, sl.dividend_frequency,
  sl.dividend_value_locked_until::text, sl.last_auto_dividend_game_day::text,
  sl.npc_free_cash::text, sl.npc_buyback_reserve::text,
  COALESCE(NULLIF(sl.company_name, ''), pc.name, 'Company') AS company_name,
  COALESCE(NULLIF(sl.sector_id, ''), pc.sector_id, '') AS sector_id,
  COALESCE(pc.stock_buyback_reserve, sl.npc_buyback_reserve, 0)::text AS buyback_reserve
`;

export function listingViewFromRow(row: StockListingRow): StockListingView {
  const frequency = isStockDividendFrequency(row.dividend_frequency)
    ? row.dividend_frequency
    : ("weekly" as StockDividendFrequency);
  const listingKind =
    row.listing_kind === "npc" || row.world_target_id ? "npc" : "player";
  return {
    id: row.id,
    companyId: row.company_id,
    worldTargetId: row.world_target_id ?? null,
    listingKind,
    companyName: row.company_name || "Company",
    sectorId: row.sector_id || "",
    status: row.status,
    listedAt: row.listed_at.toISOString(),
    listedGameDay: row.listed_game_day,
    delistedAt: row.delisted_at ? row.delisted_at.toISOString() : null,
    delistedGameDay: row.delisted_game_day,
    totalShares: Number(row.total_shares),
    bankInventory: Number(row.bank_inventory),
    buybackReserve: Number(row.buyback_reserve ?? 0),
    price: Number(row.price),
    fairValue: Number(row.fair_value),
    netEma: row.net_ema,
    founderAccountId: row.founder_account_id,
    founderSellUnlockedGameDay: row.founder_sell_unlock_game_day,
    dividendPerShare: Number(row.dividend_per_share),
    dividendFrequency: frequency,
    dividendValueLockedUntilGameDay: row.dividend_value_locked_until,
    lastAutoDividendGameDay: row.last_auto_dividend_game_day,
  };
}

export async function loadListingById(
  listingId: string,
  client: PoolClient | typeof pool = pool,
): Promise<StockListingView | null> {
  const { rows } = await client.query<StockListingRow>(
    `SELECT ${LISTING_SELECT}
     FROM stock_listings sl
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sl.id = $1`,
    [listingId],
  );
  const row = rows[0];
  return row ? listingViewFromRow(row) : null;
}

export async function loadListingByCompanyId(
  companyId: string,
  client: PoolClient | typeof pool = pool,
): Promise<StockListingView | null> {
  const { rows } = await client.query<StockListingRow>(
    `SELECT ${LISTING_SELECT}
     FROM stock_listings sl
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sl.company_id = $1`,
    [companyId],
  );
  const row = rows[0];
  return row ? listingViewFromRow(row) : null;
}

export async function loadActiveListings(
  client: PoolClient | typeof pool = pool,
): Promise<StockListingView[]> {
  const { rows } = await client.query<StockListingRow>(
    `SELECT ${LISTING_SELECT}
     FROM stock_listings sl
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sl.status = 'listed'
     ORDER BY sl.listed_at DESC`,
  );
  return rows.map(listingViewFromRow);
}

/** Delisted titles kept for chart archive after company close. */
export async function loadArchivedListings(
  client: PoolClient | typeof pool = pool,
): Promise<StockListingView[]> {
  const { rows } = await client.query<StockListingRow>(
    `SELECT ${LISTING_SELECT}
     FROM stock_listings sl
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sl.status = 'delisted'
     ORDER BY sl.delisted_at DESC NULLS LAST, sl.listed_at DESC`,
  );
  return rows.map(listingViewFromRow);
}

export async function loadHoldingsForAccount(
  accountId: string,
  client: PoolClient | typeof pool = pool,
): Promise<StockHoldingView[]> {
  const { rows } = await client.query<{
    listing_id: string;
    company_id: string | null;
    company_name: string;
    shares: string;
    price: string;
  }>(
    `SELECT sh.listing_id, sl.company_id::text,
            COALESCE(NULLIF(sl.company_name, ''), pc.name, 'Company') AS company_name,
            sh.shares::text, sl.price::text
     FROM stock_holdings sh
     JOIN stock_listings sl ON sl.id = sh.listing_id
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sh.account_id = $1 AND sh.shares > 0 AND sl.status = 'listed'
     ORDER BY company_name ASC`,
    [accountId],
  );
  return rows.map((row) => {
    const shares = Number(row.shares);
    const price = Number(row.price);
    return {
      listingId: row.listing_id,
      companyId: row.company_id,
      companyName: row.company_name,
      shares,
      price,
      marketValue: shares * price,
    };
  });
}

export async function loadHoldingShares(
  listingId: string,
  accountId: string,
  client: PoolClient | typeof pool = pool,
): Promise<number> {
  const { rows } = await client.query<{ shares: string }>(
    `SELECT shares::text FROM stock_holdings
     WHERE listing_id = $1 AND account_id = $2`,
    [listingId, accountId],
  );
  return Number(rows[0]?.shares ?? 0);
}

export async function recordPricePoint(
  client: PoolClient,
  listingId: string,
  price: number,
  fairValue: number,
  reason: string,
  gameDay: string | null,
): Promise<void> {
  await client.query(
    `INSERT INTO stock_price_history
       (listing_id, price, fair_value, reason, game_day)
     VALUES ($1, $2, $3, $4, $5::date)`,
    [listingId, price, fairValue, reason, gameDay],
  );
}

export async function loadPriceHistory(
  listingId: string,
  limit = 366,
): Promise<StockPricePoint[]> {
  const { rows } = await pool.query<{
    created_at: Date;
    game_day: string | null;
    price: string;
    fair_value: string;
    reason: string;
  }>(
    `SELECT created_at, game_day::text, price::text, fair_value::text, reason
     FROM stock_price_history
     WHERE listing_id = $1
     ORDER BY created_at ASC
     LIMIT $2`,
    [listingId, limit],
  );
  return rows.map((row) => ({
    at: row.created_at.toISOString(),
    gameDayUtc: row.game_day,
    price: Number(row.price),
    fairValue: Number(row.fair_value),
    reason: row.reason,
  }));
}

export async function loadDividendHistory(
  listingId: string,
  limit = 120,
): Promise<StockDividendPoint[]> {
  const { rows } = await pool.query<{
    created_at: Date;
    game_day: string;
    per_share: string;
    total_paid: string;
    kind: "automatic" | "manual";
  }>(
    `SELECT created_at, game_day::text, per_share::text, total_paid::text, kind
     FROM stock_dividend_history
     WHERE listing_id = $1
     ORDER BY created_at ASC
     LIMIT $2`,
    [listingId, limit],
  );
  return rows.map((row) => ({
    at: row.created_at.toISOString(),
    gameDayUtc: row.game_day,
    perShare: Number(row.per_share),
    totalPaid: Number(row.total_paid),
    kind: row.kind,
  }));
}

export function evaluateIpoEligibility(input: {
  cash: number;
  foundedAt: Date;
  gameDayUtc: string;
  alreadyListed: boolean;
}): { canGoPublic: boolean; blockedReason: string | null; ageDays: number } {
  if (input.alreadyListed) {
    return {
      canGoPublic: false,
      blockedReason: "Already listed on Stock&Tonic.",
      ageDays: 0,
    };
  }
  const foundedDay = gameDayFromDate(input.foundedAt);
  const ageDays = daysBetweenGameDays(foundedDay, input.gameDayUtc);
  if (ageDays < STOCK_IPO_MIN_AGE_DAYS) {
    return {
      canGoPublic: false,
      blockedReason: `Company must be at least ${STOCK_IPO_MIN_AGE_DAYS} game days old.`,
      ageDays,
    };
  }
  if (moneyBigInt(String(input.cash)) < BigInt(STOCK_IPO_MIN_CASH)) {
    return {
      canGoPublic: false,
      blockedReason: `Company cash must be at least ${STOCK_IPO_MIN_CASH.toLocaleString("en-US")}.`,
      ageDays,
    };
  }
  return { canGoPublic: true, blockedReason: null, ageDays };
}

export async function getEntrepeniourListingStatus(
  ownerAccountId: string,
  company: {
    id: string;
    cash: number;
    foundedAt: string;
  } | null,
): Promise<EntrepeniourListingStatus> {
  const gameDayUtc = getGlobalClock().gameDayUtc;
  const emptyReqs = {
    minCash: STOCK_IPO_MIN_CASH,
    minAgeDays: STOCK_IPO_MIN_AGE_DAYS,
    companyCash: company?.cash ?? 0,
    companyAgeDays: 0,
  };
  if (!company) {
    return {
      listed: false,
      canGoPublic: false,
      blockedReason: "Found a company first.",
      requirements: emptyReqs,
      listing: null,
      dividendPerShare: 0,
      dividendFrequency: "weekly",
      dividendValueLockedUntilGameDay: null,
      canChangeDividend: false,
      changeDividendBlockedReason: "No listing.",
    };
  }

  const listing = await loadListingByCompanyId(company.id);
  const age = evaluateIpoEligibility({
    cash: company.cash,
    foundedAt: new Date(company.foundedAt),
    gameDayUtc,
    alreadyListed: listing != null,
  });

  if (listing) {
    const locked =
      listing.dividendValueLockedUntilGameDay != null &&
      listing.dividendValueLockedUntilGameDay > gameDayUtc;
    return {
      listed: listing.status === "listed",
      canGoPublic: false,
      blockedReason: "Already listed on Stock&Tonic.",
      requirements: {
        ...emptyReqs,
        companyAgeDays: age.ageDays,
      },
      listing,
      dividendPerShare: listing.dividendPerShare,
      dividendFrequency: listing.dividendFrequency,
      dividendValueLockedUntilGameDay:
        listing.dividendValueLockedUntilGameDay,
      canChangeDividend: listing.status === "listed" && !locked,
      changeDividendBlockedReason: locked
        ? `Dividend settings locked until ${listing.dividendValueLockedUntilGameDay}.`
        : listing.status !== "listed"
          ? "Listing is delisted."
          : null,
    };
  }

  return {
    listed: false,
    canGoPublic: age.canGoPublic,
    blockedReason: age.blockedReason,
    requirements: {
      ...emptyReqs,
      companyAgeDays: age.ageDays,
    },
    listing: null,
    dividendPerShare: 0,
    dividendFrequency: "weekly",
    dividendValueLockedUntilGameDay: null,
    canChangeDividend: false,
    changeDividendBlockedReason: "Not listed yet.",
  };
}

export function tradeBlockReasons(input: {
  listing: StockListingView;
  accountId: string;
  side: "buy" | "sell";
  qty: number;
  holdings: number;
  gameDayUtc: string;
}): { canBuy: boolean; canSell: boolean; buyReason: string | null; sellReason: string | null } {
  let buyReason: string | null = null;
  let sellReason: string | null = null;

  if (input.listing.status !== "listed") {
    buyReason = "Listing is delisted.";
    sellReason = "Listing is delisted.";
  } else {
    if (input.qty < 1) {
      buyReason = "Quantity must be at least 1.";
      sellReason = "Quantity must be at least 1.";
    } else if (input.qty > STOCK_MAX_TRADE_QTY) {
      buyReason = `Max ${STOCK_MAX_TRADE_QTY.toLocaleString("en-US")} shares per trade.`;
      sellReason = buyReason;
    }

    if (!buyReason) {
      if (
        !STOCK_FOUNDER_CAN_BUY_OWN &&
        input.listing.founderAccountId != null &&
        input.accountId === input.listing.founderAccountId
      ) {
        buyReason = "Founders cannot buy their own shares.";
      } else if (input.listing.bankInventory < input.qty) {
        buyReason =
          input.listing.bankInventory <= 0
            ? "Bank inventory is empty. Sell shares to the bank to restock."
            : `Bank only has ${input.listing.bankInventory.toLocaleString("en-US")} shares.`;
      }
    }

    if (!sellReason) {
      if (input.holdings < input.qty) {
        sellReason = "Not enough shares.";
      } else if (
        input.listing.founderAccountId != null &&
        input.accountId === input.listing.founderAccountId &&
        input.gameDayUtc < input.listing.founderSellUnlockedGameDay
      ) {
        sellReason = `Founder sell lock until ${input.listing.founderSellUnlockedGameDay} (${STOCK_FOUNDER_SELL_LOCK_DAYS} game days after listing).`;
      }
    }
  }

  return {
    canBuy: buyReason == null,
    canSell: sellReason == null,
    buyReason,
    sellReason,
  };
}

export { STOCK_AND_TONIC_FEE_RATE, STOCK_MAX_TRADE_QTY };
