/**
 * Amarket daily shop: cards, ServerHub components, and ready viruses.
 * Stock is shared. First buyer takes the remaining piece.
 * Restock happens every game day, with no player-count gate.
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
  amarketMixShopDayOffers,
  amarketWeeklyStock,
  amarketWeeklyVirusStock,
  pickAmarketShopWeekSkus,
  serverComponentLabel,
  serverComponentPrice,
  type AmarketShopOfferView,
  type AmarketShopStatusResponse,
  type ServerComponentKind,
  type VirusTypeId,
  VANITY_SPECIALS,
  VANITY_SPECIALS_BY_ID,
  VANITY_SPECIAL_PRICE,
  VANITY_SPECIAL_STOCK,
  VANITY_ULTRA_CARDS,
  VANITY_ULTRA_CARD_PRICE,
  VANITY_ULTRA_CARD_STOCK,
  vanityDailySpecialRoll,
  vanitySpecialSku,
  vanityUltraCardRoll,
  vanityUltraCardSku,
} from "@h4ck/shared";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { settleCompletedAmarketSeries } from "./amarket.js";
import { grantInventoryComponent } from "./inventoryItems.js";
import { grantInventorySpecial } from "./specialItems.js";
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

function nextGameDayUtc(gameDayUtc: string): string {
  const d = new Date(`${gameDayUtc}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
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

async function insertDayStock(
  client: PoolClient,
  gameDayUtc: string,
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
      `INSERT INTO amarket_shop_day_stock (game_day, sku, stock, remaining)
       VALUES ($1, $2, $3, $3)
       ON CONFLICT DO NOTHING`,
      [gameDayUtc, sku, stock],
    );
  }
}

/**
 * If extra catalog rows land on today's shelf, keep the already decided
 * assortment counts and drop the rest.
 */
async function trimShopDayAssortment(
  client: PoolClient,
  gameDayUtc: string,
): Promise<void> {
  const { rows } = await client.query<{ sku: string }>(
    `SELECT sku FROM amarket_shop_day_stock WHERE game_day = $1`,
    [gameDayUtc],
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
  const drop = present.filter(
    (sku) => !keep.has(sku) && !sku.startsWith("card:ultra-"),
  );
  if (drop.length === 0) return;
  await client.query(
    `DELETE FROM amarket_shop_day_stock
     WHERE game_day = $1 AND sku = ANY($2::text[])`,
    [gameDayUtc, drop],
  );
}

export async function ensureShopDay(
  client: PoolClient,
  gameDayUtc: string,
): Promise<number> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
    `amarket_shop_day:${gameDayUtc}`,
  ]);
  const existing = await client.query<{ connected_players: number }>(
    `SELECT connected_players FROM amarket_shop_days
     WHERE game_day = $1
     FOR UPDATE`,
    [gameDayUtc],
  );
  if (existing.rows[0]) {
    await trimShopDayAssortment(client, gameDayUtc);
    await insertUltraCardIfRolled(client, gameDayUtc);
    return existing.rows[0].connected_players;
  }

  const connected = await countConnectedPlayers(client, gameDayUtc);
  const inserted = await client.query(
    `INSERT INTO amarket_shop_days (game_day, connected_players)
     VALUES ($1, $2)
     ON CONFLICT (game_day) DO NOTHING
     RETURNING connected_players`,
    [gameDayUtc, connected],
  );
  if (inserted.rowCount === 0) {
    const again = await client.query<{ connected_players: number }>(
      `SELECT connected_players FROM amarket_shop_days
       WHERE game_day = $1
       FOR UPDATE`,
      [gameDayUtc],
    );
    await trimShopDayAssortment(client, gameDayUtc);
    await insertUltraCardIfRolled(client, gameDayUtc);
    return again.rows[0]?.connected_players ?? connected;
  }
  await insertDayStock(
    client,
    gameDayUtc,
    connected,
    pickAmarketShopWeekSkus(shopRng),
  );
  await insertUltraCardIfRolled(client, gameDayUtc);
  return connected;
}

async function insertUltraCardIfRolled(
  client: PoolClient,
  gameDayUtc: string,
): Promise<void> {
  const existing = await client.query(
    `SELECT 1 FROM amarket_shop_day_stock
     WHERE game_day = $1 AND sku LIKE 'card:ultra-%'
     LIMIT 1`,
    [gameDayUtc],
  );
  if ((existing.rowCount ?? 0) > 0) return;
  if (!vanityUltraCardRoll(shopRng)) {
    await client.query(
      `INSERT INTO amarket_shop_day_stock (game_day, sku, stock, remaining)
       VALUES ($1, 'card:ultra-rolled', 0, 0)
       ON CONFLICT DO NOTHING`,
      [gameDayUtc],
    );
    return;
  }
  const card =
    VANITY_ULTRA_CARDS[randomInt(VANITY_ULTRA_CARDS.length)]!;
  await client.query(
    `INSERT INTO amarket_shop_day_stock (game_day, sku, stock, remaining)
     VALUES ($1, $2, $3, $3)
     ON CONFLICT DO NOTHING`,
    [gameDayUtc, vanityUltraCardSku(card.id), VANITY_ULTRA_CARD_STOCK],
  );
}

async function ensureDailySpecials(
  client: PoolClient,
  gameDayUtc: string,
): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
    `amarket_daily_specials:${gameDayUtc}`,
  ]);
  const { rows } = await client.query<{ sku: string }>(
    `SELECT sku FROM amarket_daily_specials WHERE game_day = $1`,
    [gameDayUtc],
  );
  if (rows.length > 0) return;
  for (const item of VANITY_SPECIALS) {
    const hit = vanityDailySpecialRoll(shopRng);
    await client.query(
      `INSERT INTO amarket_daily_specials (game_day, sku, stock, remaining)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [
        gameDayUtc,
        vanitySpecialSku(item.id),
        hit ? VANITY_SPECIAL_STOCK : 0,
        hit ? VANITY_SPECIAL_STOCK : 0,
      ],
    );
  }
}

function offerFromSku(
  sku: string,
  remaining: number,
  stock: number,
): AmarketShopOfferView | null {
  if (sku.startsWith("card:")) {
    const cardId = sku.slice(5);
    const ultra = VANITY_ULTRA_CARDS.find((card) => card.id === cardId);
    if (ultra) {
      return {
        sku,
        category: "card",
        name: ultra.name,
        price: VANITY_ULTRA_CARD_PRICE,
        remaining,
        stock,
        cardId,
        rarity: "ultra",
        imagePath: ultra.imagePath,
        seriesId: ultra.seriesId,
      };
    }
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
  if (sku.startsWith("special:")) {
    const specialId = sku.slice(8);
    const item = VANITY_SPECIALS_BY_ID.get(specialId);
    if (!item) return null;
    return {
      sku,
      category: "special",
      name: item.name,
      price: VANITY_SPECIAL_PRICE,
      remaining,
      stock,
      specialId,
      media: item.media,
      assetPath: item.assetPath,
      imagePath: item.previewPath,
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
  const shopDay = clock.gameDayUtc;
  const next = nextGameDayUtc(shopDay);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const connected = installed
      ? await ensureShopDay(client, shopDay)
      : 0;
    if (installed) {
      await ensureDailySpecials(client, clock.gameDayUtc);
    }
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const { rows: stockRows } = installed
      ? await client.query<{ sku: string; stock: number; remaining: number }>(
          `SELECT sku, stock, remaining FROM amarket_shop_day_stock
           WHERE game_day = $1
           ORDER BY sku`,
          [shopDay],
        )
      : { rows: [] };
    const { rows: specialRows } = installed
      ? await client.query<{ sku: string; stock: number; remaining: number }>(
          `SELECT sku, stock, remaining FROM amarket_daily_specials
           WHERE game_day = $1 AND stock > 0
           ORDER BY sku`,
          [clock.gameDayUtc],
        )
      : { rows: [] };
    await client.query("COMMIT");
    const offers = amarketMixShopDayOffers(
      [...stockRows, ...specialRows]
        .map((row) => offerFromSku(row.sku, row.remaining, row.stock))
        .filter((row): row is AmarketShopOfferView => row != null),
      shopDay,
    );
    const nextMs = Date.parse(`${next}T00:00:00.000Z`) - Date.now();
    return {
      installed,
      money: Number(moneyRows[0]?.money ?? 0),
      weekStartUtc: shopDay,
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
  const shopDay = clock.gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureShopDay(client, shopDay);
    await ensureDailySpecials(client, shopDay);
    const buyingSpecial = sku.startsWith("special:");
    const { rows: stockRows } = buyingSpecial
      ? await client.query<{ remaining: number }>(
          `SELECT remaining FROM amarket_daily_specials
           WHERE game_day = $1 AND sku = $2
           FOR UPDATE`,
          [shopDay, sku],
        )
      : await client.query<{ remaining: number }>(
          `SELECT remaining FROM amarket_shop_day_stock
           WHERE game_day = $1 AND sku = $2
           FOR UPDATE`,
          [shopDay, sku],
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

    const taken = buyingSpecial
      ? await client.query(
          `UPDATE amarket_daily_specials
           SET remaining = remaining - 1
           WHERE game_day = $1 AND sku = $2 AND remaining > 0`,
          [shopDay, sku],
        )
      : await client.query(
          `UPDATE amarket_shop_day_stock
           SET remaining = remaining - 1
           WHERE game_day = $1 AND sku = $2 AND remaining > 0`,
          [shopDay, sku],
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
      [shopDay, accountId, sku, offer.price],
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
    } else if (offer.category === "special" && offer.specialId) {
      await grantInventorySpecial(client, accountId, offer.specialId);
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
  const shopDay = clock.gameDayUtc;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureShopDay(client, shopDay);
    const { rows } = await client.query<{ sku: string; remaining: number }>(
      `SELECT sku, remaining FROM amarket_shop_day_stock
       WHERE game_day = $1 AND remaining > 0 AND sku LIKE 'card:%'`,
      [shopDay],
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
