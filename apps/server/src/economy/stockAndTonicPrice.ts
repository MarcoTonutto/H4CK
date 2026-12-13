import {
  STOCK_NPC_FAIR_VALUE_DIVISOR,
  stockCompanyCapitalForValuation,
  stockFairValuePerShare,
  stockMidnightPriceStep,
  stockUpdateNetEma,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { addGameDays } from "./salary.js";
import { recordPricePoint } from "./stockAndTonicViews.js";

const NPC_STOCK_MIDNIGHT_WATERMARK =
  "stock_npc_midnight_last_settled_game_day";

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

  await applyMidnightPriceStep(client, {
    id: listing.id,
    price: Number(listing.price),
    netEma: listing.net_ema,
    dayCloseReference: Number(listing.day_close_reference),
    fairValueShares: Number(listing.total_shares),
    dayNet,
    freeCash: cashAfter,
    reserve,
    gameDay,
  });
}

/**
 * Midnight tick for seeded world (NPC) listings.
 * dayNet = 0 (no Entrepeniour income settle); same blend/noise/band as player.
 */
export async function runMidnightNpcStockPrices(
  now: Date = new Date(),
): Promise<{ settledDay: string | null; updated: number }> {
  const clock = getGlobalClock(now);
  const endedDay = addGameDays(clock.gameDayUtc, -1);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: wm } = await client.query<{ value: string }>(
      `SELECT value FROM world_state WHERE key = $1 FOR UPDATE`,
      [NPC_STOCK_MIDNIGHT_WATERMARK],
    );
    const last = wm[0]?.value ?? null;
    if (last && last >= endedDay) {
      await client.query("COMMIT");
      return { settledDay: null, updated: 0 };
    }

    const { rows } = await client.query<{
      id: string;
      price: string;
      net_ema: number;
      day_close_reference: string;
      total_shares: string;
      npc_free_cash: string;
      npc_buyback_reserve: string;
    }>(
      `SELECT id, price::text, net_ema, day_close_reference::text,
              total_shares::text, npc_free_cash::text, npc_buyback_reserve::text
       FROM stock_listings
       WHERE listing_kind = 'npc' AND status = 'listed'
       FOR UPDATE`,
    );

    let updated = 0;
    for (const listing of rows) {
      await applyMidnightPriceStep(client, {
        id: listing.id,
        price: Number(listing.price),
        netEma: listing.net_ema,
        dayCloseReference: Number(listing.day_close_reference),
        fairValueShares: STOCK_NPC_FAIR_VALUE_DIVISOR,
        dayNet: 0,
        freeCash: Number(listing.npc_free_cash),
        reserve: Number(listing.npc_buyback_reserve),
        gameDay: endedDay,
      });
      updated += 1;
    }

    await client.query(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()`,
      [NPC_STOCK_MIDNIGHT_WATERMARK, endedDay],
    );
    await client.query("COMMIT");
    return { settledDay: endedDay, updated };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function applyMidnightPriceStep(
  client: PoolClient,
  input: {
    id: string;
    price: number;
    netEma: number;
    dayCloseReference: number;
    /** Shares used only for fair-value division (player: total shares; NPC: CHOICE divisor). */
    fairValueShares: number;
    dayNet: number;
    freeCash: number;
    reserve: number;
    gameDay: string;
  },
): Promise<void> {
  const netEma = stockUpdateNetEma(input.netEma, input.dayNet);
  const fair = stockFairValuePerShare({
    cash: stockCompanyCapitalForValuation(input.freeCash, input.reserve),
    netEma,
    totalShares: input.fairValueShares,
  });
  const noiseU01 =
    (Math.abs(hashString(`${input.id}:${input.gameDay}`) % 10_000) + 0.5) /
    10_000;
  const nextPrice = stockMidnightPriceStep({
    price: input.price,
    fair,
    dayCloseReference: input.dayCloseReference,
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
    [input.id, netEma, fair, nextPrice],
  );
  await recordPricePoint(
    client,
    input.id,
    nextPrice,
    fair,
    "midnight",
    input.gameDay,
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
