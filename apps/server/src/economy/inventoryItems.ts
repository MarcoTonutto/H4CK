/**
 * Packs and ServerHub components as inventory objects.
 * They sell, travel by Mail, and can carry a camouflaged virus.
 */
import {
  MARKET_LISTING_MIN_PRICE,
  MARKET_LISTING_TTL_DAYS,
  amarketCardBuyerTotal,
  amarketCardSellerPayout,
  isValidMarketListingPrice,
  packDisplayName,
  serverComponentLabel,
  type AmarketPackKind,
  type InventoryComponentView,
  type InventoryPackView,
  type MarketObjectListingView,
  type ServerComponentKind,
  type VirusTypeId,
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

interface PackRow {
  id: string;
  account_id: string;
  pack_kind: AmarketPackKind;
  status: string;
  listing_id: string | null;
  infection_active: boolean;
  infection_virus_id: string | null;
  infection_creator_account_id: string | null;
  infection_camouflager_account_id: string | null;
  infection_virus_type: string | null;
}

interface ComponentRow {
  id: string;
  account_id: string;
  component_kind: ServerComponentKind;
  component_level: number;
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

export async function grantInventoryPack(
  client: PoolClient,
  accountId: string,
  kind: AmarketPackKind,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO inventory_packs (account_id, pack_kind)
     VALUES ($1, $2)
     RETURNING id`,
    [accountId, kind],
  );
  return rows[0]!.id;
}

export async function grantInventoryComponent(
  client: PoolClient,
  accountId: string,
  kind: ServerComponentKind,
  level: number,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO inventory_components (account_id, component_kind, component_level)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [accountId, kind, level],
  );
  return rows[0]!.id;
}

export async function loadPackViews(
  accountId: string,
): Promise<InventoryPackView[]> {
  const locks = await loadLockKeys(accountId, "pack");
  const { rows } = await pool.query<PackRow>(
    `SELECT * FROM inventory_packs
     WHERE account_id = $1 AND status IN ('held', 'listed', 'camouflaging')
     ORDER BY created_at DESC`,
    [accountId],
  );
  return rows.map((row) => {
    const stamp = packetInfection(row);
    return {
      id: row.id,
      kind: row.pack_kind,
      name: packDisplayName(row.pack_kind),
      listed: row.status === "listed",
      listingId: row.listing_id,
      locked: locks.has(row.id),
      ...(viewerSeesInfection(stamp, accountId) ? { infected: true } : {}),
    };
  });
}

export async function loadComponentViews(
  accountId: string,
): Promise<InventoryComponentView[]> {
  const locks = await loadLockKeys(accountId, "component");
  const { rows } = await pool.query<ComponentRow>(
    `SELECT * FROM inventory_components
     WHERE account_id = $1 AND status IN ('held', 'listed', 'camouflaging')
     ORDER BY created_at DESC`,
    [accountId],
  );
  return rows.map((row) => {
    const stamp = packetInfection(row);
    return {
      id: row.id,
      kind: row.component_kind,
      name: serverComponentLabel(row.component_kind, row.component_level),
      level: row.component_level,
      listed: row.status === "listed",
      listingId: row.listing_id,
      locked: locks.has(row.id),
      ...(viewerSeesInfection(stamp, accountId) ? { infected: true } : {}),
    };
  });
}

export async function countFreeComponents(
  client: PoolClient,
  accountId: string,
  kind: ServerComponentKind,
  level: number,
): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n
     FROM inventory_components c
     WHERE c.account_id = $1
       AND c.component_kind = $2
       AND c.component_level = $3
       AND c.status = 'held'
       AND c.reserved_virus_id IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM inventory_item_locks lk
         WHERE lk.account_id = c.account_id
           AND lk.item_kind = 'component'
           AND lk.item_key = c.id::text
       )`,
    [accountId, kind, level],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function consumeUpgradeComponent(
  client: PoolClient,
  accountId: string,
  kind: ServerComponentKind,
  level: number,
): Promise<void> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM inventory_components
     WHERE account_id = $1
       AND component_kind = $2
       AND component_level = $3
       AND status = 'held'
       AND reserved_virus_id IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM inventory_item_locks lk
         WHERE lk.account_id = inventory_components.account_id
           AND lk.item_kind = 'component'
           AND lk.item_key = inventory_components.id::text
       )
     ORDER BY infection_active ASC, created_at ASC
     LIMIT 1
     FOR UPDATE`,
    [accountId, kind, level],
  );
  const row = rows[0];
  if (!row) {
    throw httpError(
      `This upgrade needs one ${serverComponentLabel(kind, level)}`,
      400,
      "COMPONENT_REQUIRED",
    );
  }
  await client.query(
    `UPDATE inventory_components SET status = 'consumed' WHERE id = $1`,
    [row.id],
  );
}

async function expireDueObjectListings(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      object_kind: "pack" | "component" | "special";
      object_id: string;
    }>(
      `UPDATE market_object_listings
       SET status = 'expired'
       WHERE status = 'active' AND expires_at <= now()
       RETURNING id, object_kind, object_id`,
    );
    for (const row of rows) {
      const table =
        row.object_kind === "pack"
          ? "inventory_packs"
          : row.object_kind === "special"
            ? "inventory_specials"
            : "inventory_components";
      await client.query(
        `UPDATE ${table}
         SET status = 'held', listing_id = NULL
         WHERE id = $1 AND status = 'listed'`,
        [row.object_id],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listObjectListings(
  accountId: string,
): Promise<MarketObjectListingView[]> {
  await expireDueObjectListings();
  const { rows } = await pool.query<{
    id: string;
    seller_account_id: string;
    seller_nick: string | null;
    object_kind: "pack" | "component";
    object_id: string;
    price: string;
    status: MarketObjectListingView["status"];
    created_at: Date;
    expires_at: Date;
    infection_active: boolean;
    infection_camouflager_account_id: string | null;
    pack_kind: AmarketPackKind | null;
    component_kind: ServerComponentKind | null;
    component_level: number | null;
  }>(
    `SELECT l.id, l.seller_account_id, uf.nick AS seller_nick,
            l.object_kind, l.object_id, l.price::text, l.status,
            l.created_at, l.expires_at, l.infection_active,
            l.infection_camouflager_account_id,
            p.pack_kind, c.component_kind, c.component_level
     FROM market_object_listings l
     LEFT JOIN userfaces_profiles uf ON uf.account_id = l.seller_account_id
     LEFT JOIN inventory_packs p
       ON l.object_kind = 'pack' AND p.id = l.object_id
     LEFT JOIN inventory_components c
       ON l.object_kind = 'component' AND c.id = l.object_id
     WHERE l.status = 'active' AND l.expires_at > now()
       AND l.object_kind IN ('pack', 'component')
     ORDER BY l.created_at DESC
     LIMIT 200`,
  );
  return rows.map((row) => {
    const mine = row.seller_account_id === accountId;
    const name =
      row.object_kind === "pack"
        ? packDisplayName(row.pack_kind ?? "standard")
        : serverComponentLabel(
            row.component_kind ?? "hard_disk",
            row.component_level ?? 1,
          );
    return {
      id: row.id,
      sellerAccountId: row.seller_account_id,
      sellerNick: row.seller_nick?.trim() || "Player",
      objectKind: row.object_kind,
      objectId: row.object_id,
      name,
      packKind: row.pack_kind ?? undefined,
      componentKind: row.component_kind ?? undefined,
      componentLevel: row.component_level ?? undefined,
      price: Number(row.price),
      status: row.status,
      createdAt: row.created_at.toISOString(),
      expiresAt: row.expires_at.toISOString(),
      mine,
      ...(mine && row.infection_active
        ? {
            camouflagedVirus: true,
            hasVirus: true,
          }
        : mine
          ? { hasVirus: false }
          : {}),
    };
  });
}

export async function createObjectListing(
  accountId: string,
  objectKind: "pack" | "component",
  objectId: string,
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
  await expireDueObjectListings();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const table =
      objectKind === "pack" ? "inventory_packs" : "inventory_components";
    const { rows } = await client.query<PackRow & ComponentRow>(
      `SELECT * FROM ${table}
       WHERE id = $1 AND account_id = $2
       FOR UPDATE`,
      [objectId, accountId],
    );
    const row = rows[0];
    if (!row || row.status !== "held") {
      throw httpError("That item is not free to list", 400);
    }
    await assertItemUnlocked(accountId, objectKind, objectId, client);
    const expires = new Date(
      Date.now() + MARKET_LISTING_TTL_DAYS * 86_400_000,
    );
    const stamp = packetInfection(row);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO market_object_listings (
         seller_account_id, object_kind, object_id, price, status, expires_at,
         infection_active, infection_virus_id, infection_creator_account_id,
         infection_camouflager_account_id, infection_virus_type
       ) VALUES ($1,$2,$3,$4,'active',$5,$6,$7,$8,$9,$10)
       RETURNING id`,
      [
        accountId,
        objectKind,
        objectId,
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
      `UPDATE ${table}
       SET status = 'listed', listing_id = $2
       WHERE id = $1`,
      [objectId, inserted.rows[0]!.id],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const listings = await listObjectListings(accountId);
  const created = listings.find(
    (listing) => listing.objectId === objectId && listing.mine,
  );
  if (!created) throw httpError("Listing failed", 500);
  return created;
}

export async function cancelObjectListing(
  accountId: string,
  listingId: string,
): Promise<void> {
  await requireMarket(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      seller_account_id: string;
      object_kind: "pack" | "component" | "special";
      object_id: string;
      status: string;
    }>(
      `SELECT seller_account_id, object_kind, object_id, status
       FROM market_object_listings WHERE id = $1 FOR UPDATE`,
      [listingId],
    );
    const row = rows[0];
    if (!row || row.seller_account_id !== accountId || row.status !== "active") {
      throw httpError("Listing not found", 404);
    }
    await client.query(
      `UPDATE market_object_listings SET status = 'cancelled' WHERE id = $1`,
      [listingId],
    );
    const table =
      row.object_kind === "pack"
        ? "inventory_packs"
        : row.object_kind === "special"
          ? "inventory_specials"
          : "inventory_components";
    await client.query(
      `UPDATE ${table}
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

export async function buyObjectListing(
  accountId: string,
  listingId: string,
): Promise<void> {
  await requireMarket(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await expireDueObjectListings();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{
      id: string;
      seller_account_id: string;
      object_kind: "pack" | "component" | "special";
      object_id: string;
      price: string;
      status: string;
      infection_active: boolean;
      infection_virus_id: string | null;
      infection_creator_account_id: string | null;
      infection_camouflager_account_id: string | null;
      infection_virus_type: string | null;
    }>(
      `SELECT id, seller_account_id, object_kind, object_id, price::text, status,
              infection_active, infection_virus_id, infection_creator_account_id,
              infection_camouflager_account_id, infection_virus_type
       FROM market_object_listings WHERE id = $1 FOR UPDATE`,
      [listingId],
    );
    const row = rows[0];
    if (!row || row.status !== "active") {
      throw httpError("Listing not found", 404);
    }
    if (row.seller_account_id === accountId) {
      throw httpError("Cannot buy your own listing", 400);
    }
    await assertItemUnlocked(
      row.seller_account_id,
      row.object_kind,
      row.object_id,
      client,
    );
    const price = Number(row.price);
    const buyerTotal = amarketCardBuyerTotal(price);
    const sellerPayout = amarketCardSellerPayout(price);
    for (const playerId of [accountId, row.seller_account_id].sort()) {
      await client.query(
        `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
        [playerId],
      );
    }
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
      "amarket_buy",
      `BigBlackMarket buy · ${row.object_kind}`,
    );
    if (sellerPayout > 0) {
      await applyMoneyDelta(
        client,
        row.seller_account_id,
        sellerPayout,
        "amarket_sale",
        `BigBlackMarket sale · ${row.object_kind}`,
      );
    }
    await client.query(
      `UPDATE market_object_listings
       SET status = 'sold', sold_at = now(), buyer_account_id = $2
       WHERE id = $1`,
      [listingId, accountId],
    );
    const table =
      row.object_kind === "pack"
        ? "inventory_packs"
        : row.object_kind === "special"
          ? "inventory_specials"
          : "inventory_components";
    await client.query(
      `UPDATE ${table}
       SET account_id = $2,
           status = 'held',
           listing_id = NULL,
           infection_active = FALSE,
           infection_virus_id = NULL,
           infection_creator_account_id = NULL,
           infection_camouflager_account_id = NULL,
           infection_virus_type = NULL
       WHERE id = $1`,
      [row.object_id, accountId],
    );
    if (
      row.infection_active &&
      row.infection_creator_account_id &&
      row.infection_virus_type
    ) {
      await infectRecipientFromObject(client, accountId, {
        virusId: row.infection_virus_id,
        creatorAccountId: row.infection_creator_account_id,
        camouflagerAccountId:
          row.infection_camouflager_account_id ??
          row.infection_creator_account_id,
        virusType: row.infection_virus_type as VirusTypeId,
      });
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function takeHeldPack(
  client: PoolClient,
  accountId: string,
  packId: string,
): Promise<PackRow> {
  const { rows } = await client.query<PackRow>(
    `SELECT * FROM inventory_packs
     WHERE id = $1 AND account_id = $2
     FOR UPDATE`,
    [packId, accountId],
  );
  const row = rows[0];
  if (!row || row.status !== "held") {
    throw httpError("That pack is not free", 400);
  }
  await assertItemUnlocked(accountId, "pack", packId, client);
  return row;
}

export async function takeHeldComponent(
  client: PoolClient,
  accountId: string,
  componentId: string,
): Promise<ComponentRow> {
  const { rows } = await client.query<ComponentRow>(
    `SELECT * FROM inventory_components
     WHERE id = $1 AND account_id = $2
     FOR UPDATE`,
    [componentId, accountId],
  );
  const row = rows[0];
  if (!row || row.status !== "held") {
    throw httpError("That component is not free", 400);
  }
  await assertItemUnlocked(accountId, "component", componentId, client);
  return row;
}

export function objectInfection(row: {
  infection_active?: boolean | null;
  infection_virus_id?: string | null;
  infection_creator_account_id?: string | null;
  infection_camouflager_account_id?: string | null;
  infection_virus_type?: string | null;
}): InfectionStamp | null {
  return packetInfection(row);
}

export async function deliverObjectTo(
  client: PoolClient,
  objectKind: "pack" | "component",
  objectId: string,
  recipientId: string,
): Promise<InfectionStamp | null> {
  const table =
    objectKind === "pack" ? "inventory_packs" : "inventory_components";
  const { rows } = await client.query<PackRow & ComponentRow>(
    `SELECT * FROM ${table} WHERE id = $1 FOR UPDATE`,
    [objectId],
  );
  const row = rows[0];
  if (!row) throw httpError("Item not found", 404);
  const stamp = packetInfection(row);
  await client.query(
    `UPDATE ${table}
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
    [objectId, recipientId],
  );
  return stamp;
}
