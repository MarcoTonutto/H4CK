/**
 * Admin Stock&Tonic share grant/revoke (no market price impact).
 * CHOICE: write stock_trades as buy/sell at current listing price, fee 0;
 * update holdings avg_cost like a normal buy; move shares vs bank_inventory;
 * never change stock_listings.price / fair_value / company cash / wallet.
 */
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

export type AdminStockSide = "grant" | "revoke";

export interface AdminStockAdjustResult {
  listingId: string;
  companyName: string;
  side: AdminStockSide;
  qty: number;
  price: number;
  sharesAfter: number;
  avgCostAfter: number;
  bankInventoryAfter: number;
}

async function upsertHoldingForAdmin(
  client: PoolClient,
  listingId: string,
  accountId: string,
  delta: number,
  unitPrice: number,
): Promise<{ shares: number; avgCost: number }> {
  const unit = Math.max(1, Math.floor(unitPrice));
  const { rows: existing } = await client.query<{
    shares: string;
    avg_cost: string;
  }>(
    `SELECT shares::text, avg_cost::text FROM stock_holdings
     WHERE listing_id = $1 AND account_id = $2
     FOR UPDATE`,
    [listingId, accountId],
  );

  if (delta > 0) {
    if (!existing[0]) {
      const { rows } = await client.query<{
        shares: string;
        avg_cost: string;
      }>(
        `INSERT INTO stock_holdings (listing_id, account_id, shares, avg_cost)
         VALUES ($1, $2, $3, $4)
         RETURNING shares::text, avg_cost::text`,
        [listingId, accountId, delta, unit],
      );
      return {
        shares: Number(rows[0]!.shares),
        avgCost: Number(rows[0]!.avg_cost),
      };
    }
    const oldShares = Number(existing[0].shares);
    const oldAvg = Number(existing[0].avg_cost);
    const newShares = oldShares + delta;
    const newAvg = Math.floor(
      (oldShares * oldAvg + delta * unit) / newShares,
    );
    const { rows } = await client.query<{
      shares: string;
      avg_cost: string;
    }>(
      `UPDATE stock_holdings
       SET shares = $3, avg_cost = $4, updated_at = now()
       WHERE listing_id = $1 AND account_id = $2
       RETURNING shares::text, avg_cost::text`,
      [listingId, accountId, newShares, newAvg],
    );
    return {
      shares: Number(rows[0]!.shares),
      avgCost: Number(rows[0]!.avg_cost),
    };
  }

  if (!existing[0]) {
    throw httpError("Player has no shares in this listing", 400);
  }
  const { rows } = await client.query<{
    shares: string;
    avg_cost: string;
  }>(
    `UPDATE stock_holdings
     SET shares = shares + $3, updated_at = now()
     WHERE listing_id = $1 AND account_id = $2 AND shares >= $4
     RETURNING shares::text, avg_cost::text`,
    [listingId, accountId, delta, -delta],
  );
  if (!rows[0]) {
    throw httpError("Not enough shares to revoke", 400);
  }
  return {
    shares: Number(rows[0].shares),
    avgCost: Number(rows[0].avg_cost),
  };
}

/**
 * Move shares between bank inventory and a player holding.
 * Does not change listing price. Records a fee-0 trade for history.
 */
export async function adminAdjustStockSharesInTx(
  client: PoolClient,
  opts: {
    accountId: string;
    listingId: string;
    side: AdminStockSide;
    qty: number;
    reason: string;
  },
): Promise<AdminStockAdjustResult> {
  const qty = Math.floor(opts.qty);
  if (!Number.isInteger(qty) || qty <= 0) {
    throw httpError("Quantity must be a whole number greater than zero", 400);
  }
  if (qty > 1_000_000_000_000) {
    throw httpError("Quantity too large", 400);
  }

  const { rows: listingRows } = await client.query<{
    id: string;
    company_name: string;
    price: string;
    bank_inventory: string;
    status: string;
  }>(
    `SELECT sl.id,
            COALESCE(NULLIF(sl.company_name, ''), pc.name, 'Company') AS company_name,
            sl.price::text, sl.bank_inventory::text, sl.status
     FROM stock_listings sl
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sl.id = $1
     FOR UPDATE OF sl`,
    [opts.listingId],
  );
  const listing = listingRows[0];
  if (!listing || listing.status !== "listed") {
    throw httpError("Listed company not found", 404);
  }

  const price = Number(listing.price);
  const bank = Number(listing.bank_inventory);

  if (opts.side === "grant") {
    if (bank < qty) {
      throw httpError(
        `Bank inventory has only ${bank} shares available`,
        400,
      );
    }
    const holding = await upsertHoldingForAdmin(
      client,
      opts.listingId,
      opts.accountId,
      qty,
      price,
    );
    const { rows: bankRows } = await client.query<{ bank_inventory: string }>(
      `UPDATE stock_listings
       SET bank_inventory = bank_inventory - $2, updated_at = now()
       WHERE id = $1
       RETURNING bank_inventory::text`,
      [opts.listingId, qty],
    );
    const notional = qty * price;
    await client.query(
      `INSERT INTO stock_trades
         (listing_id, account_id, side, qty, price, notional, fee)
       VALUES ($1, $2, 'buy', $3, $4, $5, 0)`,
      [opts.listingId, opts.accountId, qty, price, notional],
    );
    return {
      listingId: opts.listingId,
      companyName: listing.company_name,
      side: "grant",
      qty,
      price,
      sharesAfter: holding.shares,
      avgCostAfter: holding.avgCost,
      bankInventoryAfter: Number(bankRows[0]!.bank_inventory),
    };
  }

  const holding = await upsertHoldingForAdmin(
    client,
    opts.listingId,
    opts.accountId,
    -qty,
    price,
  );
  const { rows: bankRows } = await client.query<{ bank_inventory: string }>(
    `UPDATE stock_listings
     SET bank_inventory = bank_inventory + $2, updated_at = now()
     WHERE id = $1
     RETURNING bank_inventory::text`,
    [opts.listingId, qty],
  );
  const notional = qty * price;
  await client.query(
    `INSERT INTO stock_trades
       (listing_id, account_id, side, qty, price, notional, fee)
     VALUES ($1, $2, 'sell', $3, $4, $5, 0)`,
    [opts.listingId, opts.accountId, qty, price, notional],
  );
  return {
    listingId: opts.listingId,
    companyName: listing.company_name,
    side: "revoke",
    qty,
    price,
    sharesAfter: holding.shares,
    avgCostAfter: holding.avgCost,
    bankInventoryAfter: Number(bankRows[0]!.bank_inventory),
  };
}

export async function listListedCompaniesForAdmin(): Promise<
  Array<{
    listingId: string;
    companyName: string;
    price: number;
    bankInventory: number;
  }>
> {
  const { rows } = await pool.query<{
    id: string;
    company_name: string;
    price: string;
    bank_inventory: string;
  }>(
    `SELECT sl.id,
            COALESCE(NULLIF(sl.company_name, ''), pc.name, 'Company') AS company_name,
            sl.price::text, sl.bank_inventory::text
     FROM stock_listings sl
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sl.status = 'listed'
     ORDER BY company_name ASC`,
  );
  return rows.map((row) => ({
    listingId: row.id,
    companyName: row.company_name,
    price: Number(row.price),
    bankInventory: Number(row.bank_inventory),
  }));
}

export async function listHoldingsDetailForAdmin(
  accountId: string,
): Promise<
  Array<{
    listingId: string;
    companyName: string;
    shares: number;
    price: number;
    avgCost: number;
    marketValue: number;
    costBasis: number;
    pnl: number;
  }>
> {
  const { rows } = await pool.query<{
    listing_id: string;
    company_name: string;
    shares: string;
    price: string;
    avg_cost: string;
  }>(
    `SELECT sh.listing_id,
            COALESCE(NULLIF(sl.company_name, ''), pc.name, 'Company') AS company_name,
            sh.shares::text, sl.price::text, sh.avg_cost::text
     FROM stock_holdings sh
     JOIN stock_listings sl ON sl.id = sh.listing_id AND sl.status = 'listed'
     LEFT JOIN player_companies pc ON pc.id = sl.company_id
     WHERE sh.account_id = $1 AND sh.shares > 0
     ORDER BY company_name ASC`,
    [accountId],
  );
  return rows.map((row) => {
    const shares = Number(row.shares);
    const price = Number(row.price);
    const avgCost = Number(row.avg_cost);
    const marketValue = shares * price;
    const costBasis = shares * avgCost;
    return {
      listingId: row.listing_id,
      companyName: row.company_name,
      shares,
      price,
      avgCost,
      marketValue,
      costBasis,
      pnl: marketValue - costBasis,
    };
  });
}
