/**
 * Amarket: album, packs, card listings/bounties, login/activity grants.
 */
import {
  AMARKET_APP_ID,
  AMARKET_CARD_LISTING_TTL_DAYS,
  AMARKET_CARDS_BY_ID,
  AMARKET_PREMIUM_PACK_CARDS,
  AMARKET_PREMIUM_PACK_DAILY_LIMIT,
  AMARKET_PREMIUM_PACK_PRICE,
  AMARKET_SCAM_DROP_CHANCE,
  AMARKET_SERIES,
  AMARKET_SERIES_BY_ID,
  AMARKET_STANDARD_PACK_CARDS,
  AMARKET_STANDARD_PACK_DAILY_LIMIT,
  AMARKET_STANDARD_PACK_PRICE,
  AMARKET_STEAL_DROP_CHANCE,
  AMARKET_SUGGESTED_MIN_SALES,
  AMARKET_SUGGESTED_SALES_WINDOW,
  amarketPackRarityWeights,
  amarketCardBuyerTotal,
  amarketCardFee,
  amarketCardSellerPayout,
  amarketMedian,
  amarketSeriesPrize,
  amarketStoreCycleDayRange,
  amarketStoreCycleIndex,
  amarketStoreOffersForCycle,
  amarketSuggestedFloor,
  type AmarketAuditKind,
  type AmarketBountyView,
  type AmarketListingView,
  type AmarketOpenPackResponse,
  type AmarketPackKind,
  type AmarketSeriesProgressView,
  type AmarketStatusResponse,
  type AmarketStoreOfferView,
  type AmarketStoreRotationView,
  type AmarketSuggestedPrice,
} from "@h4ck/shared";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import {
  drawActivityCard,
  drawLoginCard,
  drawPackCards,
} from "./amarketDraw.js";
import { applyMoneyDelta } from "./ledger.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";

async function requireAmarket(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, AMARKET_APP_ID);
  if (!installed) {
    throw Object.assign(
      new Error("Amarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "AMARKET_NOT_INSTALLED" },
    );
  }
}

async function writeAudit(
  client: PoolClient,
  accountId: string,
  kind: AmarketAuditKind,
  detail: Record<string, unknown>,
): Promise<void> {
  await client.query(
    `INSERT INTO amarket_audit_log (account_id, kind, detail)
     VALUES ($1, $2, $3::jsonb)`,
    [accountId, kind, JSON.stringify(detail)],
  );
}

async function addHolding(
  client: PoolClient,
  accountId: string,
  cardId: string,
  qty: number,
): Promise<void> {
  if (qty <= 0) return;
  await client.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, $3, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = amarket_holdings.qty + EXCLUDED.qty`,
    [accountId, cardId, qty],
  );
}

async function lockHolding(
  client: PoolClient,
  accountId: string,
  cardId: string,
): Promise<{ qty: number; listed_qty: number } | null> {
  const { rows } = await client.query<{ qty: number; listed_qty: number }>(
    `SELECT qty, listed_qty FROM amarket_holdings
     WHERE account_id = $1 AND card_id = $2
     FOR UPDATE`,
    [accountId, cardId],
  );
  return rows[0] ?? null;
}

/** Claim series prizes for any newly completed series; returns payouts. */
async function claimNewSeriesPrizes(
  client: PoolClient,
  accountId: string,
): Promise<Array<{ seriesId: string; amount: number }>> {
  const { rows: holdings } = await client.query<{ card_id: string }>(
    `SELECT card_id FROM amarket_holdings
     WHERE account_id = $1 AND qty > 0`,
    [accountId],
  );
  const owned = new Set(holdings.map((r) => r.card_id));
  const { rows: claimed } = await client.query<{ series_id: string }>(
    `SELECT series_id FROM amarket_series_prizes WHERE account_id = $1`,
    [accountId],
  );
  const already = new Set(claimed.map((r) => r.series_id));
  const paid: Array<{ seriesId: string; amount: number }> = [];

  for (const series of AMARKET_SERIES) {
    if (already.has(series.id)) continue;
    const complete = series.cards.every((c) => owned.has(c.id));
    if (!complete) continue;
    const amount = amarketSeriesPrize(series.rarity);
    await client.query(
      `INSERT INTO amarket_series_prizes (account_id, series_id, amount)
       VALUES ($1, $2, $3)`,
      [accountId, series.id, amount],
    );
    await applyMoneyDelta(
      client,
      accountId,
      amount,
      "amarket_series_prize",
      `Amarket series prize · ${series.name}`,
    );
    await writeAudit(client, accountId, "series_prize", {
      seriesId: series.id,
      amount,
    });
    paid.push({ seriesId: series.id, amount });
  }
  return paid;
}

async function nickFor(
  client: PoolClient,
  accountId: string,
): Promise<string> {
  const { rows } = await client.query<{ nick: string | null }>(
    `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.nick?.trim() || "Player";
}

export async function expireDueAmarketListings(
  client?: PoolClient,
): Promise<number> {
  const own = !client;
  const runner = client ?? (await pool.connect());
  try {
    if (own) await runner.query("BEGIN");
    const { rows } = await runner.query<{
      id: string;
      seller_account_id: string;
      card_id: string;
      qty: number;
    }>(
      `SELECT id, seller_account_id, card_id, qty
       FROM amarket_card_listings
       WHERE status = 'active' AND expires_at <= now()
       FOR UPDATE`,
    );
    for (const row of rows) {
      await runner.query(
        `UPDATE amarket_card_listings SET status = 'expired' WHERE id = $1`,
        [row.id],
      );
      await runner.query(
        `UPDATE amarket_holdings
         SET listed_qty = GREATEST(0, listed_qty - $3)
         WHERE account_id = $1 AND card_id = $2`,
        [row.seller_account_id, row.card_id, row.qty],
      );
      await writeAudit(runner, row.seller_account_id, "listing_expire", {
        listingId: row.id,
        cardId: row.card_id,
        qty: row.qty,
      });
    }
    if (own) await runner.query("COMMIT");
    return rows.length;
  } catch (err) {
    if (own) await runner.query("ROLLBACK");
    throw err;
  } finally {
    if (own) runner.release();
  }
}

/** Hide leftover orders from accounts that were closed before this rule. */
export async function cancelClosedAccountAmarketOrders(
  client?: PoolClient,
): Promise<void> {
  const own = !client;
  const runner = client ?? (await pool.connect());
  try {
    if (own) await runner.query("BEGIN");
    const { rows: listings } = await runner.query<{
      id: string;
      seller_account_id: string;
      card_id: string;
      qty: number;
    }>(
      `SELECT l.id, l.seller_account_id, l.card_id, l.qty
       FROM amarket_card_listings l
       JOIN accounts a ON a.id = l.seller_account_id
       WHERE l.status = 'active' AND a.anonymized_at IS NOT NULL
       FOR UPDATE OF l`,
    );
    for (const row of listings) {
      await runner.query(
        `UPDATE amarket_card_listings SET status = 'cancelled' WHERE id = $1`,
        [row.id],
      );
      await runner.query(
        `UPDATE amarket_holdings
         SET listed_qty = GREATEST(0, listed_qty - $3)
         WHERE account_id = $1 AND card_id = $2`,
        [row.seller_account_id, row.card_id, row.qty],
      );
    }
    const { rows: bounties } = await runner.query<{
      id: string;
      poster_account_id: string;
      escrow_amount: string;
      card_id: string;
      qty: number;
    }>(
      `SELECT b.id, b.poster_account_id, b.escrow_amount::text, b.card_id, b.qty
       FROM amarket_card_bounties b
       JOIN accounts a ON a.id = b.poster_account_id
       WHERE b.status = 'active' AND a.anonymized_at IS NOT NULL
       FOR UPDATE OF b`,
    );
    for (const row of bounties) {
      await runner.query(
        `UPDATE amarket_card_bounties SET status = 'cancelled' WHERE id = $1`,
        [row.id],
      );
      const escrow = Number(row.escrow_amount);
      if (escrow > 0) {
        await applyMoneyDelta(
          runner,
          row.poster_account_id,
          escrow,
          "amarket_bounty_refund",
          `Amarket bounty cancelled · ${row.card_id} ×${row.qty}`,
        );
      }
    }
    if (own) await runner.query("COMMIT");
  } catch (err) {
    if (own) await runner.query("ROLLBACK");
    throw err;
  } finally {
    if (own) runner.release();
  }
}

export async function expireDueAmarketBounties(
  client?: PoolClient,
): Promise<number> {
  const own = !client;
  const runner = client ?? (await pool.connect());
  try {
    if (own) await runner.query("BEGIN");
    const { rows } = await runner.query<{
      id: string;
      poster_account_id: string;
      escrow_amount: string;
      card_id: string;
      qty: number;
    }>(
      `SELECT id, poster_account_id, escrow_amount::text, card_id, qty
       FROM amarket_card_bounties
       WHERE status = 'active' AND expires_at <= now()
       FOR UPDATE`,
    );
    for (const row of rows) {
      const escrow = Number(row.escrow_amount);
      await runner.query(
        `UPDATE amarket_card_bounties SET status = 'expired' WHERE id = $1`,
        [row.id],
      );
      if (escrow > 0) {
        await applyMoneyDelta(
          runner,
          row.poster_account_id,
          escrow,
          "amarket_bounty_refund",
          `Amarket bounty expired · ${row.card_id} ×${row.qty}`,
        );
      }
      await writeAudit(runner, row.poster_account_id, "bounty_expire", {
        bountyId: row.id,
        cardId: row.card_id,
        qty: row.qty,
      });
    }
    if (own) await runner.query("COMMIT");
    return rows.length;
  } catch (err) {
    if (own) await runner.query("ROLLBACK");
    throw err;
  } finally {
    if (own) runner.release();
  }
}

async function loadSuggestedPrices(
  client: PoolClient,
): Promise<AmarketSuggestedPrice[]> {
  const out: AmarketSuggestedPrice[] = [];
  for (const series of AMARKET_SERIES) {
    for (const card of series.cards) {
      const { rows } = await client.query<{ price: string }>(
        `SELECT price::text FROM amarket_card_listings
         WHERE card_id = $1 AND status = 'sold' AND sold_at IS NOT NULL
         ORDER BY sold_at DESC
         LIMIT $2`,
        [card.id, AMARKET_SUGGESTED_SALES_WINDOW],
      );
      const prices = rows.map((r) => Number(r.price));
      if (prices.length >= AMARKET_SUGGESTED_MIN_SALES) {
        out.push({
          cardId: card.id,
          suggested: amarketMedian(prices),
          source: "median",
          sampleSize: prices.length,
        });
      } else {
        out.push({
          cardId: card.id,
          suggested: amarketSuggestedFloor(series.rarity),
          source: "floor",
          sampleSize: prices.length,
        });
      }
    }
  }
  return out;
}

async function buildSeriesProgress(
  client: PoolClient,
  accountId: string,
): Promise<AmarketSeriesProgressView[]> {
  const { rows: holdings } = await client.query<{
    card_id: string;
    qty: number;
    listed_qty: number;
  }>(
    `SELECT card_id, qty, listed_qty FROM amarket_holdings WHERE account_id = $1`,
    [accountId],
  );
  const map = new Map(
    holdings.map((h) => [
      h.card_id,
      { qty: h.qty, listedQty: h.listed_qty },
    ]),
  );
  const { rows: prizes } = await client.query<{ series_id: string }>(
    `SELECT series_id FROM amarket_series_prizes WHERE account_id = $1`,
    [accountId],
  );
  const claimed = new Set(prizes.map((p) => p.series_id));

  return AMARKET_SERIES.map((series) => {
    const cards = series.cards.map((c) => {
      const h = map.get(c.id);
      const qty = h?.qty ?? 0;
      const listedQty = h?.listedQty ?? 0;
      return {
        cardId: c.id,
        name: c.name,
        imagePath: c.imagePath,
        index: c.index,
        qty,
        listedQty,
        availableQty: Math.max(0, qty - listedQty),
        owned: qty > 0,
      };
    });
    const ownedUnique = cards.filter((c) => c.owned).length;
    const complete = ownedUnique >= series.cards.length;
    return {
      seriesId: series.id,
      name: series.name,
      rarity: series.rarity,
      prize: amarketSeriesPrize(series.rarity),
      ownedUnique,
      totalCards: series.cards.length,
      complete,
      prizeClaimed: claimed.has(series.id),
      cards,
    };
  });
}

async function packInfo(
  client: PoolClient,
  accountId: string,
  gameDay: string,
): Promise<AmarketStatusResponse["packs"]> {
  const { rows } = await client.query<{
    pack_kind: string;
    opened_count: number;
  }>(
    `SELECT pack_kind, opened_count FROM amarket_pack_opens
     WHERE account_id = $1 AND game_day = $2::date`,
    [accountId, gameDay],
  );
  const opened = new Map(rows.map((r) => [r.pack_kind, r.opened_count]));
  const std = opened.get("standard") ?? 0;
  const prem = opened.get("premium") ?? 0;
  return [
    {
      kind: "standard",
      price: AMARKET_STANDARD_PACK_PRICE,
      cardCount: AMARKET_STANDARD_PACK_CARDS,
      dailyLimit: AMARKET_STANDARD_PACK_DAILY_LIMIT,
      openedToday: std,
      remainingToday: Math.max(0, AMARKET_STANDARD_PACK_DAILY_LIMIT - std),
      rarityOdds: amarketPackRarityWeights("standard"),
    },
    {
      kind: "premium",
      price: AMARKET_PREMIUM_PACK_PRICE,
      cardCount: AMARKET_PREMIUM_PACK_CARDS,
      dailyLimit: AMARKET_PREMIUM_PACK_DAILY_LIMIT,
      openedToday: prem,
      remainingToday: Math.max(0, AMARKET_PREMIUM_PACK_DAILY_LIMIT - prem),
      rarityOdds: amarketPackRarityWeights("premium"),
    },
  ];
}

function listingView(
  row: {
    id: string;
    seller_account_id: string;
    seller_nick: string | null;
    card_id: string;
    qty: number;
    price: string;
    status: AmarketListingView["status"];
    created_at: Date;
    expires_at: Date;
  },
  viewerId: string,
): AmarketListingView {
  const def = AMARKET_CARDS_BY_ID.get(row.card_id)!;
  const series = AMARKET_SERIES_BY_ID.get(def.seriesId)!;
  return {
    id: row.id,
    sellerAccountId: row.seller_account_id,
    sellerNick: row.seller_nick?.trim() || "Player",
    cardId: row.card_id,
    cardName: def.name,
    seriesId: def.seriesId,
    rarity: series.rarity,
    imagePath: def.imagePath,
    qty: row.qty,
    price: Number(row.price),
    status: row.status,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    mine: row.seller_account_id === viewerId,
  };
}

export async function getAmarketStatus(
  accountId: string,
): Promise<AmarketStatusResponse> {
  await requireAmarket(accountId);
  await expireDueAmarketListings();
  await expireDueAmarketBounties();
  await cancelClosedAccountAmarketOrders();
  const clock = getGlobalClock();
  const client = await pool.connect();
  try {
    const series = await buildSeriesProgress(client, accountId);
    const packs = await packInfo(client, accountId, clock.gameDayUtc);
    const { rows: listingRows } = await client.query<{
      id: string;
      seller_account_id: string;
      seller_nick: string | null;
      card_id: string;
      qty: number;
      price: string;
      status: AmarketListingView["status"];
      created_at: Date;
      expires_at: Date;
    }>(
      `SELECT l.id, l.seller_account_id, p.nick AS seller_nick, l.card_id,
              l.qty, l.price::text, l.status, l.created_at, l.expires_at
       FROM amarket_card_listings l
       LEFT JOIN userfaces_profiles p ON p.account_id = l.seller_account_id
       JOIN accounts seller ON seller.id = l.seller_account_id
         AND seller.anonymized_at IS NULL
       WHERE l.status = 'active'
       ORDER BY l.created_at DESC
       LIMIT 200`,
    );
    const listings = listingRows.map((r) => listingView(r, accountId));

    const { rows: bountyRows } = await client.query<{
      id: string;
      poster_account_id: string;
      poster_nick: string | null;
      card_id: string;
      qty: number;
      price: string;
      status: AmarketBountyView["status"];
      created_at: Date;
      expires_at: Date;
    }>(
      `SELECT b.id, b.poster_account_id, p.nick AS poster_nick, b.card_id,
              b.qty, b.price::text, b.status, b.created_at, b.expires_at
       FROM amarket_card_bounties b
       LEFT JOIN userfaces_profiles p ON p.account_id = b.poster_account_id
       JOIN accounts poster ON poster.id = b.poster_account_id
         AND poster.anonymized_at IS NULL
       WHERE b.status = 'active'
       ORDER BY b.created_at DESC
       LIMIT 200`,
    );

    const { rows: myHold } = await client.query<{
      card_id: string;
      qty: number;
      listed_qty: number;
    }>(
      `SELECT card_id, qty, listed_qty FROM amarket_holdings WHERE account_id = $1`,
      [accountId],
    );
    const avail = new Map(
      myHold.map((h) => [h.card_id, Math.max(0, h.qty - h.listed_qty)]),
    );

    const bounties: AmarketBountyView[] = bountyRows.map((row) => {
      const def = AMARKET_CARDS_BY_ID.get(row.card_id)!;
      const seriesDef = AMARKET_SERIES_BY_ID.get(def.seriesId)!;
      return {
        id: row.id,
        posterAccountId: row.poster_account_id,
        posterNick: row.poster_nick?.trim() || "Player",
        cardId: row.card_id,
        cardName: def.name,
        seriesId: def.seriesId,
        rarity: seriesDef.rarity,
        imagePath: def.imagePath,
        qty: row.qty,
        price: Number(row.price),
        status: row.status,
        createdAt: row.created_at.toISOString(),
        expiresAt: row.expires_at.toISOString(),
        mine: row.poster_account_id === accountId,
        viewerOwnedQty: avail.get(row.card_id) ?? 0,
      };
    });

    const suggestedPrices = await loadSuggestedPrices(client);
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const { rows: loginRows } = await client.query<{
      amarket_last_login_card_day: string | null;
    }>(
      `SELECT amarket_last_login_card_day::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );

    const { storeOffers, storeRotation } = await loadStoreOffers(
      client,
      accountId,
      clock.gameDayUtc,
    );

    return {
      gameDayUtc: clock.gameDayUtc,
      loginCardGrantedToday:
        loginRows[0]?.amarket_last_login_card_day === clock.gameDayUtc,
      series,
      packs,
      storeOffers,
      storeRotation,
      listings,
      bounties,
      suggestedPrices,
      money: Number(moneyRows[0]?.money ?? 0),
    };
  } finally {
    client.release();
  }
}

async function loadStoreOffers(
  client: PoolClient,
  accountId: string,
  gameDayUtc: string,
): Promise<{
  storeOffers: AmarketStoreOfferView[];
  storeRotation: AmarketStoreRotationView;
}> {
  const cycleIndex = amarketStoreCycleIndex(gameDayUtc);
  const range = amarketStoreCycleDayRange(cycleIndex);
  const defs = amarketStoreOffersForCycle(cycleIndex);
  const { rows: bought } = await client.query<{ card_id: string }>(
    `SELECT card_id FROM amarket_store_purchases
     WHERE account_id = $1 AND cycle_index = $2`,
    [accountId, cycleIndex],
  );
  const purchased = new Set(bought.map((r) => r.card_id));
  const nextChangeMs = Date.parse(`${range.endsOnUtc}T00:00:00.000Z`);
  const msUntilChange = Math.max(0, nextChangeMs - Date.now());

  const storeOffers: AmarketStoreOfferView[] = defs.map((o) => {
    const def = AMARKET_CARDS_BY_ID.get(o.cardId)!;
    return {
      cardId: o.cardId,
      cardName: def.name,
      seriesId: def.seriesId,
      rarity: o.rarity,
      imagePath: def.imagePath,
      price: o.price,
      purchasedByViewer: purchased.has(o.cardId),
    };
  });

  return {
    storeOffers,
    storeRotation: {
      cycleIndex,
      startsOnUtc: range.startsOnUtc,
      nextChangeOnUtc: range.endsOnUtc,
      msUntilChange,
      offerCount: storeOffers.length,
    },
  };
}

/**
 * Buy one official Store featured card for the current UTC cycle.
 * Money is a sink (no seller payout). One purchase per account per cycle per card.
 */
export async function buyAmarketStoreOffer(
  accountId: string,
  cardId: string,
): Promise<AmarketStatusResponse> {
  await requireAmarket(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const clock = getGlobalClock();
  const cycleIndex = amarketStoreCycleIndex(clock.gameDayUtc);
  const offers = amarketStoreOffersForCycle(cycleIndex);
  const offer = offers.find((o) => o.cardId === cardId);
  if (!offer) {
    throw Object.assign(new Error("Card is not in the current Store offers"), {
      statusCode: 400,
      code: "STORE_OFFER_MISSING",
    });
  }
  const def = AMARKET_CARDS_BY_ID.get(cardId);
  if (!def) {
    throw Object.assign(new Error("Unknown card"), { statusCode: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const money = Number(moneyRows[0]?.money ?? 0);
    if (money < offer.price) {
      throw Object.assign(new Error("Not enough money"), {
        statusCode: 400,
        code: "INSUFFICIENT_FUNDS",
      });
    }

    const inserted = await client.query<{ card_id: string }>(
      `INSERT INTO amarket_store_purchases (account_id, cycle_index, card_id, price)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (account_id, cycle_index, card_id) DO NOTHING
       RETURNING card_id`,
      [accountId, cycleIndex, cardId, offer.price],
    );
    if (inserted.rows.length === 0) {
      throw Object.assign(
        new Error("You already bought this Store card this cycle"),
        { statusCode: 400, code: "STORE_ALREADY_BOUGHT" },
      );
    }

    await applyMoneyDelta(
      client,
      accountId,
      -offer.price,
      "amarket_store_buy",
      `Amarket Store · ${def.name}`,
    );
    await addHolding(client, accountId, cardId, 1);
    await writeAudit(client, accountId, "store_buy", {
      cycleIndex,
      cardId,
      price: offer.price,
      rarity: offer.rarity,
    });
    await claimNewSeriesPrizes(client, accountId);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getAmarketStatus(accountId);
}

/**
 * First login of the UTC game day: grant one free card (idempotent watermark).
 * Safe to call even when Amarket is not installed (no-op).
 */
export async function maybeGrantAmarketLoginCard(
  accountId: string,
): Promise<{ cardId: string } | null> {
  const installed = await isAppInstalled(accountId, AMARKET_APP_ID);
  if (!installed) return null;

  const clock = getGlobalClock();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      amarket_last_login_card_day: string | null;
    }>(
      `SELECT amarket_last_login_card_day::text FROM player_state
       WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const row = rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return null;
    }
    if (row.amarket_last_login_card_day === clock.gameDayUtc) {
      await client.query("COMMIT");
      return null;
    }
    const { card, rarity } = drawLoginCard();
    await addHolding(client, accountId, card.id, 1);
    await client.query(
      `UPDATE player_state
       SET amarket_last_login_card_day = $2::date
       WHERE account_id = $1`,
      [accountId, clock.gameDayUtc],
    );
    await writeAudit(client, accountId, "login_grant", {
      cardId: card.id,
      rarity,
      gameDayUtc: clock.gameDayUtc,
    });
    await claimNewSeriesPrizes(client, accountId);
    await client.query("COMMIT");
    return { cardId: card.id };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** After a successful manual steal/scam (agentId null). */
export async function maybeGrantAmarketActivityDrop(
  accountId: string,
  kind: "steal" | "scam",
): Promise<{ cardId: string } | null> {
  const installed = await isAppInstalled(accountId, AMARKET_APP_ID);
  if (!installed) return null;

  const chance =
    kind === "steal" ? AMARKET_STEAL_DROP_CHANCE : AMARKET_SCAM_DROP_CHANCE;
  // randomInt(10000) / 10000 for 0.01% resolution
  if (randomInt(10_000) >= Math.floor(chance * 10_000)) return null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { card, rarity } = drawActivityCard();
    await addHolding(client, accountId, card.id, 1);
    await writeAudit(client, accountId, kind === "steal" ? "steal_drop" : "scam_drop", {
      cardId: card.id,
      rarity,
    });
    await claimNewSeriesPrizes(client, accountId);
    await client.query("COMMIT");
    return { cardId: card.id };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function openAmarketPack(
  accountId: string,
  kind: AmarketPackKind,
): Promise<AmarketOpenPackResponse> {
  await requireAmarket(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const price =
    kind === "standard"
      ? AMARKET_STANDARD_PACK_PRICE
      : AMARKET_PREMIUM_PACK_PRICE;
  const cardCount =
    kind === "standard"
      ? AMARKET_STANDARD_PACK_CARDS
      : AMARKET_PREMIUM_PACK_CARDS;
  const dailyLimit =
    kind === "standard"
      ? AMARKET_STANDARD_PACK_DAILY_LIMIT
      : AMARKET_PREMIUM_PACK_DAILY_LIMIT;

  const clock = getGlobalClock();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const money = Number(moneyRows[0]?.money ?? 0);
    if (money < price) {
      throw Object.assign(new Error("Not enough money"), {
        statusCode: 400,
        code: "INSUFFICIENT_FUNDS",
      });
    }

    const { rows: openRows } = await client.query<{ opened_count: number }>(
      `SELECT opened_count FROM amarket_pack_opens
       WHERE account_id = $1 AND game_day = $2::date AND pack_kind = $3
       FOR UPDATE`,
      [accountId, clock.gameDayUtc, kind],
    );
    const opened = openRows[0]?.opened_count ?? 0;
    if (opened >= dailyLimit) {
      throw Object.assign(new Error("Daily pack limit reached"), {
        statusCode: 400,
        code: "PACK_DAILY_LIMIT",
      });
    }

    await applyMoneyDelta(
      client,
      accountId,
      -price,
      "amarket_pack",
      `Amarket ${kind} pack`,
    );

    await client.query(
      `INSERT INTO amarket_pack_opens (account_id, game_day, pack_kind, opened_count)
       VALUES ($1, $2::date, $3, 1)
       ON CONFLICT (account_id, game_day, pack_kind)
       DO UPDATE SET opened_count = amarket_pack_opens.opened_count + 1`,
      [accountId, clock.gameDayUtc, kind],
    );

    const drawn = drawPackCards(kind, cardCount);
    for (const d of drawn) {
      await addHolding(client, accountId, d.card.id, 1);
    }
    await writeAudit(client, accountId, "pack_open", {
      kind,
      price,
      cardIds: drawn.map((d) => d.card.id),
    });
    const seriesPrizes = await claimNewSeriesPrizes(client, accountId);
    await client.query("COMMIT");

    const status = await getAmarketStatus(accountId);
    return {
      cards: drawn.map((d) => ({
        cardId: d.card.id,
        name: d.card.name,
        imagePath: d.card.imagePath,
        seriesId: d.card.seriesId,
        rarity: d.rarity,
      })),
      seriesPrizes,
      money: status.money,
      status,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function createAmarketListing(
  accountId: string,
  cardId: string,
  qty: number,
  price: number,
): Promise<AmarketListingView> {
  await requireAmarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  if (!AMARKET_CARDS_BY_ID.has(cardId)) {
    throw Object.assign(new Error("Unknown card"), { statusCode: 400 });
  }
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Object.assign(new Error("Quantity must be a positive integer"), {
      statusCode: 400,
    });
  }
  if (!Number.isInteger(price) || price < 0) {
    throw Object.assign(new Error("Price must be a non-negative integer"), {
      statusCode: 400,
    });
  }

  await expireDueAmarketListings();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const holding = await lockHolding(client, accountId, cardId);
    const available = holding
      ? Math.max(0, holding.qty - holding.listed_qty)
      : 0;
    if (available < qty) {
      throw Object.assign(new Error("Not enough cards available"), {
        statusCode: 400,
        code: "INSUFFICIENT_CARDS",
      });
    }
    if (!holding) {
      throw Object.assign(new Error("Not enough cards available"), {
        statusCode: 400,
        code: "INSUFFICIENT_CARDS",
      });
    }
    await client.query(
      `UPDATE amarket_holdings SET listed_qty = listed_qty + $3
       WHERE account_id = $1 AND card_id = $2`,
      [accountId, cardId, qty],
    );
    const { rows } = await client.query<{
      id: string;
      seller_account_id: string;
      card_id: string;
      qty: number;
      price: string;
      status: AmarketListingView["status"];
      created_at: Date;
      expires_at: Date;
    }>(
      `INSERT INTO amarket_card_listings (
         seller_account_id, card_id, qty, price, status, expires_at
       ) VALUES (
         $1, $2, $3, $4, 'active',
         now() + ($5::text || ' days')::interval
       )
       RETURNING id, seller_account_id, card_id, qty, price::text, status,
                 created_at, expires_at`,
      [accountId, cardId, qty, price, String(AMARKET_CARD_LISTING_TTL_DAYS)],
    );
    const row = rows[0]!;
    const sellerNick = await nickFor(client, accountId);
    await writeAudit(client, accountId, "listing_create", {
      listingId: row.id,
      cardId,
      qty,
      price,
    });
    await client.query("COMMIT");
    return listingView({ ...row, seller_nick: sellerNick }, accountId);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelAmarketListing(
  accountId: string,
  listingId: string,
): Promise<void> {
  await requireAmarket(accountId);
  await expireDueAmarketListings();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      seller_account_id: string;
      card_id: string;
      qty: number;
      status: string;
    }>(
      `SELECT id, seller_account_id, card_id, qty, status
       FROM amarket_card_listings WHERE id = $1 FOR UPDATE`,
      [listingId],
    );
    const row = rows[0];
    if (!row || row.status !== "active") {
      throw Object.assign(new Error("Listing not found"), { statusCode: 404 });
    }
    if (row.seller_account_id !== accountId) {
      throw Object.assign(new Error("Not your listing"), { statusCode: 403 });
    }
    await client.query(
      `UPDATE amarket_card_listings SET status = 'cancelled' WHERE id = $1`,
      [listingId],
    );
    await client.query(
      `UPDATE amarket_holdings
       SET listed_qty = GREATEST(0, listed_qty - $3)
       WHERE account_id = $1 AND card_id = $2`,
      [accountId, row.card_id, row.qty],
    );
    await writeAudit(client, accountId, "listing_cancel", {
      listingId,
      cardId: row.card_id,
      qty: row.qty,
    });
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function buyAmarketListing(
  accountId: string,
  listingId: string,
): Promise<AmarketStatusResponse> {
  await requireAmarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await expireDueAmarketListings();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      seller_account_id: string;
      card_id: string;
      qty: number;
      price: string;
      status: string;
    }>(
      `SELECT id, seller_account_id, card_id, qty, price::text, status
       FROM amarket_card_listings WHERE id = $1 FOR UPDATE`,
      [listingId],
    );
    const row = rows[0];
    if (!row || row.status !== "active") {
      throw Object.assign(new Error("Listing not found"), { statusCode: 404 });
    }
    if (row.seller_account_id === accountId) {
      throw Object.assign(new Error("Cannot buy your own listing"), {
        statusCode: 400,
      });
    }
    const { rows: sellerRows } = await client.query<{
      anonymized_at: Date | null;
    }>(`SELECT anonymized_at FROM accounts WHERE id = $1`, [
      row.seller_account_id,
    ]);
    if (!sellerRows[0] || sellerRows[0].anonymized_at) {
      throw Object.assign(new Error("Listing not found"), { statusCode: 404 });
    }
    const price = Number(row.price);
    const buyerTotal = amarketCardBuyerTotal(price);
    const sellerPayout = amarketCardSellerPayout(price);

    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (Number(moneyRows[0]?.money ?? 0) < buyerTotal) {
      throw Object.assign(new Error("Not enough money"), {
        statusCode: 400,
        code: "INSUFFICIENT_FUNDS",
      });
    }

    await applyMoneyDelta(
      client,
      accountId,
      -buyerTotal,
      "amarket_buy",
      `Amarket buy · ${row.card_id} ×${row.qty}`,
    );
    if (sellerPayout > 0) {
      await applyMoneyDelta(
        client,
        row.seller_account_id,
        sellerPayout,
        "amarket_sale",
        `Amarket sale · ${row.card_id} ×${row.qty}`,
      );
    }

    await client.query(
      `UPDATE amarket_card_listings
       SET status = 'sold', sold_at = now(), buyer_account_id = $2
       WHERE id = $1`,
      [listingId, accountId],
    );
    await client.query(
      `UPDATE amarket_holdings
       SET qty = qty - $3, listed_qty = GREATEST(0, listed_qty - $3)
       WHERE account_id = $1 AND card_id = $2`,
      [row.seller_account_id, row.card_id, row.qty],
    );
    await addHolding(client, accountId, row.card_id, row.qty);
    await writeAudit(client, accountId, "listing_buy", {
      listingId,
      cardId: row.card_id,
      qty: row.qty,
      price,
      fee: amarketCardFee(price),
      sellerAccountId: row.seller_account_id,
    });
    await claimNewSeriesPrizes(client, accountId);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getAmarketStatus(accountId);
}

export async function createAmarketBounty(
  accountId: string,
  cardId: string,
  qty: number,
  price: number,
): Promise<AmarketBountyView> {
  await requireAmarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  if (!AMARKET_CARDS_BY_ID.has(cardId)) {
    throw Object.assign(new Error("Unknown card"), { statusCode: 400 });
  }
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Object.assign(new Error("Quantity must be a positive integer"), {
      statusCode: 400,
    });
  }
  if (!Number.isInteger(price) || price < 0) {
    throw Object.assign(new Error("Price must be a non-negative integer"), {
      statusCode: 400,
    });
  }

  await expireDueAmarketBounties();
  const escrow = amarketCardBuyerTotal(price);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (Number(moneyRows[0]?.money ?? 0) < escrow) {
      throw Object.assign(new Error("Not enough money"), {
        statusCode: 400,
        code: "INSUFFICIENT_FUNDS",
      });
    }
    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        -escrow,
        "amarket_bounty_escrow",
        `Amarket bounty · ${cardId} ×${qty}`,
      );
    }
    const { rows } = await client.query<{
      id: string;
      created_at: Date;
      expires_at: Date;
    }>(
      `INSERT INTO amarket_card_bounties (
         poster_account_id, card_id, qty, price, escrow_amount, status, expires_at
       ) VALUES (
         $1, $2, $3, $4, $5, 'active',
         now() + ($6::text || ' days')::interval
       )
       RETURNING id, created_at, expires_at`,
      [
        accountId,
        cardId,
        qty,
        price,
        escrow,
        String(AMARKET_CARD_LISTING_TTL_DAYS),
      ],
    );
    const row = rows[0]!;
    await writeAudit(client, accountId, "bounty_create", {
      bountyId: row.id,
      cardId,
      qty,
      price,
      escrow,
    });
    const posterNick = await nickFor(client, accountId);
    await client.query("COMMIT");
    const def = AMARKET_CARDS_BY_ID.get(cardId)!;
    const series = AMARKET_SERIES_BY_ID.get(def.seriesId)!;
    return {
      id: row.id,
      posterAccountId: accountId,
      posterNick,
      cardId,
      cardName: def.name,
      seriesId: def.seriesId,
      rarity: series.rarity,
      imagePath: def.imagePath,
      qty,
      price,
      status: "active",
      createdAt: row.created_at.toISOString(),
      expiresAt: row.expires_at.toISOString(),
      mine: true,
      viewerOwnedQty: 0,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelAmarketBounty(
  accountId: string,
  bountyId: string,
): Promise<void> {
  await requireAmarket(accountId);
  await expireDueAmarketBounties();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      poster_account_id: string;
      escrow_amount: string;
      card_id: string;
      qty: number;
      status: string;
    }>(
      `SELECT id, poster_account_id, escrow_amount::text, card_id, qty, status
       FROM amarket_card_bounties WHERE id = $1 FOR UPDATE`,
      [bountyId],
    );
    const row = rows[0];
    if (!row || row.status !== "active") {
      throw Object.assign(new Error("Bounty not found"), { statusCode: 404 });
    }
    if (row.poster_account_id !== accountId) {
      throw Object.assign(new Error("Not your bounty"), { statusCode: 403 });
    }
    const escrow = Number(row.escrow_amount);
    await client.query(
      `UPDATE amarket_card_bounties SET status = 'cancelled' WHERE id = $1`,
      [bountyId],
    );
    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        escrow,
        "amarket_bounty_refund",
        `Amarket bounty cancelled · ${row.card_id} ×${row.qty}`,
      );
    }
    await writeAudit(client, accountId, "bounty_cancel", {
      bountyId,
      cardId: row.card_id,
    });
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function fillAmarketBounty(
  accountId: string,
  bountyId: string,
): Promise<AmarketStatusResponse> {
  await requireAmarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await expireDueAmarketBounties();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      poster_account_id: string;
      card_id: string;
      qty: number;
      price: string;
      escrow_amount: string;
      status: string;
    }>(
      `SELECT id, poster_account_id, card_id, qty, price::text,
              escrow_amount::text, status
       FROM amarket_card_bounties WHERE id = $1 FOR UPDATE`,
      [bountyId],
    );
    const row = rows[0];
    if (!row || row.status !== "active") {
      throw Object.assign(new Error("Bounty not found"), { statusCode: 404 });
    }
    if (row.poster_account_id === accountId) {
      throw Object.assign(new Error("Cannot fill your own bounty"), {
        statusCode: 400,
      });
    }
    const { rows: posterRows } = await client.query<{
      anonymized_at: Date | null;
    }>(`SELECT anonymized_at FROM accounts WHERE id = $1`, [
      row.poster_account_id,
    ]);
    if (!posterRows[0] || posterRows[0].anonymized_at) {
      throw Object.assign(new Error("Bounty not found"), { statusCode: 404 });
    }
    const holding = await lockHolding(client, accountId, row.card_id);
    const available = holding
      ? Math.max(0, holding.qty - holding.listed_qty)
      : 0;
    if (available < row.qty) {
      throw Object.assign(new Error("Not enough cards available"), {
        statusCode: 400,
        code: "INSUFFICIENT_CARDS",
      });
    }
    const price = Number(row.price);
    const sellerPayout = amarketCardSellerPayout(price);

    await client.query(
      `UPDATE amarket_holdings
       SET qty = qty - $3
       WHERE account_id = $1 AND card_id = $2`,
      [accountId, row.card_id, row.qty],
    );
    await addHolding(client, row.poster_account_id, row.card_id, row.qty);
    if (sellerPayout > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        sellerPayout,
        "amarket_bounty_payout",
        `Amarket bounty fill · ${row.card_id} ×${row.qty}`,
      );
    }
    await client.query(
      `UPDATE amarket_card_bounties
       SET status = 'filled', filled_at = now(), filler_account_id = $2
       WHERE id = $1`,
      [bountyId, accountId],
    );
    await writeAudit(client, accountId, "bounty_fill", {
      bountyId,
      cardId: row.card_id,
      qty: row.qty,
      price,
      posterAccountId: row.poster_account_id,
    });
    await claimNewSeriesPrizes(client, row.poster_account_id);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getAmarketStatus(accountId);
}

export async function listAmarketAuditForAdmin(
  accountId: string,
  limit = 50,
): Promise<
  Array<{ id: string; kind: string; detail: unknown; createdAt: string }>
> {
  const { rows } = await pool.query<{
    id: string;
    kind: string;
    detail: unknown;
    created_at: Date;
  }>(
    `SELECT id, kind, detail, created_at
     FROM amarket_audit_log
     WHERE account_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [accountId, Math.min(200, Math.max(1, limit))],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    detail: r.detail,
    createdAt: r.created_at.toISOString(),
  }));
}
