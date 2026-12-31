/**
 * Super rare vanity objects: sell, mail, camouflage, and infect like packs.
 */
import {
  MARKET_LISTING_MIN_PRICE,
  MARKET_LISTING_TTL_DAYS,
  VANITY_SPECIALS_BY_ID,
  amarketCardBuyerTotal,
  amarketCardSellerPayout,
  isValidMarketListingPrice,
  type InventorySpecialView,
  type MarketObjectListingView,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import {
  infectRecipientFromObject,
  packetInfection,
  viewerSeesInfection,
  type InfectionStamp,
} from "./infectedObjects.js";
import { applyMoneyDelta } from "./ledger.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import { assertItemUnlocked, loadLockKeys } from "./itemLock.js";

interface SpecialRow {
  id: string;
  account_id: string;
  special_id: string;
  status: string;
  listing_id: string | null;
  infection_active: boolean;
  infection_virus_id: string | null;
  infection_creator_account_id: string | null;
  infection_camouflager_account_id: string | null;
  infection_virus_type: string | null;
}

function httpError(message: string, statusCode: number, code?: string) {
  return Object.assign(new Error(message), { statusCode, code });
}

async function requireMarket(accountId: string): Promise<void> {
  if (!(await isAppInstalled(accountId, "bigblackmarket"))) {
    throw httpError("BigBlackMarket is not installed. Buy it from Store", 403);
  }
}

export async function grantInventorySpecial(
  client: PoolClient,
  accountId: string,
  specialId: string,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO inventory_specials (account_id, special_id)
     VALUES ($1, $2)
     RETURNING id`,
    [accountId, specialId],
  );
  return rows[0]!.id;
}

export async function loadSpecialViews(
  accountId: string,
): Promise<InventorySpecialView[]> {
  const locks = await loadLockKeys(accountId, "special");
  const { rows } = await pool.query<SpecialRow>(
    `SELECT * FROM inventory_specials
     WHERE account_id = $1 AND status IN ('held', 'listed', 'camouflaging')
     ORDER BY created_at DESC`,
    [accountId],
  );
  return rows.flatMap((row) => {
    const def = VANITY_SPECIALS_BY_ID.get(row.special_id);
    if (!def) return [];
    const stamp = packetInfection(row);
    return [
      {
        id: row.id,
        specialId: row.special_id,
        name: def.name,
        media: def.media,
        assetPath: def.assetPath,
        previewPath: def.previewPath,
        listed: row.status === "listed",
        listingId: row.listing_id,
        locked: locks.has(row.id),
        ...(viewerSeesInfection(stamp, accountId) ? { infected: true } : {}),
      },
    ];
  });
}

export async function takeHeldSpecial(
  client: PoolClient,
  accountId: string,
  specialRowId: string,
): Promise<SpecialRow> {
  const { rows } = await client.query<SpecialRow>(
    `SELECT * FROM inventory_specials
     WHERE id = $1 AND account_id = $2
     FOR UPDATE`,
    [specialRowId, accountId],
  );
  const row = rows[0];
  if (!row || row.status !== "held") {
    throw httpError("That special item is not free", 400);
  }
  await assertItemUnlocked(accountId, "special", specialRowId, client);
  return row;
}

export async function listSpecialOnMarket(
  accountId: string,
  specialRowId: string,
  price: number,
): Promise<MarketObjectListingView> {
  await requireMarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  if (!isValidMarketListingPrice(price)) {
    throw httpError(
      `Price must be a whole number of ${MARKET_LISTING_MIN_PRICE} or more`,
      400,
    );
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = await takeHeldSpecial(client, accountId, specialRowId);
    const def = VANITY_SPECIALS_BY_ID.get(row.special_id);
    if (!def) throw httpError("Unknown special item", 400);
    const expires = new Date(Date.now() + MARKET_LISTING_TTL_DAYS * 86_400_000);
    const stamp = packetInfection(row);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO market_object_listings (
         seller_account_id, object_kind, object_id, price, status, expires_at,
         infection_active, infection_virus_id, infection_creator_account_id,
         infection_camouflager_account_id, infection_virus_type
       ) VALUES ($1,'special',$2,$3,'active',$4,$5,$6,$7,$8,$9)
       RETURNING id`,
      [
        accountId,
        specialRowId,
        price,
        expires.toISOString(),
        Boolean(stamp),
        stamp?.virusId ?? null,
        stamp?.creatorAccountId ?? null,
        stamp?.camouflagerAccountId ?? null,
        stamp?.virusType ?? null,
      ],
    );
    await client.query(
      `UPDATE inventory_specials
       SET status = 'listed', listing_id = $2
       WHERE id = $1`,
      [specialRowId, inserted.rows[0]!.id],
    );
    await client.query("COMMIT");
    return {
      id: inserted.rows[0]!.id,
      sellerAccountId: accountId,
      sellerNick: "You",
      objectKind: "special",
      objectId: specialRowId,
      name: def.name,
      price,
      status: "active",
      createdAt: new Date().toISOString(),
      expiresAt: expires.toISOString(),
      mine: true,
      ...(stamp ? { hasVirus: true } : {}),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function buySpecialListing(
  accountId: string,
  listingId: string,
): Promise<void> {
  await requireMarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      seller_account_id: string;
      object_id: string;
      price: string;
      status: string;
      infection_active: boolean;
      infection_virus_id: string | null;
      infection_creator_account_id: string | null;
      infection_camouflager_account_id: string | null;
      infection_virus_type: string | null;
    }>(
      `SELECT * FROM market_object_listings
       WHERE id = $1 AND object_kind = 'special'
       FOR UPDATE`,
      [listingId],
    );
    const listing = rows[0];
    if (!listing || listing.status !== "active") {
      throw httpError("Listing is not available", 400);
    }
    if (listing.seller_account_id === accountId) {
      throw httpError("You cannot buy your own listing", 400);
    }
    const price = Number(listing.price);
    const buyerTotal = amarketCardBuyerTotal(price);
    const sellerPayout = amarketCardSellerPayout(price);
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    if (Number(moneyRows[0]?.money ?? 0) < buyerTotal) {
      throw httpError("Not enough money", 400, "INSUFFICIENT_FUNDS");
    }
    await applyMoneyDelta(
      client,
      accountId,
      -buyerTotal,
      "market_buy",
      `Bought special item`,
    );
    await applyMoneyDelta(
      client,
      listing.seller_account_id,
      sellerPayout,
      "market_sell",
      `Sold special item`,
    );
    await client.query(
      `UPDATE market_object_listings
       SET status = 'sold', sold_at = now(), buyer_account_id = $2
       WHERE id = $1`,
      [listingId, accountId],
    );
    await client.query(
      `UPDATE inventory_specials
       SET account_id = $2, status = 'held', listing_id = NULL
       WHERE id = $1`,
      [listing.object_id, accountId],
    );
    const stamp = packetInfection(listing);
    if (stamp) {
      await infectRecipientFromObject(client, accountId, stamp);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listSpecialListings(
  accountId: string,
): Promise<MarketObjectListingView[]> {
  const { rows } = await pool.query<{
    id: string;
    seller_account_id: string;
    seller_nick: string | null;
    object_id: string;
    price: string;
    status: MarketObjectListingView["status"];
    created_at: Date;
    expires_at: Date;
    infection_active: boolean;
    special_id: string | null;
  }>(
    `SELECT l.id, l.seller_account_id, uf.nick AS seller_nick,
            l.object_id, l.price::text, l.status, l.created_at, l.expires_at,
            l.infection_active, s.special_id
     FROM market_object_listings l
     LEFT JOIN userfaces_profiles uf ON uf.account_id = l.seller_account_id
     LEFT JOIN inventory_specials s ON s.id = l.object_id
     WHERE l.status = 'active' AND l.expires_at > now()
       AND l.object_kind = 'special'
     ORDER BY l.created_at DESC
     LIMIT 200`,
  );
  return rows.flatMap((row) => {
    const def = row.special_id
      ? VANITY_SPECIALS_BY_ID.get(row.special_id)
      : undefined;
    if (!def) return [];
    const mine = row.seller_account_id === accountId;
    return [
      {
        id: row.id,
        sellerAccountId: row.seller_account_id,
        sellerNick: row.seller_nick?.trim() || "Player",
        objectKind: "special" as const,
        objectId: row.object_id,
        name: def.name,
        specialId: def.id,
        media: def.media,
        assetPath: def.assetPath,
        previewPath: def.previewPath,
        price: Number(row.price),
        status: row.status,
        createdAt: row.created_at.toISOString(),
        expiresAt: row.expires_at.toISOString(),
        mine,
        ...(mine && row.infection_active
          ? { camouflagedVirus: true, hasVirus: true }
          : mine
            ? { hasVirus: false }
            : {}),
      },
    ];
  });
}

export async function cancelSpecialListing(
  accountId: string,
  listingId: string,
): Promise<void> {
  await requireMarket(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      seller_account_id: string;
      object_kind: string;
      object_id: string;
      status: string;
    }>(
      `SELECT seller_account_id, object_kind, object_id, status
       FROM market_object_listings WHERE id = $1 FOR UPDATE`,
      [listingId],
    );
    const row = rows[0];
    if (
      !row ||
      row.seller_account_id !== accountId ||
      row.status !== "active" ||
      row.object_kind !== "special"
    ) {
      throw httpError("Listing not found", 404);
    }
    await client.query(
      `UPDATE market_object_listings SET status = 'cancelled' WHERE id = $1`,
      [listingId],
    );
    await client.query(
      `UPDATE inventory_specials
       SET status = 'held', listing_id = NULL
       WHERE id = $1`,
      [row.object_id],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function deliverSpecialTo(
  client: PoolClient,
  specialRowId: string,
  recipientId: string,
): Promise<InfectionStamp | null> {
  const { rows } = await client.query<SpecialRow>(
    `SELECT * FROM inventory_specials WHERE id = $1 FOR UPDATE`,
    [specialRowId],
  );
  const row = rows[0];
  if (!row) throw httpError("Item not found", 404);
  const stamp = packetInfection(row);
  await client.query(
    `UPDATE inventory_specials
     SET account_id = $2,
         status = 'held',
         listing_id = NULL,
         reserved_virus_id = NULL,
         infection_active = FALSE,
         infection_virus_id = NULL,
         infection_creator_account_id = NULL,
         infection_camouflager_account_id = NULL,
         infection_virus_type = NULL
     WHERE id = $1`,
    [specialRowId, recipientId],
  );
  return stamp;
}
