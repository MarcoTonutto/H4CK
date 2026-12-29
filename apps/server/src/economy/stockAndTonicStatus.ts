import {
  STOCK_AND_TONIC_FEE_RATE,
  STOCK_MAX_TRADE_QTY,
  STOCK_SPARKLINE_POINTS,
  stockCashCoveredShares,
  stockDailyTradeRemaining,
  type StockAndTonicStatusResponse,
  type StockListingDetailResponse,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { isAppInstalled } from "./store.js";
import { ensureNpcCompanyListings } from "./stockAndTonicNpcSeed.js";
import {
  attachSparklines,
  loadActiveListings,
  loadArchivedListings,
  loadCompanyFactsForListing,
  loadDividendHistory,
  loadHoldingAvgCost,
  loadHoldingShares,
  loadHoldingsForAccount,
  loadListingById,
  loadPriceHistory,
  loadSharesTradedToday,
  summarizePortfolio,
  tradeBlockReasons,
} from "./stockAndTonicViews.js";

const EMPTY_PORTFOLIO = {
  totalMarketValue: 0,
  totalCostBasis: 0,
  totalPnl: 0,
  totalPnlPct: null as number | null,
  positionCount: 0,
};

export async function getStockAndTonicStatus(
  accountId: string,
): Promise<StockAndTonicStatusResponse> {
  const installed = await isAppInstalled(accountId, "stockandtonic");
  const gameDayUtc = getGlobalClock().gameDayUtc;
  const { rows: moneyRows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const money = Number(moneyRows[0]?.money ?? 0);

  if (!installed) {
    return {
      installed: false,
      money,
      feeRate: STOCK_AND_TONIC_FEE_RATE,
      maxTradeQty: STOCK_MAX_TRADE_QTY,
      listings: [],
      archive: [],
      holdings: [],
      portfolio: EMPTY_PORTFOLIO,
      gameDayUtc,
      note: "Install Stock&Tonic from the Store to trade shares.",
    };
  }

  await ensureNpcCompanyListings();

  const [rawListings, rawArchive, holdings] = await Promise.all([
    loadActiveListings(),
    loadArchivedListings(),
    loadHoldingsForAccount(accountId),
  ]);
  const [listings, archive] = await Promise.all([
    attachSparklines(rawListings),
    attachSparklines(rawArchive),
  ]);

  return {
    installed: true,
    money,
    feeRate: STOCK_AND_TONIC_FEE_RATE,
    maxTradeQty: STOCK_MAX_TRADE_QTY,
    listings,
    archive,
    holdings,
    portfolio: summarizePortfolio(holdings),
    gameDayUtc,
    note: "Buy and sell player-company and world-company shares against the limited bank inventory. Delisted titles stay in the archive with charts.",
  };
}

export async function getStockListingDetail(
  accountId: string,
  listingId: string,
): Promise<StockListingDetailResponse> {
  const installed = await isAppInstalled(accountId, "stockandtonic");
  if (!installed) {
    throw Object.assign(new Error("Install Stock&Tonic from the Store first"), {
      statusCode: 403,
    });
  }
  const listing = await loadListingById(listingId);
  if (!listing) {
    throw Object.assign(new Error("Listing not found"), { statusCode: 404 });
  }
  const gameDayUtc = getGlobalClock().gameDayUtc;
  const mine = await loadHoldingShares(listingId, accountId);
  const avgCost = await loadHoldingAvgCost(listingId, accountId);
  const company = await loadCompanyFactsForListing(listing);
  const sharesTradedToday = await loadSharesTradedToday(
    listingId,
    accountId,
    gameDayUtc,
  );
  const sharesRemainingToday = stockDailyTradeRemaining(sharesTradedToday);

  const buyBlocks = tradeBlockReasons({
    listing,
    accountId,
    side: "buy",
    qty: 1,
    holdings: mine,
    companyCash: company.freeCash,
    gameDayUtc,
    sharesTradedToday,
  });
  const sellBlocks = tradeBlockReasons({
    listing,
    accountId,
    side: "sell",
    qty: 1,
    holdings: mine,
    companyCash: company.freeCash,
    gameDayUtc,
    sharesTradedToday,
  });

  const [priceHistory, dividendHistory] = await Promise.all([
    loadPriceHistory(listingId),
    loadDividendHistory(listingId),
  ]);
  const cashCoveredShares = stockCashCoveredShares(
    company.freeCash,
    listing.price,
  );
  const maxBuyQty = buyBlocks.canBuy
    ? Math.min(listing.bankInventory, sharesRemainingToday)
    : 0;
  const maxSellQty = sellBlocks.canSell
    ? Math.min(mine, cashCoveredShares, sharesRemainingToday)
    : 0;

  const marketValue = mine * listing.price;
  const costBasis = mine * avgCost;
  const positionPnl = marketValue - costBasis;

  return {
    listing: {
      ...listing,
      sparkline: priceHistory
        .slice(-STOCK_SPARKLINE_POINTS)
        .map((p) => p.price),
    },
    company,
    holdingsMine: mine,
    cashCoveredShares,
    sharesTradedToday,
    sharesRemainingToday,
    maxBuyQty,
    maxSellQty,
    avgCost,
    positionPnl,
    positionPnlPct: costBasis > 0 ? (positionPnl / costBasis) * 100 : null,
    priceHistory,
    dividendHistory,
    canBuy: buyBlocks.canBuy && listing.bankInventory > 0,
    canSell: maxSellQty > 0,
    buyBlockedReason: buyBlocks.buyReason,
    sellBlockedReason: sellBlocks.sellReason,
    gameDayUtc,
  };
}
