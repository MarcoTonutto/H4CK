import {
  STOCK_AND_TONIC_FEE_RATE,
  STOCK_SPARKLINE_POINTS,
  INDUSTRY_SECTORS,
  NPC_COMPANY_BY_NATION,
  WORLD_NATIONS,
  isIndustrySectorId,
  isStockDividendFrequency,
  isWorldNationId,
  type EntrepeniourListingStatus,
  type StockCompanyFacts,
  type StockDividendFrequency,
  type StockDividendPoint,
  type StockHoldingView,
  type StockListingView,
  type StockPortfolioSummary,
  type StockPricePoint,
  type WorldNationId,
  STOCK_IPO_MIN_AGE_DAYS,
  STOCK_IPO_MIN_CASH,
  STOCK_FOUNDER_CAN_BUY_OWN,
  STOCK_FOUNDER_SELL_LOCK_DAYS,
  stockCashCoveredShares,
  stockDailyTradeLimitMessage,
  stockDailyTradeRemaining,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { moneyBigInt } from "./moneySafe.js";
import type { StockListingRow } from "./stockAndTonicTypes.js";

const NPC_NATION_BY_COMPANY: ReadonlyMap<string, WorldNationId> = new Map(
  (Object.entries(NPC_COMPANY_BY_NATION) as [WorldNationId, string][]).map(
    ([nationId, companyId]) => [companyId, nationId],
  ),
);

export function stockDayChange(price: number, dayCloseReference: number): {
  change: number;
  changePct: number;
} {
  const p = Math.floor(price);
  const ref = Math.max(0, Math.floor(dayCloseReference));
  const change = p - ref;
  const changePct = ref > 0 ? (change / ref) * 100 : 0;
  return { change, changePct };
}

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
  sl.npc_free_cash::text,
  COALESCE(NULLIF(sl.company_name, ''), pc.name, 'Company') AS company_name,
  COALESCE(NULLIF(sl.sector_id, ''), pc.sector_id, '') AS sector_id
`;

export function listingViewFromRow(
  row: StockListingRow,
  sparkline: number[] = [],
): StockListingView {
  const frequency = isStockDividendFrequency(row.dividend_frequency)
    ? row.dividend_frequency
    : ("weekly" as StockDividendFrequency);
  const listingKind =
    row.listing_kind === "npc" || row.world_target_id ? "npc" : "player";
  const price = Number(row.price);
  const dayCloseReference = Number(row.day_close_reference);
  const { change, changePct } = stockDayChange(price, dayCloseReference);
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
    price,
    fairValue: Number(row.fair_value),
    netEma: row.net_ema,
    dayCloseReference,
    change,
    changePct,
    sparkline,
    founderAccountId: row.founder_account_id,
    founderSellUnlockedGameDay: row.founder_sell_unlock_game_day,
    dividendPerShare: Number(row.dividend_per_share),
    dividendFrequency: frequency,
    dividendValueLockedUntilGameDay: row.dividend_value_locked_until,
    lastAutoDividendGameDay: row.last_auto_dividend_game_day,
  };
}

/** Batch-load trailing sparkline prices for many listings (newest last). */
export async function loadSparklinesForListings(
  listingIds: string[],
  points: number = STOCK_SPARKLINE_POINTS,
  client: PoolClient | typeof pool = pool,
): Promise<Map<string, number[]>> {
  const out = new Map<string, number[]>();
  if (listingIds.length === 0 || points <= 0) return out;
  const { rows } = await client.query<{
    listing_id: string;
    price: string;
  }>(
    `SELECT listing_id, price::text
     FROM (
       SELECT listing_id, price,
              ROW_NUMBER() OVER (
                PARTITION BY listing_id ORDER BY created_at DESC
              ) AS rn
       FROM stock_price_history
       WHERE listing_id = ANY($1::uuid[])
     ) ranked
     WHERE rn <= $2
     ORDER BY listing_id, rn DESC`,
    [listingIds, points],
  );
  for (const row of rows) {
    const list = out.get(row.listing_id) ?? [];
    list.push(Number(row.price));
    out.set(row.listing_id, list);
  }
  return out;
}

export async function attachSparklines(
  listings: StockListingView[],
  client: PoolClient | typeof pool = pool,
): Promise<StockListingView[]> {
  const sparks = await loadSparklinesForListings(
    listings.map((l) => l.id),
    STOCK_SPARKLINE_POINTS,
    client,
  );
  return listings.map((listing) => ({
    ...listing,
    sparkline: sparks.get(listing.id) ?? [listing.price],
  }));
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
  return rows.map((row) => listingViewFromRow(row));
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
  return rows.map((row) => listingViewFromRow(row));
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
    avg_cost: string;
  }>(
    `SELECT sh.listing_id, sl.company_id::text,
            COALESCE(NULLIF(sl.company_name, ''), pc.name, 'Company') AS company_name,
            sh.shares::text, sl.price::text, sh.avg_cost::text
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
    const avgCost = Number(row.avg_cost);
    const marketValue = shares * price;
    const costBasis = shares * avgCost;
    const pnl = marketValue - costBasis;
    return {
      listingId: row.listing_id,
      companyId: row.company_id,
      companyName: row.company_name,
      shares,
      price,
      marketValue,
      avgCost,
      costBasis,
      pnl,
      pnlPct: costBasis > 0 ? (pnl / costBasis) * 100 : null,
    };
  });
}

export function summarizePortfolio(
  holdings: StockHoldingView[],
): StockPortfolioSummary {
  let totalMarketValue = 0;
  let totalCostBasis = 0;
  for (const h of holdings) {
    totalMarketValue += h.marketValue;
    totalCostBasis += h.costBasis;
  }
  const totalPnl = totalMarketValue - totalCostBasis;
  return {
    totalMarketValue,
    totalCostBasis,
    totalPnl,
    totalPnlPct: totalCostBasis > 0 ? (totalPnl / totalCostBasis) * 100 : null,
    positionCount: holdings.length,
  };
}

export async function loadHoldingAvgCost(
  listingId: string,
  accountId: string,
  client: PoolClient | typeof pool = pool,
): Promise<number> {
  const { rows } = await client.query<{ avg_cost: string }>(
    `SELECT avg_cost::text FROM stock_holdings
     WHERE listing_id = $1 AND account_id = $2`,
    [listingId, accountId],
  );
  return Number(rows[0]?.avg_cost ?? 0);
}

export async function loadCompanyFactsForListing(
  listing: StockListingView,
  client: PoolClient | typeof pool = pool,
): Promise<StockCompanyFacts> {
  const sectorId = listing.sectorId;
  const sectorName = isIndustrySectorId(sectorId)
    ? INDUSTRY_SECTORS[sectorId].name
    : null;

  let nationId: string | null = null;
  let nationName: string | null = null;
  let founderNick: string | null = null;
  let freeCash = 0;

  if (listing.listingKind === "player" && listing.companyId) {
    const { rows } = await client.query<{
      hq_nation_id: string;
      cash: string;
      nick: string | null;
    }>(
      `SELECT pc.hq_nation_id, pc.cash::text,
              CASE WHEN owner.anonymized_at IS NULL THEN uf.nick ELSE NULL END AS nick
       FROM player_companies pc
       LEFT JOIN userfaces_profiles uf
         ON uf.account_id = pc.owner_account_id
       LEFT JOIN accounts owner ON owner.id = pc.owner_account_id
       WHERE pc.id = $1`,
      [listing.companyId],
    );
    const row = rows[0];
    if (row) {
      freeCash = Number(row.cash);
      founderNick = row.nick;
      if (isWorldNationId(row.hq_nation_id)) {
        nationId = row.hq_nation_id;
        nationName = WORLD_NATIONS[row.hq_nation_id].name;
      }
    }
  } else if (listing.listingKind === "npc" && listing.worldTargetId) {
    const { rows } = await client.query<{ cash: string }>(
      `SELECT npc_free_cash::text AS cash FROM stock_listings WHERE id = $1`,
      [listing.id],
    );
    freeCash = Number(rows[0]?.cash ?? 0);
    const mapped = NPC_NATION_BY_COMPANY.get(listing.worldTargetId);
    if (mapped) {
      nationId = mapped;
      nationName = WORLD_NATIONS[mapped].name;
    }
  }

  return {
    sectorId,
    sectorName,
    nationId,
    nationName,
    founderNick,
    listingKind: listing.listingKind,
    freeCash,
    floatShares: Math.max(0, listing.totalShares - listing.bankInventory),
    bankLiquidity: listing.bankInventory,
    dailyNetEma: listing.netEma,
  };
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

/**
 * Shares this player already bought or sold on this title in the UTC game day.
 * Midnight UTC resets the count because the window is the current game day.
 */
export async function loadSharesTradedToday(
  listingId: string,
  accountId: string,
  gameDayUtc: string,
  client: PoolClient | typeof pool = pool,
): Promise<number> {
  const { rows } = await client.query<{ qty: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS qty
     FROM stock_trades
     WHERE listing_id = $1
       AND account_id = $2
       AND created_at >= ($3::date)::timestamp AT TIME ZONE 'UTC'
       AND created_at < (($3::date + 1)::timestamp AT TIME ZONE 'UTC')`,
    [listingId, accountId, gameDayUtc],
  );
  return Number(rows[0]?.qty ?? 0);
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
  /** Player company cash, or npc_free_cash on world listings. */
  companyCash: number;
  gameDayUtc: string;
  /** Shares already bought or sold on this title in this UTC game day. */
  sharesTradedToday: number;
}): { canBuy: boolean; canSell: boolean; buyReason: string | null; sellReason: string | null } {
  let buyReason: string | null = null;
  let sellReason: string | null = null;
  const remainingToday = stockDailyTradeRemaining(input.sharesTradedToday);

  if (input.listing.status !== "listed") {
    buyReason = "Listing is delisted.";
    sellReason = "Listing is delisted.";
  } else {
    if (input.qty < 1) {
      buyReason = "Quantity must be at least 1.";
      sellReason = "Quantity must be at least 1.";
    } else if (input.qty > remainingToday) {
      buyReason = stockDailyTradeLimitMessage(remainingToday);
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
      } else {
        const covered = stockCashCoveredShares(
          input.companyCash,
          input.listing.price,
        );
        if (covered < 1) {
          sellReason = "Company cash cannot cover any share at this price.";
        } else if (covered < input.qty) {
          sellReason = `Company cash covers only ${covered.toLocaleString("en-US")} shares at this price.`;
        }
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

export { STOCK_AND_TONIC_FEE_RATE };
