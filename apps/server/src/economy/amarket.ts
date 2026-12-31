/**
 * Amarket: inventory album, card listings/bounties, store offers, play drops.
 */
import {
  AMARKET_CARD_LISTING_TTL_DAYS,
  AMARKET_CARDS_BY_ID,
  amarketCardLookup,
  isKnownAmarketCard,
  AMARKET_PLAY_DROP_ONE_IN,
  AMARKET_PREMIUM_PACK_CARDS,
  AMARKET_SERIES,
  AMARKET_SERIES_BY_ID,
  AMARKET_STANDARD_PACK_CARDS,
  AMARKET_SUGGESTED_MIN_SALES,
  AMARKET_SUGGESTED_SALES_WINDOW,
  MARKET_LISTING_MIN_PRICE,
  amarketCardBuyerTotal,
  amarketCardFee,
  amarketCardSellerPayout,
  amarketMedian,
  amarketSeriesPrize,
  amarketStoreCycleDayRange,
  amarketStoreCycleIndex,
  amarketStoreOffersForCycle,
  amarketSuggestedFloor,
  isValidMarketListingPrice,
  formatMoney,
  type AmarketAuditKind,
  type AmarketBountyView,
  type AmarketInfectedCardView,
  type AmarketListingView,
  type AmarketPackKind,
  type AmarketPlayDropSource,
  type AmarketSeriesProgressView,
  type AmarketStatusResponse,
  type AmarketStoreOfferView,
  type AmarketStoreRotationView,
  type AmarketSuggestedPrice,
  VANITY_ULTRA_CARDS,
} from "@h4ck/shared";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { onMissionTrade, prepareMissionTrade } from "../missions/service.js";
import { createNotification } from "../notifications/service.js";
import { drawPackCards, drawPlayCard } from "./amarketDraw.js";
import {
  cleanCardAvailable,
  infectRecipientFromObject,
  selectInfectedCard,
  stampFromCardGroup,
  takeInfectedCardGroup,
} from "./infectedObjects.js";
import { applyMoneyDelta } from "./ledger.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import {
  assertCardUnlocked,
  clearVirusLock,
  loadLockKeys,
} from "./itemLock.js";
async function requireAmarket(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "MARKET_NOT_INSTALLED" },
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

async function notifyAmarketCard(
  client: PoolClient,
  accountId: string,
  cardId: string,
  qty: number,
): Promise<void> {
  const def = amarketCardLookup(cardId);
  const name = def?.name ?? cardId;
  const body =
    qty > 1 ? `You received ${name} ×${formatMoney(qty)}.` : `You received ${name}.`;
  try {
    await createNotification(
      accountId,
      {
        kind: "amarket_card",
        title: "New card",
        body,
        href: { app: "bigblackmarket" },
        meta: { cardId, qty },
      },
      client,
    );
  } catch {
    /* Notification kinds may be missing before migration 089. */
  }
}

async function notifyAmarketPack(
  client: PoolClient,
  accountId: string,
  kind: AmarketPackKind,
): Promise<void> {
  const label = kind === "premium" ? "Premium Pack" : "Standard Pack";
  try {
    await createNotification(
      accountId,
      {
        kind: "amarket_pack",
        title: "New pack",
        body: `You received a ${label}.`,
        href: { app: "bigblackmarket" },
        meta: { packKind: kind },
      },
      client,
    );
  } catch {
    /* Notification kinds may be missing before migration 089. */
  }
}

async function removeInfectedCardForBurn(
  client: PoolClient,
  group: { id: string; qty: number },
): Promise<void> {
  if (group.qty > 1) {
    await client.query(
      `UPDATE infected_card_groups SET qty = qty - 1 WHERE id = $1`,
      [group.id],
    );
  } else {
    await client.query(`DELETE FROM infected_card_groups WHERE id = $1`, [
      group.id,
    ]);
  }
}

async function burnOneCopy(
  client: PoolClient,
  accountId: string,
  cardId: string,
): Promise<void> {
  const holding = await lockHolding(client, accountId, cardId);
  if (!holding || holding.qty < 1) {
    throw Object.assign(new Error("Cannot burn a missing set card"), {
      statusCode: 500,
      code: "SET_BURN_MISSING",
    });
  }
  const newQty = holding.qty - 1;
  let listed = holding.listed_qty;
  const { rows: groups } = await client.query<{
    id: string;
    qty: number;
    listing_id: string | null;
  }>(
    `SELECT id, qty, listing_id FROM infected_card_groups
     WHERE account_id = $1 AND card_id = $2
     ORDER BY created_at ASC, id ASC
     FOR UPDATE`,
    [accountId, cardId],
  );

  if (listed <= newQty) {
    // A free copy exists. Use a clean one before an infected one.
    const freeInfected = groups.filter((group) => group.listing_id == null);
    const infectedQty = freeInfected.reduce((sum, group) => sum + group.qty, 0);
    const freeClean = holding.qty - holding.listed_qty - infectedQty;
    if (freeClean < 1 && freeInfected[0]) {
      await removeInfectedCardForBurn(client, freeInfected[0]);
    }
  } else {
    const { rows: listings } = await client.query<{ id: string; qty: number }>(
      `SELECT id, qty FROM amarket_card_listings
       WHERE seller_account_id = $1 AND card_id = $2 AND status = 'active'
       ORDER BY created_at DESC
       FOR UPDATE`,
      [accountId, cardId],
    );
    const infectedByListing = new Map(
      groups
        .filter((group) => group.listing_id != null)
        .map((group) => [group.listing_id!, group]),
    );
    const listing =
      listings.find((row) => !infectedByListing.has(row.id)) ?? listings[0];
    if (listing) {
      if (listing.qty <= 1) {
        await client.query(
          `UPDATE amarket_card_listings SET status = 'cancelled' WHERE id = $1`,
          [listing.id],
        );
      } else {
        await client.query(
          `UPDATE amarket_card_listings SET qty = qty - 1 WHERE id = $1`,
          [listing.id],
        );
      }
      const infected = infectedByListing.get(listing.id);
      if (infected) await removeInfectedCardForBurn(client, infected);
    } else {
      // The remaining copy is being camouflaged. Its virus must not attach
      // to a later copy of the same card.
      const { rows: camouflages } = await client.query<{
        id: string;
        disguise_kind: string | null;
        disguise_data_qty: number;
      }>(
        `SELECT id, disguise_kind, disguise_data_qty FROM viruses
         WHERE owner_account_id = $1 AND disguise_card_id = $2
           AND status = 'camouflaging'
         ORDER BY created_at DESC, id DESC
         LIMIT 1
         FOR UPDATE`,
        [accountId, cardId],
      );
      const camouflage = camouflages[0];
      if (camouflage) {
        if (
          camouflage.disguise_kind === "card" &&
          camouflage.disguise_data_qty > 1
        ) {
          await client.query(
            `UPDATE viruses
             SET disguise_data_qty = disguise_data_qty - 1, updated_at = now()
             WHERE id = $1`,
            [camouflage.id],
          );
        } else {
          await client.query(
            `UPDATE viruses SET status = 'consumed', updated_at = now()
             WHERE id = $1`,
            [camouflage.id],
          );
          await clearVirusLock(camouflage.id, client);
        }
      }
    }
    listed = newQty;
  }
  await client.query(
    `UPDATE amarket_holdings
     SET qty = $3, listed_qty = $4
     WHERE account_id = $1 AND card_id = $2`,
    [accountId, cardId, newQty, listed],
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

/**
 * If a set is complete, pay its prize and burn one copy of each card.
 * Repeats while copies remain, so extra full sets pay again.
 */
async function claimCompletedSeries(
  client: PoolClient,
  accountId: string,
): Promise<Array<{ seriesId: string; amount: number }>> {
  const paid: Array<{ seriesId: string; amount: number }> = [];

  for (let guard = 0; guard < 1_000; guard++) {
    let claimedThisRound = false;
    for (const series of AMARKET_SERIES) {
      const cardIds = [...series.cards.map((c) => c.id)].sort();
      let complete = true;
      for (const cardId of cardIds) {
        const holding = await lockHolding(client, accountId, cardId);
        if (!holding || holding.qty < 1) {
          complete = false;
          break;
        }
      }
      if (!complete) continue;
      const cardLocks = await loadLockKeys(accountId, "card", client);
      if (cardIds.some((cardId) => cardLocks.has(cardId))) continue;

      const amount = amarketSeriesPrize(series.rarity);
      for (const cardId of cardIds) {
        await burnOneCopy(client, accountId, cardId);
      }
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
        `BigBlackMarket set prize · ${series.name}`,
      );
      await writeAudit(client, accountId, "series_prize", {
        seriesId: series.id,
        amount,
      });
      await writeAudit(client, accountId, "series_burn", {
        seriesId: series.id,
        cardIds,
      });
      paid.push({ seriesId: series.id, amount });
      claimedThisRound = true;
    }
    if (!claimedThisRound) break;
  }
  return paid;
}

/** Settle completed sets inside an open transaction after a card grant. */
export async function settleCompletedAmarketSeries(
  client: PoolClient,
  accountId: string,
): Promise<Array<{ seriesId: string; amount: number }>> {
  return claimCompletedSeries(client, accountId);
}

/** Test helper: settle completed sets after holdings were written directly. */
export async function claimAmarketCompletedSeries(
  accountId: string,
): Promise<Array<{ seriesId: string; amount: number }>> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const paid = await claimCompletedSeries(client, accountId);
    await client.query("COMMIT");
    return paid;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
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
      await runner.query(
        `UPDATE infected_card_groups SET listing_id = NULL WHERE listing_id = $1`,
        [row.id],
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
      await runner.query(
        `UPDATE infected_card_groups SET listing_id = NULL WHERE listing_id = $1`,
        [row.id],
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
          `Card bounty cancelled · ${row.card_id} ×${formatMoney(Number(row.qty))}`,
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
          `Card bounty expired · ${row.card_id} ×${formatMoney(Number(row.qty))}`,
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
  const { rows: infectedRows } = await client.query<{
    id: string;
    card_id: string;
    qty: number;
    listing_id: string | null;
  }>(
    `SELECT id, card_id, qty, listing_id
     FROM infected_card_groups
     WHERE account_id = $1
     ORDER BY created_at ASC, id ASC`,
    [accountId],
  );
  const infectedMap = new Map<string, AmarketInfectedCardView[]>();
  for (const row of infectedRows) {
    const entries = infectedMap.get(row.card_id) ?? [];
    entries.push({
      id: row.id,
      qty: Number(row.qty),
      listed: row.listing_id !== null,
      listingId: row.listing_id,
    });
    infectedMap.set(row.card_id, entries);
  }
  const cardLocks = await loadLockKeys(accountId, "card", client);
  const { rows: prizes } = await client.query<{
    series_id: string;
    n: string;
  }>(
    `SELECT series_id, count(*)::text AS n
     FROM amarket_series_prizes
     WHERE account_id = $1
     GROUP BY series_id`,
    [accountId],
  );
  const times = new Map(prizes.map((p) => [p.series_id, Number(p.n)]));

  return AMARKET_SERIES.map((series) => {
    const cards = series.cards.map((c) => {
      const h = map.get(c.id);
      const qty = h?.qty ?? 0;
      const listedQty = h?.listedQty ?? 0;
      const infectedCards = infectedMap.get(c.id) ?? [];
      const infectedQty = infectedCards.reduce((sum, card) => sum + card.qty, 0);
      const infectedListed = infectedCards.reduce(
        (sum, card) => sum + (card.listed ? card.qty : 0),
        0,
      );
      const infectedAvailable = infectedQty - infectedListed;
      return {
        cardId: c.id,
        name: c.name,
        imagePath: c.imagePath,
        index: c.index,
        qty,
        listedQty,
        availableQty: Math.max(0, qty - listedQty),
        owned: qty > 0,
        infectedQty,
        cleanQty: Math.max(0, qty - infectedQty),
        cleanListedQty: Math.max(0, listedQty - infectedListed),
        cleanAvailableQty: Math.max(
          0,
          qty - listedQty - infectedAvailable,
        ),
        infectedCards,
        locked: cardLocks.has(c.id),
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
      timesCompleted: times.get(series.id) ?? 0,
      cards,
    };
  });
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
    infection_active: boolean;
  },
  viewerId: string,
): AmarketListingView {
  const def = amarketCardLookup(row.card_id)!;
  return {
    id: row.id,
    sellerAccountId: row.seller_account_id,
    sellerNick: row.seller_nick?.trim() || "Player",
    cardId: row.card_id,
    cardName: def.name,
    seriesId: def.seriesId,
    rarity: def.rarity,
    imagePath: def.imagePath,
    qty: row.qty,
    price: Number(row.price),
    status: row.status,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    mine: row.seller_account_id === viewerId,
    ...(row.seller_account_id === viewerId
      ? { hasVirus: Boolean(row.infection_active) }
      : {}),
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
    await client.query("BEGIN");
    await claimCompletedSeries(client, accountId);
    const series = await buildSeriesProgress(client, accountId);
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
      infection_active: boolean;
    }>(
      `SELECT l.id, l.seller_account_id, p.nick AS seller_nick, l.card_id,
              l.qty, l.price::text, l.status, l.created_at, l.expires_at,
              l.infection_active
       FROM amarket_card_listings l
       LEFT JOIN userfaces_profiles p ON p.account_id = l.seller_account_id
       JOIN accounts seller ON seller.id = l.seller_account_id
         AND seller.anonymized_at IS NULL
       WHERE l.status = 'active'
       ORDER BY l.created_at DESC
       LIMIT 200`,
    );
    const { listAmarketVirusListings } = await import("./virus.js");
    const listings = [
      ...listingRows.map((r) => listingView(r, accountId)),
      ...(await listAmarketVirusListings(accountId)),
    ];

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
      const def = amarketCardLookup(row.card_id)!;
      return {
        id: row.id,
        posterAccountId: row.poster_account_id,
        posterNick: row.poster_nick?.trim() || "Player",
        cardId: row.card_id,
        cardName: def.name,
        seriesId: def.seriesId,
        rarity: def.rarity,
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
    const { storeRotation } = await loadStoreOffers(
      client,
      accountId,
      clock.gameDayUtc,
    );
    const { loadPackViews, loadComponentViews, listObjectListings } =
      await import("./inventoryItems.js");
    const { loadSpecialViews, listSpecialListings } = await import(
      "./specialItems.js"
    );

    const status = {
      gameDayUtc: clock.gameDayUtc,
      series,
      storeOffers: [],
      storeRotation,
      listings,
      bounties,
      suggestedPrices,
      money: Number(moneyRows[0]?.money ?? 0),
      packs: await loadPackViews(accountId),
      components: await loadComponentViews(accountId),
      specials: await loadSpecialViews(accountId),
      ultraCards: await loadUltraCardViews(client, accountId),
      objectListings: [
        ...(await listObjectListings(accountId)),
        ...(await listSpecialListings(accountId)),
      ],
    };
    await client.query("COMMIT");
    return status;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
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
  _accountId: string,
  _cardId: string,
): Promise<AmarketStatusResponse> {
  throw Object.assign(
    new Error("Buy cards from Amarket. BigBlackMarket no longer sells game cards"),
    { statusCode: 400, code: "STORE_MOVED_TO_AMARKET" },
  );
}

/**
 * 1 in 50 chance to grant a play card after a qualifying action.
 * Requires BigBlackMarket installed. AI Agents never call this.
 */
export async function maybeGrantAmarketPlayDrop(
  accountId: string,
  source: AmarketPlayDropSource,
): Promise<{ cardId: string } | null> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) return null;
  if (randomInt(AMARKET_PLAY_DROP_ONE_IN) !== 0) return null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { card, rarity } = drawPlayCard();
    await addHolding(client, accountId, card.id, 1);
    await notifyAmarketCard(client, accountId, card.id, 1);
    await writeAudit(client, accountId, "play_drop", {
      cardId: card.id,
      rarity,
      source,
    });
    await claimCompletedSeries(client, accountId);
    await client.query("COMMIT");
    return { cardId: card.id };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Grant a pack and open it into cards. Not sold on Amarket.
 * Used when the game awards a pack (for example a weekly challenge).
 */
export async function grantAmarketPack(
  accountId: string,
  kind: AmarketPackKind,
): Promise<{ cardIds: string[]; packId: string }> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "MARKET_NOT_INSTALLED" },
    );
  }
  const { grantInventoryPack } = await import("./inventoryItems.js");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const packId = await grantInventoryPack(client, accountId, kind);
    await notifyAmarketPack(client, accountId, kind);
    await writeAudit(client, accountId, "pack_grant", { kind, packId });
    await client.query("COMMIT");
    return { cardIds: [], packId };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Grant pack cards as a Missions reward. Does not charge money and does
 * not count toward the daily pack open limit. Cards land in holdings even
 * if Amarket is not installed yet.
 */
export async function grantMissionPack(
  client: PoolClient,
  accountId: string,
  kind: AmarketPackKind,
): Promise<string[]> {
  const { grantInventoryPack } = await import("./inventoryItems.js");
  const packId = await grantInventoryPack(client, accountId, kind);
  await notifyAmarketPack(client, accountId, kind);
  await writeAudit(client, accountId, "pack_grant", {
    kind,
    source: "missions",
    packId,
  });
  return [];
}

export async function openAmarketPack(
  accountId: string,
  packId: string,
): Promise<import("@h4ck/shared").AmarketOpenPackResponse> {
  await requireAmarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  const { takeHeldPack, objectInfection } = await import("./inventoryItems.js");
  const { infectRecipientFromObject } = await import("./infectedObjects.js");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const pack = await takeHeldPack(client, accountId, packId);
    const cardCount =
      pack.pack_kind === "standard"
        ? AMARKET_STANDARD_PACK_CARDS
        : AMARKET_PREMIUM_PACK_CARDS;
    const drawn = drawPackCards(pack.pack_kind, cardCount);
    const stamp = objectInfection(pack);
    await client.query(
      `UPDATE inventory_packs SET status = 'consumed' WHERE id = $1`,
      [packId],
    );
    if (stamp && stamp.camouflagerAccountId !== accountId) {
      await infectRecipientFromObject(client, accountId, stamp);
    }
    for (const d of drawn) {
      await addHolding(client, accountId, d.card.id, 1);
      await notifyAmarketCard(client, accountId, d.card.id, 1);
    }
    await writeAudit(client, accountId, "pack_open", {
      packId,
      kind: pack.pack_kind,
      cardIds: drawn.map((d) => d.card.id),
    });
    const seriesPrizes = await claimCompletedSeries(client, accountId);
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
  infectedCardId?: string,
): Promise<AmarketListingView> {
  await requireAmarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await assertCardUnlocked(accountId, cardId);
  if (!isKnownAmarketCard(cardId)) {
    throw Object.assign(new Error("Unknown card"), { statusCode: 400 });
  }
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Object.assign(new Error("Quantity must be a positive integer"), {
      statusCode: 400,
    });
  }
  if (!isValidMarketListingPrice(price)) {
    throw Object.assign(
      new Error(
        `Price must be a whole number of ${MARKET_LISTING_MIN_PRICE} or more`,
      ),
      { statusCode: 400 },
    );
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
    let infectionStamp: ReturnType<typeof stampFromCardGroup> | null = null;
    let infectedGroupId: string | null = null;
    if (infectedCardId) {
      const group = await selectInfectedCard(
        client,
        accountId,
        cardId,
        infectedCardId,
        qty,
      );
      infectionStamp = stampFromCardGroup(group);
      infectedGroupId = group.id;
    } else {
      const clean = await cleanCardAvailable(
        client,
        accountId,
        cardId,
        holding.qty,
        holding.listed_qty,
      );
      if (clean < qty) {
        throw Object.assign(new Error("Not enough clean cards available"), {
          statusCode: 400,
          code: "INSUFFICIENT_CARDS",
        });
      }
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
         seller_account_id, card_id, qty, price, status, expires_at,
         infection_active, infection_virus_id, infection_creator_account_id,
         infection_camouflager_account_id, infection_virus_type
       ) VALUES (
         $1, $2, $3, $4, 'active',
         now() + ($5::text || ' days')::interval,
         $6, $7, $8, $9, $10
       )
       RETURNING id, seller_account_id, card_id, qty, price::text, status,
                 created_at, expires_at`,
      [
        accountId,
        cardId,
        qty,
        price,
        String(AMARKET_CARD_LISTING_TTL_DAYS),
        Boolean(infectionStamp),
        infectionStamp?.virusId ?? null,
        infectionStamp?.creatorAccountId ?? null,
        infectionStamp?.camouflagerAccountId ?? null,
        infectionStamp?.virusType ?? null,
      ],
    );
    if (infectedGroupId) {
      await client.query(
        `UPDATE infected_card_groups SET listing_id = $2 WHERE id = $1`,
        [infectedGroupId, rows[0]!.id],
      );
    }
    const row = rows[0]!;
    const sellerNick = await nickFor(client, accountId);
    await writeAudit(client, accountId, "listing_create", {
      listingId: row.id,
      cardId,
      qty,
      price,
    });
    await client.query("COMMIT");
    return listingView(
      {
        ...row,
        seller_nick: sellerNick,
        infection_active: Boolean(infectionStamp),
      },
      accountId,
    );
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
    await client.query(
      `UPDATE infected_card_groups SET listing_id = NULL WHERE listing_id = $1`,
      [listingId],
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
  await prepareMissionTrade(accountId, [{ kind: "buy_card", qty: 1 }]);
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
      infection_active: boolean;
      infection_virus_id: string | null;
      infection_creator_account_id: string | null;
      infection_camouflager_account_id: string | null;
      infection_virus_type: string | null;
    }>(
      `SELECT id, seller_account_id, card_id, qty, price::text, status,
              infection_active, infection_virus_id, infection_creator_account_id,
              infection_camouflager_account_id, infection_virus_type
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
    await assertCardUnlocked(row.seller_account_id, row.card_id, client);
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

    // Lock both players in a stable order so crossed purchases cannot deadlock.
    for (const playerId of [accountId, row.seller_account_id].sort()) {
      await client.query(
        `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
        [playerId],
      );
    }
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
      `BigBlackMarket buy · ${row.card_id} ×${formatMoney(Number(row.qty))}`,
    );
    if (sellerPayout > 0) {
      await applyMoneyDelta(
        client,
        row.seller_account_id,
        sellerPayout,
        "amarket_sale",
        `BigBlackMarket sale · ${row.card_id} ×${formatMoney(Number(row.qty))}`,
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
    await client.query(
      `DELETE FROM infected_card_groups WHERE listing_id = $1`,
      [listingId],
    );
    if (row.infection_active && row.infection_creator_account_id && row.infection_virus_type) {
      await infectRecipientFromObject(
        client,
        accountId,
        {
          virusId: row.infection_virus_id,
          creatorAccountId: row.infection_creator_account_id,
          camouflagerAccountId:
            row.infection_camouflager_account_id ??
            row.infection_creator_account_id,
          virusType: row.infection_virus_type as "cash_siphon" | "data_siphon" | "slow_hack" | "dull_hack" | "thin_loot",
        },
      );
    }
    await notifyAmarketCard(client, accountId, row.card_id, row.qty);
    await writeAudit(client, accountId, "listing_buy", {
      listingId,
      cardId: row.card_id,
      qty: row.qty,
      price,
      fee: amarketCardFee(price),
      sellerAccountId: row.seller_account_id,
    });
    await claimCompletedSeries(client, accountId);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  await onMissionTrade(accountId, [{ kind: "buy_card", qty: 1 }]);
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
  if (!isKnownAmarketCard(cardId)) {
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
        `Card bounty · ${cardId} ×${formatMoney(qty)}`,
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
    const def = amarketCardLookup(cardId)!;
    return {
      id: row.id,
      posterAccountId: accountId,
      posterNick,
      cardId,
      cardName: def.name,
      seriesId: def.seriesId,
      rarity: def.rarity,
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
        `Card bounty cancelled · ${row.card_id} ×${formatMoney(Number(row.qty))}`,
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
  infectedCardId?: string,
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
    await assertCardUnlocked(accountId, row.card_id, client);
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
    let bountyInfection: ReturnType<typeof stampFromCardGroup> | null = null;
    if (infectedCardId) {
      const group = await takeInfectedCardGroup(
        client,
        accountId,
        row.card_id,
        row.qty,
        infectedCardId,
      );
      bountyInfection = stampFromCardGroup(group);
    } else {
      const clean = holding
        ? await cleanCardAvailable(
            client,
            accountId,
            row.card_id,
            holding.qty,
            holding.listed_qty,
          )
        : 0;
      if (clean < row.qty) {
        throw Object.assign(new Error("Not enough clean cards available"), {
          statusCode: 400,
          code: "INSUFFICIENT_CARDS",
        });
      }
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
    if (bountyInfection) {
      await infectRecipientFromObject(
        client,
        row.poster_account_id,
        bountyInfection,
      );
    }
    await notifyAmarketCard(
      client,
      row.poster_account_id,
      row.card_id,
      row.qty,
    );
    if (sellerPayout > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        sellerPayout,
        "amarket_bounty_payout",
        `Card bounty fill · ${row.card_id} ×${formatMoney(Number(row.qty))}`,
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
    await claimCompletedSeries(client, row.poster_account_id);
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

async function loadUltraCardViews(
  client: PoolClient,
  accountId: string,
): Promise<NonNullable<AmarketStatusResponse["ultraCards"]>> {
  const { rows } = await client.query<{
    card_id: string;
    qty: number;
    listed_qty: number;
  }>(
    `SELECT card_id, qty, listed_qty FROM amarket_holdings
     WHERE account_id = $1 AND card_id = ANY($2::text[])`,
    [accountId, VANITY_ULTRA_CARDS.map((card) => card.id)],
  );
  const hold = new Map(rows.map((row) => [row.card_id, row]));
  const cardLocks = await loadLockKeys(accountId, "card", client);
  const { rows: infectedRows } = await client.query<{
    id: string;
    card_id: string;
    qty: number;
    listing_id: string | null;
  }>(
    `SELECT id, card_id, qty, listing_id
     FROM infected_card_groups
     WHERE account_id = $1 AND card_id = ANY($2::text[])`,
    [accountId, VANITY_ULTRA_CARDS.map((card) => card.id)],
  );
  return VANITY_ULTRA_CARDS.flatMap((card) => {
    const row = hold.get(card.id);
    const qty = row?.qty ?? 0;
    if (qty < 1) return [];
    const listedQty = row?.listed_qty ?? 0;
    const infectedCards = infectedRows
      .filter((item) => item.card_id === card.id)
      .map((item) => ({
        id: item.id,
        qty: Number(item.qty),
        listed: item.listing_id !== null,
        listingId: item.listing_id,
      }));
    return [
      {
        cardId: card.id,
        name: card.name,
        imagePath: card.imagePath,
        qty,
        listedQty,
        availableQty: Math.max(0, qty - listedQty),
        locked: cardLocks.has(card.id),
        infectedCards,
      },
    ];
  });
}
