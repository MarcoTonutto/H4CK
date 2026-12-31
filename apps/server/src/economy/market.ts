/**
 * BigBlackMarket — P2P data listings (paid app unlock via Store).
 * Listings: seller price from MARKET_LISTING_MIN_PRICE, 7-day TTL, packet stays in seller memory until sold.
 */
import {
  BIG_BLACK_MARKET_FEE_RATE,
  BIG_BLACK_MARKET_PRICE,
  MARKET_LISTING_MIN_PRICE,
  MARKET_LISTING_TTL_DAYS,
  MISSIONS_TRADE_DATA_MIN,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  bigBlackMarketBuyerTotal,
  bigBlackMarketFee,
  bigBlackMarketSellerPayout,
  isValidMarketListingPrice,
  npcSalePrice,
  dataGroupLockKey,
  formatMoney,
  type MarketListing,
  type MarketPacketOption,
  type MarketStatusResponse,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { onMissionTrade, prepareMissionTrade } from "../missions/service.js";
import {
  assertPacketNotShowcased,
  carveUsableQtyOnSubject,
  getPacketForOwner,
  lockUsableScamPacketsOnSubject,
  markPacketSold,
  type PacketRow,
} from "../h4ck/packets.js";
import {
  infectRecipientFromObject,
  packetInfection,
} from "./infectedObjects.js";
import { listActiveBounties } from "./bounty.js";
import { applyMoneyDelta } from "./ledger.js";
import {
  assertMemoryNotFull,
  getMemoryStatus,
  lockMemoryRow,
} from "./memory.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import {
  assertDataGroupUnlocked,
  assertPacketUnlocked,
  loadLockKeys,
} from "./itemLock.js";

interface ListingRow {
  id: string;
  seller_account_id: string;
  packet_id: string;
  subject_kind: TargetKind;
  subject_id: string;
  subject_label: string;
  data_qty: number;
  price: string;
  status: "active" | "sold" | "expired" | "cancelled";
  created_at: Date;
  expires_at: Date;
  seller_nick: string | null;
  infection_active: boolean;
  infection_virus_id: string | null;
  infection_creator_account_id: string | null;
  infection_camouflager_account_id: string | null;
  infection_virus_type: string | null;
}

async function requireMarketInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "MARKET_NOT_INSTALLED" },
    );
  }
}

/** Lazily mark past-due active listings as expired (packet stays with seller). */
export async function expireDueListings(
  client?: PoolClient,
): Promise<number> {
  const runner = client ?? pool;
  const { rowCount } = await runner.query(
    `UPDATE market_listings
     SET status = 'expired'
     WHERE status = 'active'
       AND expires_at <= now()`,
  );
  return rowCount ?? 0;
}

function listingToView(row: ListingRow, viewerId: string): MarketListing {
  return {
    id: row.id,
    sellerAccountId: row.seller_account_id,
    sellerNick: row.seller_nick ?? "Unknown",
    packetId: row.packet_id,
    subjectKind: row.subject_kind,
    subjectId: row.subject_id,
    subjectLabel: row.subject_label,
    dataQty: row.data_qty,
    price: Number(row.price),
    status: row.status,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    mine: row.seller_account_id === viewerId,
    ...(row.seller_account_id === viewerId
      ? { hasVirus: packetInfection(row) !== null }
      : {}),
  };
}

async function listActiveListings(
  viewerId: string,
): Promise<MarketListing[]> {
  await expireDueListings();
  const { rows } = await pool.query<ListingRow>(
    `SELECT ml.*, uf.nick AS seller_nick,
            dp.infection_active,
            dp.infection_virus_id,
            dp.infection_creator_account_id,
            dp.infection_camouflager_account_id,
            dp.infection_virus_type
     FROM market_listings ml
     LEFT JOIN data_packets dp ON dp.id = ml.packet_id
       AND ml.seller_account_id = $1
     LEFT JOIN userfaces_profiles uf ON uf.account_id = ml.seller_account_id
     JOIN accounts seller ON seller.id = ml.seller_account_id
       AND seller.anonymized_at IS NULL
     WHERE ml.status = 'active'
       AND ml.expires_at > now()
       AND NOT (
         ml.subject_kind = 'player'
         AND EXISTS (
           SELECT 1 FROM accounts subj
           WHERE subj.id::text = ml.subject_id
             AND subj.anonymized_at IS NOT NULL
         )
       )
     ORDER BY ml.created_at DESC`,
    [viewerId],
  );
  return rows.map((row) => listingToView(row, viewerId));
}

async function listablePacketsFor(
  accountId: string,
): Promise<MarketPacketOption[]> {
  const { rows } = await pool.query<{
    id: string;
    subject_label: string;
    subject_kind: TargetKind;
    subject_id: string;
    qty: number;
    usable_for_scam_sale: boolean;
    listed: boolean;
    reserved: boolean;
    camouflaging: boolean;
    infection_active: boolean;
    infection_camouflager_account_id: string | null;
    owner_account_id: string;
  }>(
    `SELECT dp.id,
            dp.owner_account_id,
            dp.subject_label,
            dp.subject_kind,
            dp.subject_id,
            dp.qty,
            dp.usable_for_scam_sale,
            dp.infection_active,
            dp.infection_camouflager_account_id,
            EXISTS (
              SELECT 1 FROM market_listings ml
              WHERE ml.packet_id = dp.id
                AND ml.status = 'active'
                AND ml.expires_at > now()
            ) AS listed,
            (dp.reserved_by_job_id IS NOT NULL
              OR dp.reserved_by_virus_id IS NOT NULL) AS reserved,
            (dp.reserved_by_virus_id IS NOT NULL) AS camouflaging
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND dp.still_occupies_memory = TRUE
       AND dp.showcased = FALSE
     ORDER BY dp.obtained_at DESC`,
    [accountId],
  );
  const locks = await loadLockKeys(accountId, "data");
  return rows.map((row) => {
    const infected =
      Boolean(row.infection_active) &&
      row.infection_camouflager_account_id === accountId;
    const locked = locks.has(
      dataGroupLockKey({
        infected,
        packetId: row.id,
        subjectKind: row.subject_kind,
        subjectId: row.subject_id,
      }),
    );
    return {
      id: row.id,
      subjectLabel: row.subject_label,
      subjectKind: row.subject_kind,
      subjectId: row.subject_id,
      qty: row.qty,
      usableForScamSale: row.usable_for_scam_sale && !row.reserved,
      listed: row.listed || (row.reserved && !row.camouflaging),
      camouflaging: row.camouflaging,
      npcSaleQuote:
        row.usable_for_scam_sale && !row.listed && !row.reserved && !locked
          ? npcSalePrice(row.qty)
          : 0,
      infected,
      locked,
    };
  });
}

export async function getMarketStatus(
  accountId: string,
): Promise<MarketStatusResponse> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  const memory = await getMemoryStatus(accountId);
  const clock = getGlobalClock();

  if (!installed) {
    return {
      installed: false,
      listings: [],
      bounties: [],
      virusBounties: [],
      listablePackets: [],
      money: 0,
      memory,
      gameDayUtc: clock.gameDayUtc,
      listingTtlDays: MARKET_LISTING_TTL_DAYS,
      feeRate: BIG_BLACK_MARKET_FEE_RATE,
      note: `Get BigBlackMarket from Store (${BIG_BLACK_MARKET_PRICE}) to sell data for money or list it for players.`,
    };
  }

  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const money = Number(rows[0]?.money ?? 0);
  const { listMarketVirusListings } = await import("./virus.js");
  const listings = [
    ...(await listActiveListings(accountId)),
    ...(await listMarketVirusListings(accountId)),
  ];
  const bounties = await listActiveBounties(accountId);
  const { listActiveVirusBounties } = await import("./virusBounty.js");
  const virusBounties = await listActiveVirusBounties(accountId);
  const packets = await listablePacketsFor(accountId);
  const feePct = Math.round(BIG_BLACK_MARKET_FEE_RATE * 100);

  return {
    installed: true,
    listings,
    bounties,
    virusBounties,
    listablePackets: packets,
    money,
    memory,
    gameDayUtc: clock.gameDayUtc,
    listingTtlDays: MARKET_LISTING_TTL_DAYS,
    feeRate: BIG_BLACK_MARKET_FEE_RATE,
    note:
      `Sell now for ${formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)} per data. ` +
      `Player listings and bounties last ${MARKET_LISTING_TTL_DAYS} days; listed data stays on your Disk until sold. ` +
      `Buyer and seller each pay a ${feePct}% fee on player sales and bounties.`,
  };
}

async function assertPacketNotListed(
  client: PoolClient,
  packetId: string,
): Promise<void> {
  const { rows: existing } = await client.query(
    `SELECT 1 FROM market_listings
     WHERE packet_id = $1 AND status = 'active' AND expires_at > now()`,
    [packetId],
  );
  if (existing.length > 0) {
    throw Object.assign(new Error("Data already listed"), {
      statusCode: 409,
    });
  }
}

async function insertListingForPacket(
  client: PoolClient,
  accountId: string,
  packet: PacketRow,
  price: number,
  dataQty: number,
): Promise<MarketListing> {
  const { rows } = await client.query<ListingRow>(
    `INSERT INTO market_listings (
       seller_account_id, packet_id, subject_kind, subject_id, subject_label,
       data_qty, price, expires_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7,
       now() + ($8::text || ' days')::interval
     )
     RETURNING *,
       (SELECT nick FROM userfaces_profiles WHERE account_id = $1) AS seller_nick`,
    [
      accountId,
      packet.id,
      packet.subject_kind,
      packet.subject_id,
      packet.subject_label,
      dataQty,
      price,
      String(MARKET_LISTING_TTL_DAYS),
    ],
  );
  return listingToView(
    {
      ...rows[0]!,
      infection_active: packet.infection_active,
      infection_virus_id: packet.infection_virus_id,
      infection_creator_account_id: packet.infection_creator_account_id,
      infection_camouflager_account_id: packet.infection_camouflager_account_id,
      infection_virus_type: packet.infection_virus_type,
    },
    accountId,
  );
}

/**
 * List data for players. Legacy: whole `packetId`.
 * Partial: optional `qty` on that packet, or `subjectKind`+`subjectId`+`qty`.
 * `price` is the total listing price (buyer pays this + fee).
 */
export async function createMarketListing(
  accountId: string,
  packetId: string,
  price: number,
  qty?: number,
): Promise<MarketListing> {
  await requireMarketInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  if (!isValidMarketListingPrice(price)) {
    throw Object.assign(
      new Error(
        `Price must be a whole number of ${MARKET_LISTING_MIN_PRICE} or more`,
      ),
      { statusCode: 400 },
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueListings(client);

    const packet = await getPacketForOwner(client, accountId, packetId, true);
    assertPacketNotShowcased(packet);
    if (
      !packet.usable_for_scam_sale ||
      !packet.still_occupies_memory ||
      packet.reserved_by_job_id != null
    ) {
      throw Object.assign(
        new Error(
          packet.reserved_by_job_id != null
            ? "Data is reserved by a running Scam or Sabotage"
            : "Data cannot be listed (changed or already freed)",
        ),
        {
          statusCode: 400,
          code:
            packet.reserved_by_job_id != null
              ? "PACKET_RESERVED"
              : undefined,
        },
      );
    }

    if (packet.reserved_by_virus_id != null) {
      throw Object.assign(
        new Error("This data is being camouflaged and cannot be sold"),
        { statusCode: 400, code: "PACKET_RESERVED" },
      );
    }
    await assertPacketNotListed(client, packetId);
    await assertPacketUnlocked(accountId, packet, client);

    const listQty =
      qty == null ? packet.qty : Math.max(0, Math.floor(qty));
    if (!Number.isInteger(listQty) || listQty <= 0) {
      throw Object.assign(new Error("Quantity must be a positive integer"), {
        statusCode: 400,
      });
    }
    if (listQty > packet.qty) {
      throw Object.assign(
        new Error(`Not enough data. Need ${formatMoney(listQty)}, have ${formatMoney(packet.qty)}`),
        { statusCode: 400, code: "INSUFFICIENT_DATA" },
      );
    }
    if (packet.infection_active && listQty !== packet.qty) {
      throw Object.assign(
        new Error("An infected data group moves whole. Choose that full quantity."),
        { statusCode: 400 },
      );
    }

    let listedPacket = packet;
    if (listQty < packet.qty) {
      // Split: leave remainder on the original row, carve listed qty.
      await client.query(
        `UPDATE data_packets SET qty = qty - $2 WHERE id = $1`,
        [packet.id, listQty],
      );
      const { rows: carved } = await client.query<PacketRow>(
        `INSERT INTO data_packets (
           owner_account_id, subject_kind, subject_id, subject_label,
           qty, source, usable_for_scam_sale, still_occupies_memory
         ) VALUES ($1, $2, $3, $4, $5, $6, TRUE, TRUE)
         RETURNING *`,
        [
          accountId,
          packet.subject_kind,
          packet.subject_id,
          packet.subject_label,
          listQty,
          packet.source,
        ],
      );
      listedPacket = carved[0]!;
    }

    const listing = await insertListingForPacket(
      client,
      accountId,
      listedPacket,
      price,
      listQty,
    );

    await client.query("COMMIT");
    return listing;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** List `qty` usable units on a subject (FIFO carve, then list). */
export async function createMarketListingFromSubject(
  accountId: string,
  subjectKind: TargetKind,
  subjectId: string,
  qty: number,
  price: number,
): Promise<MarketListing> {
  await requireMarketInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  if (!isValidMarketListingPrice(price)) {
    throw Object.assign(
      new Error(
        `Price must be a whole number of ${MARKET_LISTING_MIN_PRICE} or more`,
      ),
      { statusCode: 400 },
    );
  }

  const listQty = Math.max(0, Math.floor(qty));
  if (!Number.isInteger(listQty) || listQty <= 0) {
    throw Object.assign(new Error("Quantity must be a positive integer"), {
      statusCode: 400,
    });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueListings(client);

    await assertDataGroupUnlocked(accountId, subjectKind, subjectId, client);
    const packets = await lockUsableScamPacketsOnSubject(
      client,
      accountId,
      subjectKind,
      subjectId,
    );
    // Infected data is listed separately by its packet identifier.
    const carved = await carveUsableQtyOnSubject(
      client,
      accountId,
      packets.filter((packet) => !packet.infection_active),
      listQty,
    );
    await assertPacketNotListed(client, carved.id);

    const listing = await insertListingForPacket(
      client,
      accountId,
      carved,
      price,
      listQty,
    );

    await client.query("COMMIT");
    return listing;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelMarketListing(
  accountId: string,
  listingId: string,
): Promise<{ ok: true }> {
  await requireMarketInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueListings(client);

    const { rows } = await client.query<{
      id: string;
      seller_account_id: string;
      status: string;
    }>(
      `SELECT id, seller_account_id, status
       FROM market_listings
       WHERE id = $1
       FOR UPDATE`,
      [listingId],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Listing not found"), { statusCode: 404 });
    }
    if (row.seller_account_id !== accountId) {
      throw Object.assign(new Error("Not your listing"), { statusCode: 403 });
    }
    if (row.status !== "active") {
      throw Object.assign(new Error("Listing is no longer active"), {
        statusCode: 409,
      });
    }

    await client.query(
      `UPDATE market_listings SET status = 'cancelled' WHERE id = $1`,
      [listingId],
    );
    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Buy an active listing. Buyer needs free memory ≥ qty.
 * Seller packet is removed (memory freed); buyer gets a new packet (source=buy).
 */
export async function buyMarketListing(
  buyerId: string,
  listingId: string,
): Promise<{
  ok: true;
  paid: number;
  balanceAfter: number;
  qty: number;
  packetId: string;
}> {
  await requireMarketInstalled(buyerId);
  await assertAccountNotPoliceLocked(buyerId);
  await prepareMissionTrade(buyerId, [
    { kind: "buy_data", qty: MISSIONS_TRADE_DATA_MIN },
  ]);

  let bought: {
    ok: true;
    paid: number;
    balanceAfter: number;
    qty: number;
    packetId: string;
  };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueListings(client);

    const { rows: listingRows } = await client.query<{
      id: string;
      seller_account_id: string;
      packet_id: string;
      subject_kind: TargetKind;
      subject_id: string;
      subject_label: string;
      data_qty: number;
      price: string;
      status: string;
      expires_at: Date;
    }>(
      `SELECT *
       FROM market_listings
       WHERE id = $1
       FOR UPDATE`,
      [listingId],
    );
    const listing = listingRows[0];
    if (!listing) {
      throw Object.assign(new Error("Listing not found"), { statusCode: 404 });
    }
    if (
      listing.status !== "active" ||
      listing.expires_at.getTime() <= Date.now()
    ) {
      if (listing.status === "active") {
        await client.query(
          `UPDATE market_listings SET status = 'expired' WHERE id = $1`,
          [listingId],
        );
      }
      throw Object.assign(new Error("Listing is no longer available"), {
        statusCode: 409,
        code: "LISTING_GONE",
      });
    }
    if (listing.seller_account_id === buyerId) {
      throw Object.assign(new Error("Cannot buy your own listing"), {
        statusCode: 400,
      });
    }
    const { rows: sellerRows } = await client.query<{
      anonymized_at: Date | null;
    }>(`SELECT anonymized_at FROM accounts WHERE id = $1`, [
      listing.seller_account_id,
    ]);
    if (!sellerRows[0] || sellerRows[0].anonymized_at) {
      throw Object.assign(new Error("Listing is no longer available"), {
        statusCode: 409,
        code: "LISTING_GONE",
      });
    }

    const price = Number(listing.price);
    const qty = listing.data_qty;
    const buyerTotal = bigBlackMarketBuyerTotal(price);
    const sellerPayout = bigBlackMarketSellerPayout(price);
    const sideFee = bigBlackMarketFee(price);

    // Lock buyer then seller (stable order by uuid string)
    const first =
      buyerId < listing.seller_account_id ? buyerId : listing.seller_account_id;
    const second =
      buyerId < listing.seller_account_id ? listing.seller_account_id : buyerId;
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [first],
    );
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [second],
    );

    const buyerMem = await lockMemoryRow(client, buyerId);
    assertMemoryNotFull(buyerMem, "buyData");
    const free = buyerMem.memory_cap - buyerMem.memory_used;
    if (free < qty) {
      throw Object.assign(
        new Error(
          `Not enough Disk space. Need ${formatMoney(qty)} free, have ${formatMoney(free)}`,
        ),
        { statusCode: 409, code: "MEMORY_FULL", action: "buyData" },
      );
    }

    const packet = await getPacketForOwner(
      client,
      listing.seller_account_id,
      listing.packet_id,
      true,
    );
    if (!packet.still_occupies_memory) {
      await client.query(
        `UPDATE market_listings SET status = 'cancelled' WHERE id = $1`,
        [listingId],
      );
      throw Object.assign(new Error("Listed data no longer available"), {
        statusCode: 409,
        code: "LISTING_GONE",
      });
    }
    await assertPacketUnlocked(listing.seller_account_id, packet, client);

    let balanceAfter = 0;
    if (buyerTotal > 0) {
      const debit = await applyMoneyDelta(
        client,
        buyerId,
        -buyerTotal,
        "market_buy",
        `BigBlackMarket buy · ${listing.subject_label} ×${formatMoney(qty)}` +
          (sideFee > 0 ? ` (+${formatMoney(sideFee)} fee)` : ""),
      );
      balanceAfter = debit.balanceAfter;
      if (sellerPayout > 0) {
        await applyMoneyDelta(
          client,
          listing.seller_account_id,
          sellerPayout,
          "market_sale",
          `BigBlackMarket sale · ${listing.subject_label} ×${formatMoney(qty)}` +
            (sideFee > 0 ? ` (−${formatMoney(sideFee)} fee)` : ""),
        );
      }
    } else {
      const { rows: moneyRows } = await client.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [buyerId],
      );
      balanceAfter = Number(moneyRows[0]?.money ?? 0);
    }

    // Transfer: remove seller packet, free seller memory, create buyer packet
    if (packet.still_occupies_memory) {
      await client.query(
        `UPDATE player_state
         SET memory_used = GREATEST(0, memory_used - $2),
             updated_at = now()
         WHERE account_id = $1`,
        [listing.seller_account_id, packet.qty],
      );
    }
    await markPacketSold(client, packet.id);

    const { rows: newPacketRows } = await client.query<PacketRow>(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, $2, $3, $4, $5, 'buy', TRUE, TRUE)
       RETURNING *`,
      [
        buyerId,
        listing.subject_kind,
        listing.subject_id,
        listing.subject_label,
        qty,
      ],
    );
    const newPacket = newPacketRows[0]!;

    await client.query(
      `UPDATE player_state
       SET memory_used = memory_used + $2,
           updated_at = now()
       WHERE account_id = $1`,
      [buyerId, qty],
    );

    const infection = packetInfection(packet);
    if (infection) {
      await infectRecipientFromObject(
        client,
        buyerId,
        infection,
      );
    }
    await client.query(
      `UPDATE market_listings
       SET status = 'sold',
           sold_at = now(),
           buyer_account_id = $2
       WHERE id = $1`,
      [listingId, buyerId],
    );

    await client.query("COMMIT");
    bought = {
      ok: true,
      paid: buyerTotal,
      balanceAfter,
      qty,
      packetId: newPacket.id,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const reward = await onMissionTrade(buyerId, [
    { kind: "buy_data", qty: bought.qty },
  ]);
  return { ...bought, balanceAfter: bought.balanceAfter + reward };
}

/** True when an active (non-expired) listing references this packet. */
export async function isPacketListed(
  client: PoolClient,
  packetId: string,
): Promise<boolean> {
  await expireDueListings(client);
  const { rows } = await client.query(
    `SELECT 1 FROM market_listings
     WHERE packet_id = $1
       AND status = 'active'
       AND expires_at > now()
     LIMIT 1`,
    [packetId],
  );
  return rows.length > 0;
}
