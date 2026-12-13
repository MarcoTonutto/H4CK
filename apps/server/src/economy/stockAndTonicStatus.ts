import {
  STOCK_AND_TONIC_FEE_RATE,
  STOCK_MAX_TRADE_QTY,
  type StockAndTonicStatusResponse,
  type StockListingDetailResponse,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { isAppInstalled } from "./store.js";
import { ensureNpcCompanyListings } from "./stockAndTonicNpcSeed.js";
import {
  loadActiveListings,
  loadArchivedListings,
  loadDividendHistory,
  loadHoldingShares,
  loadHoldingsForAccount,
  loadListingById,
  loadPriceHistory,
  tradeBlockReasons,
} from "./stockAndTonicViews.js";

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
      gameDayUtc,
      note: "Install Stock&Tonic from the Store to trade shares.",
    };
  }

  await ensureNpcCompanyListings();

  const [listings, archive, holdings] = await Promise.all([
    loadActiveListings(),
    loadArchivedListings(),
    loadHoldingsForAccount(accountId),
  ]);

  return {
    installed: true,
    money,
    feeRate: STOCK_AND_TONIC_FEE_RATE,
    maxTradeQty: STOCK_MAX_TRADE_QTY,
    listings,
    archive,
    holdings,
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

  const buyBlocks = tradeBlockReasons({
    listing,
    accountId,
    side: "buy",
    qty: 1,
    holdings: mine,
    gameDayUtc,
  });
  const sellBlocks = tradeBlockReasons({
    listing,
    accountId,
    side: "sell",
    qty: 1,
    holdings: mine,
    gameDayUtc,
  });

  const [priceHistory, dividendHistory] = await Promise.all([
    loadPriceHistory(listingId),
    loadDividendHistory(listingId),
  ]);

  return {
    listing,
    holdingsMine: mine,
    priceHistory,
    dividendHistory,
    canBuy: buyBlocks.canBuy && listing.bankInventory > 0,
    canSell: sellBlocks.canSell && mine > 0,
    buyBlockedReason: buyBlocks.buyReason,
    sellBlockedReason: sellBlocks.sellReason,
    gameDayUtc,
  };
}
