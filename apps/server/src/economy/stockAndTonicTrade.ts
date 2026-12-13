import {
  STOCK_MAX_TRADE_QTY,
  stockAndTonicBuyerTotal,
  stockAndTonicFee,
  stockAndTonicSellerPayout,
  stockApplyTradeImpact,
  stockCompanyCapitalForValuation,
  stockFairValuePerShare,
  stockNpcFairValuePerShare,
  type StockTradeResponse,
} from "@h4ck/shared";

function fairAfterTrade(input: {
  isNpc: boolean;
  freeCash: number;
  reserve: number;
  netEma: number;
  totalShares: number;
}): number {
  const cash = stockCompanyCapitalForValuation(input.freeCash, input.reserve);
  if (input.isNpc) {
    return stockNpcFairValuePerShare({ cash, netEma: input.netEma });
  }
  return stockFairValuePerShare({
    cash,
    netEma: input.netEma,
    totalShares: input.totalShares,
  });
}
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { applyMoneyDelta } from "./ledger.js";
import {
  applyCompanyCashDelta,
  spendBuybackReserve,
} from "./entrepeniourCash.js";
import { moneyLessThan } from "./moneySafe.js";
import { isAppInstalled } from "./store.js";
import {
  listingViewFromRow,
  loadHoldingShares,
  recordPricePoint,
  tradeBlockReasons,
} from "./stockAndTonicViews.js";
import type { StockListingRow } from "./stockAndTonicTypes.js";

type TradeListingRow = StockListingRow & {
  company_cash?: string | null;
};

const TRADE_LISTING_SELECT = `
  sl.id, sl.company_id, sl.world_target_id, sl.listing_kind,
  sl.founder_account_id, sl.status,
  sl.total_shares::text, sl.bank_inventory::text, sl.price::text,
  sl.fair_value::text, sl.net_ema, sl.day_close_reference::text,
  sl.listed_at, sl.listed_game_day::text,
  sl.founder_sell_unlock_game_day::text,
  sl.delisted_at, sl.delisted_game_day::text,
  sl.dividend_per_share::text, sl.dividend_frequency,
  sl.dividend_value_locked_until::text,
  sl.last_auto_dividend_game_day::text,
  sl.npc_free_cash::text, sl.npc_buyback_reserve::text,
  COALESCE(NULLIF(sl.company_name, ''), pc.name, 'Company') AS company_name,
  COALESCE(NULLIF(sl.sector_id, ''), pc.sector_id, '') AS sector_id,
  COALESCE(pc.cash, sl.npc_free_cash, 0)::text AS company_cash,
  COALESCE(pc.stock_buyback_reserve, sl.npc_buyback_reserve, 0)::text
    AS buyback_reserve
`;

async function requireStockApp(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "stockandtonic");
  if (!installed) {
    throw Object.assign(new Error("Install Stock&Tonic from the Store first"), {
      statusCode: 403,
    });
  }
}

/**
 * Adjust holdings. On buy (delta > 0), tradePrice updates weighted avg_cost
 * (CHOICE: cost basis = trade price, fees excluded). Sells keep avg_cost.
 */
async function upsertHoldingDelta(
  client: PoolClient,
  listingId: string,
  accountId: string,
  delta: number,
  tradePrice?: number,
): Promise<number> {
  if (delta === 0) {
    return loadHoldingShares(listingId, accountId, client);
  }
  if (delta > 0) {
    const unit = Math.max(1, Math.floor(tradePrice ?? 1));
    const { rows: existing } = await client.query<{
      shares: string;
      avg_cost: string;
    }>(
      `SELECT shares::text, avg_cost::text FROM stock_holdings
       WHERE listing_id = $1 AND account_id = $2
       FOR UPDATE`,
      [listingId, accountId],
    );
    if (!existing[0]) {
      const { rows } = await client.query<{ shares: string }>(
        `INSERT INTO stock_holdings (listing_id, account_id, shares, avg_cost)
         VALUES ($1, $2, $3, $4)
         RETURNING shares::text`,
        [listingId, accountId, delta, unit],
      );
      return Number(rows[0]!.shares);
    }
    const oldShares = Number(existing[0].shares);
    const oldAvg = Number(existing[0].avg_cost);
    const newShares = oldShares + delta;
    const newAvg =
      newShares > 0
        ? Math.floor((oldShares * oldAvg + delta * unit) / newShares)
        : unit;
    const { rows } = await client.query<{ shares: string }>(
      `UPDATE stock_holdings
       SET shares = $3, avg_cost = $4, updated_at = now()
       WHERE listing_id = $1 AND account_id = $2
       RETURNING shares::text`,
      [listingId, accountId, newShares, newAvg],
    );
    return Number(rows[0]!.shares);
  }
  const { rows } = await client.query<{ shares: string }>(
    `UPDATE stock_holdings
     SET shares = shares + $3, updated_at = now()
     WHERE listing_id = $1 AND account_id = $2 AND shares >= $4
     RETURNING shares::text`,
    [listingId, accountId, delta, -delta],
  );
  if (!rows[0]) {
    throw Object.assign(new Error("Not enough shares"), { statusCode: 400 });
  }
  return Number(rows[0].shares);
}

async function loadTradeListingForUpdate(
  client: PoolClient,
  listingId: string,
): Promise<TradeListingRow | null> {
  const { rows } = await client.query<TradeListingRow>(
    `SELECT ${TRADE_LISTING_SELECT}
     FROM stock_listings sl
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sl.id = $1
     FOR UPDATE OF sl`,
    [listingId],
  );
  return rows[0] ?? null;
}

/**
 * Buy from the limited bank inventory at the current price.
 * Buyer pays notional + 2% fee (fee burned). Notional → company free cash
 * (player company cash, or npc_free_cash on world listings).
 * Price then moves with non-linear trade impact.
 */
export async function buyShares(
  accountId: string,
  listingId: string,
  qtyRaw: number,
): Promise<StockTradeResponse> {
  await requireStockApp(accountId);
  const qty = Math.floor(qtyRaw);
  if (!Number.isInteger(qty) || qty < 1 || qty > STOCK_MAX_TRADE_QTY) {
    throw Object.assign(new Error("Invalid quantity"), { statusCode: 400 });
  }

  const gameDay = getGlobalClock().gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const row = await loadTradeListingForUpdate(client, listingId);
    if (!row) {
      throw Object.assign(new Error("Listing not found"), { statusCode: 404 });
    }
    const listing = listingViewFromRow(row);
    const isNpc = listing.listingKind === "npc";
    const companyId = listing.companyId;
    if (!isNpc && !companyId) {
      throw Object.assign(new Error("Listing has no live company"), {
        statusCode: 409,
      });
    }
    if (isNpc && !listing.worldTargetId) {
      throw Object.assign(new Error("Listing has no world company"), {
        statusCode: 409,
      });
    }

    const holdings = await loadHoldingShares(listingId, accountId, client);
    const blocks = tradeBlockReasons({
      listing,
      accountId,
      side: "buy",
      qty,
      holdings,
      gameDayUtc: gameDay,
    });
    if (!blocks.canBuy) {
      throw Object.assign(new Error(blocks.buyReason ?? "Cannot buy"), {
        statusCode: 400,
      });
    }

    const price = listing.price;
    const notional = price * qty;
    const fee = stockAndTonicFee(notional);
    const total = stockAndTonicBuyerTotal(notional);

    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [accountId],
    );
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const money = moneyRows[0]?.money ?? "0";
    if (moneyLessThan(money, total)) {
      throw Object.assign(new Error("Insufficient funds"), { statusCode: 400 });
    }

    await applyMoneyDelta(
      client,
      accountId,
      -notional,
      "stock_buy",
      `Stock&Tonic buy ${qty} × ${listing.companyName}`,
    );
    if (fee > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        -fee,
        "stock_fee",
        `Stock&Tonic fee on buy ${listing.companyName}`,
      );
    }

    let freeCashAfter = Number(row.company_cash ?? 0) + notional;
    const reserve = Number(row.buyback_reserve ?? 0);
    if (isNpc) {
      const { rows: cashRows } = await client.query<{ cash: string }>(
        `UPDATE stock_listings
         SET npc_free_cash = npc_free_cash + $2
         WHERE id = $1
         RETURNING npc_free_cash::text AS cash`,
        [listingId, notional],
      );
      freeCashAfter = Number(cashRows[0]?.cash ?? freeCashAfter);
    } else {
      await applyCompanyCashDelta(
        client,
        companyId!,
        notional,
        "ipo_proceeds",
        `Stock&Tonic sale of ${qty} shares`,
        gameDay,
      );
    }

    const bankAfter = listing.bankInventory - qty;
    const newPrice = stockApplyTradeImpact(price, qty, "buy");
    const fair = fairAfterTrade({
      isNpc,
      freeCash: freeCashAfter,
      reserve,
      netEma: listing.netEma,
      totalShares: listing.totalShares,
    });

    await client.query(
      `UPDATE stock_listings
       SET bank_inventory = $2,
           price = $3,
           fair_value = $4,
           updated_at = now()
       WHERE id = $1`,
      [listingId, bankAfter, newPrice, fair],
    );

    const holdingsMine = await upsertHoldingDelta(
      client,
      listingId,
      accountId,
      qty,
      price,
    );

    await client.query(
      `INSERT INTO stock_trades
         (listing_id, account_id, side, qty, price, notional, fee)
       VALUES ($1, $2, 'buy', $3, $4, $5, $6)`,
      [listingId, accountId, qty, price, notional, fee],
    );
    await recordPricePoint(
      client,
      listingId,
      newPrice,
      fair,
      "trade_buy",
      gameDay,
    );

    const { rows: moneyAfterRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const moneyAfter = Number(moneyAfterRows[0]?.money ?? 0);

    await client.query("COMMIT");

    const updated = listingViewFromRow({
      ...row,
      bank_inventory: String(bankAfter),
      price: String(newPrice),
      fair_value: String(fair),
      npc_free_cash: isNpc ? String(freeCashAfter) : row.npc_free_cash,
      buyback_reserve: String(reserve),
    });

    return {
      ok: true,
      side: "buy",
      qty,
      price,
      notional,
      fee,
      moneyDelta: -total,
      moneyAfter,
      bankInventory: bankAfter,
      holdingsMine,
      listing: updated,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Sell to the bank at the current price.
 * Bank buyback is paid only from the locked buyback reserve (all-or-nothing).
 * Fee is burned from the seller payout. Free company cash is never used.
 */
export async function sellShares(
  accountId: string,
  listingId: string,
  qtyRaw: number,
): Promise<StockTradeResponse> {
  await requireStockApp(accountId);
  const qty = Math.floor(qtyRaw);
  if (!Number.isInteger(qty) || qty < 1 || qty > STOCK_MAX_TRADE_QTY) {
    throw Object.assign(new Error("Invalid quantity"), { statusCode: 400 });
  }

  const gameDay = getGlobalClock().gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const row = await loadTradeListingForUpdate(client, listingId);
    if (!row) {
      throw Object.assign(new Error("Listing not found"), { statusCode: 404 });
    }
    const listing = listingViewFromRow(row);
    const isNpc = listing.listingKind === "npc";
    const companyId = listing.companyId;
    if (!isNpc && !companyId) {
      throw Object.assign(new Error("Listing has no live company"), {
        statusCode: 409,
      });
    }

    const holdings = await loadHoldingShares(listingId, accountId, client);
    const blocks = tradeBlockReasons({
      listing,
      accountId,
      side: "sell",
      qty,
      holdings,
      gameDayUtc: gameDay,
    });
    if (!blocks.canSell) {
      throw Object.assign(new Error(blocks.sellReason ?? "Cannot sell"), {
        statusCode: 400,
      });
    }

    const price = listing.price;
    const notional = price * qty;
    const fee = stockAndTonicFee(notional);
    const payout = stockAndTonicSellerPayout(notional);

    let freeCash = Number(row.company_cash ?? 0);
    let reserveAfter = Number(row.buyback_reserve ?? 0);
    if (isNpc) {
      const { rows: spentRows } = await client.query<{
        cash: string;
        reserve: string;
      }>(
        `UPDATE stock_listings
         SET npc_buyback_reserve = npc_buyback_reserve - $2,
             updated_at = now()
         WHERE id = $1 AND npc_buyback_reserve >= $2
         RETURNING npc_free_cash::text AS cash,
                   npc_buyback_reserve::text AS reserve`,
        [listingId, notional],
      );
      const spent = spentRows[0];
      if (!spent) {
        throw Object.assign(
          new Error(
            "Bank buyback reserve cannot cover this sale right now. Try a smaller quantity later.",
          ),
          { statusCode: 400 },
        );
      }
      freeCash = Number(spent.cash);
      reserveAfter = Number(spent.reserve);
    } else {
      const spent = await spendBuybackReserve(
        client,
        companyId!,
        notional,
        `Stock&Tonic buyback of ${qty} shares`,
        gameDay,
      );
      freeCash = spent.cash;
      reserveAfter = spent.reserveAfter;
    }

    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [accountId],
    );
    await applyMoneyDelta(
      client,
      accountId,
      payout,
      "stock_sell",
      `Stock&Tonic sell ${qty} × ${listing.companyName}`,
    );

    const bankAfter = listing.bankInventory + qty;
    const newPrice = stockApplyTradeImpact(price, qty, "sell");
    const fair = fairAfterTrade({
      isNpc,
      freeCash,
      reserve: reserveAfter,
      netEma: listing.netEma,
      totalShares: listing.totalShares,
    });

    await client.query(
      `UPDATE stock_listings
       SET bank_inventory = $2,
           price = $3,
           fair_value = $4,
           updated_at = now()
       WHERE id = $1`,
      [listingId, bankAfter, newPrice, fair],
    );

    const holdingsMine = await upsertHoldingDelta(
      client,
      listingId,
      accountId,
      -qty,
    );

    await client.query(
      `INSERT INTO stock_trades
         (listing_id, account_id, side, qty, price, notional, fee)
       VALUES ($1, $2, 'sell', $3, $4, $5, $6)`,
      [listingId, accountId, qty, price, notional, fee],
    );
    await recordPricePoint(
      client,
      listingId,
      newPrice,
      fair,
      "trade_sell",
      gameDay,
    );

    const { rows: moneyAfterRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const moneyAfter = Number(moneyAfterRows[0]?.money ?? 0);

    await client.query("COMMIT");

    return {
      ok: true,
      side: "sell",
      qty,
      price,
      notional,
      fee,
      moneyDelta: payout,
      moneyAfter,
      bankInventory: bankAfter,
      holdingsMine,
      listing: listingViewFromRow({
        ...row,
        bank_inventory: String(bankAfter),
        price: String(newPrice),
        fair_value: String(fair),
        buyback_reserve: String(reserveAfter),
        npc_buyback_reserve: isNpc
          ? String(reserveAfter)
          : row.npc_buyback_reserve,
        npc_free_cash: isNpc ? String(freeCash) : row.npc_free_cash,
      }),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
