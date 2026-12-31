/**
 * Amarket weekly shop: cards, ServerHub components, and ready viruses.
 * Stock is shared. First buyer takes the remaining piece.
 */
import {
  AMARKET_CARDS_BY_ID,
  AMARKET_SERIES_BY_ID,
  AMARKET_SHOP_CARD_STOCK_PER_PLAYER,
  AMARKET_SHOP_CONNECTED_DAYS,
  amarketShopVirusPrice,
  AMARKET_SHOP_WEEK_CARD_COUNT,
  AMARKET_SHOP_WEEK_COMPONENT_COUNT,
  AMARKET_SHOP_WEEK_VIRUS_COUNT,
  SERVER_COMPONENT_STOCK_PER_PLAYER,
  VIRUS_TYPE_NAMES,
  amarketKeepShopWeekSkus,
  amarketShopCardSkus,
  amarketShopComponentSkus,
  amarketShopCardPrice,
  amarketShopVirusSkus,
  amarketWeeklyStock,
  amarketWeeklyVirusStock,
  missionsWeekStartUtc,
  pickAmarketShopWeekSkus,
  serverComponentLabel,
  serverComponentPrice,
  type AmarketShopOfferView,
  type AmarketShopStatusResponse,
  type ServerComponentKind,
  type VirusTypeId,
} from "@h4ck/shared";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { settleCompletedAmarketSeries } from "./amarket.js";
import { grantInventoryComponent } from "./inventoryItems.js";
import { applyMoneyDelta } from "./ledger.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import { onMissionTrade, prepareMissionTrade } from "../missions/service.js";

function httpError(message: string, statusCode: number, code?: string) {
  return Object.assign(new Error(message), { statusCode, code });
}

async function requireAmarketShop(accountId: string): Promise<void> {
  if (!(await isAppInstalled(accountId, "amarket"))) {
    throw httpError("Amarket is not installed. Get it from Store", 403);
  }
}

function nextMondayUtc(weekStartUtc: string): string {
  const d = new Date(`${weekStartUtc}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
}

async function countConnectedPlayers(
  client: PoolClient,
  gameDayUtc: string,
): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n
     FROM accounts a
     JOIN player_state ps ON ps.account_id = a.id
     WHERE a.is_npc = FALSE
       AND a.anonymized_at IS NULL
       AND a.blocked_at IS NULL
       AND ps.last_login_game_day IS NOT NULL
       AND ps.last_login_game_day >= ($1::date - ($2::int - 1))`,
    [gameDayUtc, AMARKET_SHOP_CONNECTED_DAYS],
  );
  return Number(rows[0]?.n ?? 0);
}

function catalogBySku(): Map<
  string,
  { perPlayer?: number; virus?: boolean }
> {
  const out = new Map<string, { perPlayer?: number; virus?: boolean }>();
  for (const card of AMARKET_CARDS_BY_ID.values()) {
    const series = AMARKET_SERIES_BY_ID.get(card.seriesId)!;
    out.set(`card:${card.id}`, {
      perPlayer: AMARKET_SHOP_CARD_STOCK_PER_PLAYER[series.rarity],
    });
  }
  for (const sku of amarketShopComponentSkus()) {
    const level = Number(sku.split(":")[2]);
    out.set(sku, { perPlayer: SERVER_COMPONENT_STOCK_PER_PLAYER[level] });
  }
  for (const sku of amarketShopVirusSkus()) {
    out.set(sku, { virus: true });
  }
  return out;
}

function shopRng(): number {
  return randomInt(1_000_000_000) / 1_000_000_000;
}

async function insertWeekStock(
  client: PoolClient,
  weekStart: string,
  connected: number,
  skus: readonly string[],
): Promise<void> {
  const catalog = catalogBySku();
  for (const sku of skus) {
    const item = catalog.get(sku);
    if (!item) continue;
    const stock = item.virus
      ? amarketWeeklyVirusStock(connected)
      : amarketWeeklyStock(connected, item.perPlayer ?? 1);
    await client.query(
      `INSERT INTO amarket_shop_stock (week_start, sku, stock, remaining)
       VALUES ($1, $2, $3, $3)
       ON CONFLICT DO NOTHING`,
      [weekStart, sku, stock],
    );
  }
}

/**
 * A week opened before the weekly assortment still lists every catalog row.
 * Keep the already decided stock of the chosen pieces and drop the rest.
 */
async function trimShopWeekAssortment(
  client: PoolClient,
  weekStart: string,
): Promise<void> {
  const { rows } = await client.query<{ sku: string }>(
    `SELECT sku FROM amarket_shop_stock WHERE week_start = $1`,
    [weekStart],
  );
  const present = rows.map((row) => row.sku);
  const keep = new Set([
    ...amarketKeepShopWeekSkus(
      present.filter((sku) => sku.startsWith("card:")),
      amarketShopCardSkus(),
      AMARKET_SHOP_WEEK_CARD_COUNT,
      shopRng,
    ),
    ...amarketKeepShopWeekSkus(
      present.filter((sku) => sku.startsWith("component:")),
      amarketShopComponentSkus(),
      AMARKET_SHOP_WEEK_COMPONENT_COUNT,
      shopRng,
    ),
    ...amarketKeepShopWeekSkus(
      present.filter((sku) => sku.startsWith("virus:")),
      amarketShopVirusSkus(),
      AMARKET_SHOP_WEEK_VIRUS_COUNT,
      shopRng,
    ),
  ]);
  const drop = present.filter((sku) => !keep.has(sku));
  if (drop.length === 0) return;
  await client.query(
    `DELETE FROM amarket_shop_stock
     WHERE week_start = $1 AND sku = ANY($2::text[])`,
    [weekStart, drop],
  );
}

export async function ensureShopWeek(
  client: PoolClient,
  weekStart: string,
  gameDayUtc: string,
): Promise<number> {
  const existing = await client.query<{ connected_players: number }>(
    `SELECT connected_players FROM amarket_shop_weeks
     WHERE week_start = $1
     FOR UPDATE`,
    [weekStart],
  );
  if (existing.rows[0]) {
    await trimShopWeekAssortment(client, weekStart);
    return existing.rows[0].connected_players;
  }

  const connected = await countConnectedPlayers(client, gameDayUtc);
  const inserted = await client.query(
    `INSERT INTO amarket_shop_weeks (week_start, connected_players)
     VALUES ($1, $2)
     ON CONFLICT (week_start) DO NOTHING
     RETURNING connected_players`,
    [weekStart, connected],
  );
  if (inserted.rowCount === 0) {
    const again = await client.query<{ connected_players: number }>(
      `SELECT connected_players FROM amarket_shop_weeks
       WHERE week_start = $1
       FOR UPDATE`,
      [weekStart],
    );
    await trimShopWeekAssortment(client, weekStart);
    return again.rows[0]?.connected_players ?? connected;
  }
  await insertWeekStock(
    client,
    weekStart,
    connected,
    pickAmarketShopWeekSkus(shopRng),
  );
  return connected;
}

function offerFromSku(
  sku: string,
  remaining: number,
  stock: number,
): AmarketShopOfferView | null {
  if (sku.startsWith("card:")) {
    const cardId = sku.slice(5);
    const card = AMARKET_CARDS_BY_ID.get(cardId);
    if (!card) return null;
    const series = AMARKET_SERIES_BY_ID.get(card.seriesId)!;
    return {
      sku,
      category: "card",
      name: card.name,
      price: amarketShopCardPrice(series.rarity),
      remaining,
      stock,
      cardId,
      rarity: series.rarity,
      imagePath: card.imagePath,
      seriesId: card.seriesId,
    };
  }
  if (sku.startsWith("component:")) {
    const [, kind, levelText] = sku.split(":");
    const level = Number(levelText);
    return {
      sku,
      category: "component",
      name: serverComponentLabel(kind as ServerComponentKind, level),
      price: serverComponentPrice(level),
      remaining,
      stock,
      componentKind: kind as ServerComponentKind,
      componentLevel: level,
    };
  }
  if (sku.startsWith("virus:")) {
    const virusType = sku.slice(6) as VirusTypeId;
    return {
      sku,
      category: "virus",
      name: VIRUS_TYPE_NAMES[virusType] ?? virusType,
      price: amarketShopVirusPrice(virusType),
      remaining,
      stock,
      virusType,
    };
  }
  return null;
}

export async function getAmarketShopStatus(
  accountId: string,
): Promise<AmarketShopStatusResponse> {
  const installed = await isAppInstalled(accountId, "amarket");
  const clock = getGlobalClock();
  const weekStart = missionsWeekStartUtc(clock.gameDayUtc);
  const next = nextMondayUtc(weekStart);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const connected = installed
      ? await ensureShopWeek(client, weekStart, clock.gameDayUtc)
      : 0;
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const { rows: stockRows } = installed
      ? await client.query<{ sku: string; stock: number; remaining: number }>(
          `SELECT sku, stock, remaining FROM amarket_shop_stock
           WHERE week_start = $1
           ORDER BY sku`,
          [weekStart],
        )
      : { rows: [] };
    await client.query("COMMIT");
    const offers = stockRows
      .map((row) => offerFromSku(row.sku, row.remaining, row.stock))
      .filter((row): row is AmarketShopOfferView => row != null);
    const nextMs = Date.parse(`${next}T00:00:00.000Z`) - Date.now();
    return {
      installed,
      money: Number(moneyRows[0]?.money ?? 0),
      weekStartUtc: weekStart,
      nextRestockOnUtc: next,
      msUntilRestock: Math.max(0, nextMs),
      connectedPlayers: connected,
      offers,
      gameDayUtc: clock.gameDayUtc,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function addCardHolding(
  client: PoolClient,
  accountId: string,
  cardId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 1, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = amarket_holdings.qty + 1`,
    [accountId, cardId],
  );
}

export async function buyAmarketShopSku(
  accountId: string,
  sku: string,
): Promise<AmarketShopStatusResponse> {
  await requireAmarketShop(accountId);
  await assertAccountNotPoliceLocked(accountId);
  const buyingCard = sku.startsWith("card:");
  if (buyingCard) {
    await prepareMissionTrade(accountId, [{ kind: "buy_card", qty: 1 }]);
  }
  const clock = getGlobalClock();
  const weekStart = missionsWeekStartUtc(clock.gameDayUtc);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureShopWeek(client, weekStart, clock.gameDayUtc);
    const { rows: stockRows } = await client.query<{
      remaining: number;
    }>(
      `SELECT remaining FROM amarket_shop_stock
       WHERE week_start = $1 AND sku = $2
       FOR UPDATE`,
      [weekStart, sku],
    );
    const stock = stockRows[0];
    if (!stock || stock.remaining < 1) {
      throw httpError("This offer is sold out", 400, "SHOP_SOLD_OUT");
    }
    const offer = offerFromSku(sku, stock.remaining, stock.remaining);
    if (!offer) throw httpError("Unknown offer", 400);

    if (!(await isAppInstalled(accountId, "bigblackmarket"))) {
      throw httpError(
        "Install BigBlackMarket to keep items in your inventory",
        403,
      );
    }

    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    if (Number(moneyRows[0]?.money ?? 0) < offer.price) {
      throw httpError("Not enough money", 400, "INSUFFICIENT_FUNDS");
    }

    const taken = await client.query(
      `UPDATE amarket_shop_stock
       SET remaining = remaining - 1
       WHERE week_start = $1 AND sku = $2 AND remaining > 0`,
      [weekStart, sku],
    );
    if (taken.rowCount !== 1) {
      throw httpError("This offer is sold out", 400, "SHOP_SOLD_OUT");
    }

    await applyMoneyDelta(
      client,
      accountId,
      -offer.price,
      "amarket_store_buy",
      `Amarket · ${offer.name}`,
    );
    await client.query(
      `INSERT INTO amarket_shop_purchases (week_start, account_id, sku, price)
       VALUES ($1, $2, $3, $4)`,
      [weekStart, accountId, sku, offer.price],
    );

    if (offer.category === "card" && offer.cardId) {
      await addCardHolding(client, accountId, offer.cardId);
      await settleCompletedAmarketSeries(client, accountId);
    } else if (
      offer.category === "component" &&
      offer.componentKind &&
      offer.componentLevel
    ) {
      await grantInventoryComponent(
        client,
        accountId,
        offer.componentKind,
        offer.componentLevel,
      );
    } else if (offer.category === "virus" && offer.virusType) {
      await client.query(
        `INSERT INTO viruses (
           creator_account_id, owner_account_id, virus_type, status
         ) VALUES ($1, $1, $2, 'ready')`,
        [accountId, offer.virusType],
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  if (buyingCard) {
    await onMissionTrade(accountId, [{ kind: "buy_card", qty: 1 }]);
  }
  return getAmarketShopStatus(accountId);
}

export async function shopHasAffordableCard(
  accountId: string,
  money: number,
): Promise<boolean> {
  if (!(await isAppInstalled(accountId, "amarket"))) return false;
  if (!(await isAppInstalled(accountId, "bigblackmarket"))) return false;
  const clock = getGlobalClock();
  const weekStart = missionsWeekStartUtc(clock.gameDayUtc);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureShopWeek(client, weekStart, clock.gameDayUtc);
    const { rows } = await client.query<{ sku: string; remaining: number }>(
      `SELECT sku, remaining FROM amarket_shop_stock
       WHERE week_start = $1 AND remaining > 0 AND sku LIKE 'card:%'`,
      [weekStart],
    );
    await client.query("COMMIT");
    return rows.some((row) => {
      const offer = offerFromSku(row.sku, row.remaining, row.remaining);
      return offer != null && offer.price <= money;
    });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
