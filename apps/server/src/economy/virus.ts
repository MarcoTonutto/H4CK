/**
 * Virus app: craft, camouflage, inventory, Amarket and BigBlackMarket listings.
 */
import {
  AMARKET_CARD_LISTING_TTL_DAYS,
  AMARKET_CARDS_BY_ID,
  AMARKET_SERIES_BY_ID,
  MARKET_LISTING_TTL_DAYS,
  VIRUS_CAMOUFLAGE_COST,
  VIRUS_CAMOUFLAGE_MS,
  VIRUS_CREATE_DATA_COST,
  VIRUS_CREATE_MS,
  VIRUS_TYPE_BLURBS,
  VIRUS_TYPE_IDS,
  VIRUS_TYPE_NAMES,
  isVirusTypeId,
  purchasePrice,
  type VirusDisguiseKind,
  type VirusItemStatus,
  type VirusItemView,
  type VirusStatusResponse,
  type VirusTypeId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { lockAllUsableScamPackets } from "../h4ck/packets.js";
import { maybeGrantAmarketPlayDrop } from "./amarket.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyLessThan } from "./moneySafe.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import { tryInfectFromCamouflagedVirus } from "./virusEffects.js";

interface VirusRow {
  id: string;
  creator_account_id: string;
  owner_account_id: string;
  virus_type: VirusTypeId;
  status: VirusItemStatus;
  disguise_kind: VirusDisguiseKind | null;
  disguise_card_id: string | null;
  disguise_data_qty: number;
  disguise_subject_kind: string | null;
  disguise_subject_id: string | null;
  disguise_subject_label: string | null;
  craft_ends_at: Date | null;
  camouflage_ends_at: Date | null;
  camouflaged_at: Date | null;
  listing_price: string | null;
  listing_expires_at: Date | null;
  created_at: Date;
}

function httpError(message: string, statusCode: number, code?: string) {
  return Object.assign(new Error(message), { statusCode, code });
}

async function requireVirusApp(accountId: string): Promise<void> {
  if (!(await isAppInstalled(accountId, "virus"))) {
    throw httpError("Virus is not installed. Buy it from Store", 403);
  }
}

async function accountantOn(
  client: PoolClient,
  accountId: string,
): Promise<boolean> {
  const { rows } = await client.query<{ active_job_id: string | null }>(
    `SELECT active_job_id FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.active_job_id === "accountant";
}

function cardName(cardId: string | null): string | null {
  if (!cardId) return null;
  return AMARKET_CARDS_BY_ID.get(cardId)?.name ?? cardId;
}

function toView(row: VirusRow, viewerId: string): VirusItemView {
  const youAreCreator = row.creator_account_id === viewerId;
  const camouflaged =
    row.status === "camouflaged" ||
    row.status === "listed_amarket" ||
    row.status === "listed_market" ||
    (row.status === "in_mail" && row.camouflaged_at != null);
  return {
    id: row.id,
    virusType: row.virus_type,
    name: VIRUS_TYPE_NAMES[row.virus_type],
    status: row.status,
    creatorAccountId: row.creator_account_id,
    ownerAccountId: row.owner_account_id,
    youAreCreator,
    camouflaged: camouflaged && youAreCreator,
    disguiseKind: youAreCreator ? row.disguise_kind : null,
    disguiseCardId: youAreCreator ? row.disguise_card_id : null,
    disguiseCardName: youAreCreator ? cardName(row.disguise_card_id) : null,
    disguiseDataQty: youAreCreator ? row.disguise_data_qty : 0,
    craftEndsAt: row.craft_ends_at ? row.craft_ends_at.toISOString() : null,
    camouflageEndsAt: row.camouflage_ends_at
      ? row.camouflage_ends_at.toISOString()
      : null,
    createdAt: row.created_at.toISOString(),
  };
}

export async function completeDueVirusWork(): Promise<number> {
  const client = await pool.connect();
  let n = 0;
  try {
    await client.query("BEGIN");
    const { rows: crafted } = await client.query<VirusRow>(
      `UPDATE viruses
       SET status = 'ready', updated_at = now()
       WHERE status = 'crafting' AND craft_ends_at <= now()
       RETURNING *`,
    );
    n += crafted.length;
    const { rows: camo } = await client.query(
      `UPDATE viruses
       SET status = 'camouflaged',
           camouflaged_at = now(),
           updated_at = now()
       WHERE status = 'camouflaging' AND camouflage_ends_at <= now()
       RETURNING id`,
    );
    n += camo.length;
    await client.query(
      `UPDATE viruses
       SET status = CASE
             WHEN camouflaged_at IS NOT NULL THEN 'camouflaged'
             ELSE 'ready'
           END,
           listing_price = NULL,
           listing_expires_at = NULL,
           updated_at = now()
       WHERE status IN ('listed_amarket', 'listed_market')
         AND listing_expires_at IS NOT NULL
         AND listing_expires_at <= now()`,
    );
    await client.query("COMMIT");
    for (const row of crafted) {
      try {
        await maybeGrantAmarketPlayDrop(row.creator_account_id, "virus_create");
      } catch {
        /* drop is best-effort */
      }
    }
    return n;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function consumeCreateData(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  const packets = await lockAllUsableScamPackets(client, accountId);
  const have = packets.reduce((sum, p) => sum + p.qty, 0);
  if (have < VIRUS_CREATE_DATA_COST) {
    throw httpError(
      `Need ${VIRUS_CREATE_DATA_COST} data. You have ${have}.`,
      400,
      "INSUFFICIENT_DATA",
    );
  }
  let remaining = VIRUS_CREATE_DATA_COST;
  for (const packet of packets) {
    if (remaining <= 0) break;
    const take = Math.min(packet.qty, remaining);
    if (take >= packet.qty) {
      await client.query(`DELETE FROM data_packets WHERE id = $1`, [packet.id]);
    } else {
      await client.query(`UPDATE data_packets SET qty = qty - $2 WHERE id = $1`, [
        packet.id,
        take,
      ]);
    }
    remaining -= take;
  }
  await client.query(
    `UPDATE player_state
     SET memory_used = GREATEST(0, memory_used - $2), updated_at = now()
     WHERE account_id = $1`,
    [accountId, VIRUS_CREATE_DATA_COST],
  );
}

export async function getVirusStatus(
  accountId: string,
): Promise<VirusStatusResponse> {
  await completeDueVirusWork();
  const installed = await isAppInstalled(accountId, "virus");
  const clock = getGlobalClock();
  const { rows: moneyRows } = await pool.query<{
    money: string;
    memory_used: number;
    active_job_id: string | null;
  }>(
    `SELECT money::text, memory_used, active_job_id
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const accountantDiscount = moneyRows[0]?.active_job_id === "accountant";
  const { rows: virusRows } = await pool.query<VirusRow>(
    `SELECT * FROM viruses
     WHERE owner_account_id = $1
       AND status <> 'consumed'
     ORDER BY created_at DESC`,
    [accountId],
  );
  const views = virusRows.map((row) => toView(row, accountId));
  const { rows: infections } = await pool.query<{
    id: string;
    virus_type: VirusTypeId;
    victim_account_id: string;
    nick: string | null;
    infected_at: Date;
  }>(
    `SELECT i.id, i.virus_type, i.victim_account_id, p.nick, i.infected_at
     FROM virus_infections i
     LEFT JOIN userfaces_profiles p ON p.account_id = i.victim_account_id
     WHERE i.creator_account_id = $1 AND i.active = TRUE
     ORDER BY i.infected_at DESC`,
    [accountId],
  );
  const { rows: cards } = await pool.query<{
    card_id: string;
    qty: number;
    listed_qty: number;
  }>(
    `SELECT card_id, qty, listed_qty FROM amarket_holdings
     WHERE account_id = $1 AND qty > listed_qty`,
    [accountId],
  );
  const { rows: packets } = await pool.query<{
    id: string;
    subject_label: string;
    qty: number;
  }>(
    `SELECT id, subject_label, qty FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE
       AND reserved_by_job_id IS NULL
       AND reserved_by_virus_id IS NULL
     ORDER BY obtained_at DESC`,
    [accountId],
  );

  return {
    installed,
    money: Number(moneyRows[0]?.money ?? 0),
    dataHeld: Number(moneyRows[0]?.memory_used ?? 0),
    createDataCost: VIRUS_CREATE_DATA_COST,
    camouflageCost: VIRUS_CAMOUFLAGE_COST,
    camouflageCostNow: purchasePrice(VIRUS_CAMOUFLAGE_COST, accountantDiscount),
    types: VIRUS_TYPE_IDS.map((id) => ({
      id,
      name: VIRUS_TYPE_NAMES[id],
      blurb: VIRUS_TYPE_BLURBS[id],
      createMs: VIRUS_CREATE_MS[id],
      createDays: VIRUS_CREATE_MS[id] / 86_400_000,
    })),
    inventory: views.filter(
      (v) =>
        v.status === "ready" ||
        v.status === "camouflaged" ||
        v.status === "camouflaging" ||
        v.status === "listed_amarket" ||
        v.status === "listed_market",
    ),
    crafting: views.filter((v) => v.status === "crafting"),
    outgoingInfections: infections.map((row) => ({
      id: row.id,
      virusType: row.virus_type,
      name: VIRUS_TYPE_NAMES[row.virus_type],
      victimAccountId: row.victim_account_id,
      victimNick: row.nick ?? "Unknown",
      infectedAt: row.infected_at.toISOString(),
    })),
    cards: cards.map((c) => ({
      cardId: c.card_id,
      name: cardName(c.card_id) ?? c.card_id,
      availableQty: c.qty - c.listed_qty,
    })),
    packets: packets.map((p) => ({
      id: p.id,
      subjectLabel: p.subject_label,
      qty: p.qty,
    })),
    accountantDiscount,
    gameDayUtc: clock.gameDayUtc,
  };
}

export async function startVirusCraft(
  accountId: string,
  virusType: string,
): Promise<VirusStatusResponse> {
  await requireVirusApp(accountId);
  await assertAccountNotPoliceLocked(accountId);
  if (!isVirusTypeId(virusType)) {
    throw httpError("Unknown virus type", 400);
  }
  await completeDueVirusWork();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    await consumeCreateData(client, accountId);
    const ends = new Date(Date.now() + VIRUS_CREATE_MS[virusType]);
    await client.query(
      `INSERT INTO viruses (
         creator_account_id, owner_account_id, virus_type, status,
         craft_started_at, craft_ends_at
       ) VALUES ($1, $1, $2, 'crafting', now(), $3)`,
      [accountId, virusType, ends.toISOString()],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getVirusStatus(accountId);
}

async function reserveDisguise(
  client: PoolClient,
  accountId: string,
  virusId: string,
  disguiseKind: VirusDisguiseKind,
  cardId: string | null,
  packetId: string | null,
  dataQty: number,
): Promise<void> {
  const wantsCard =
    disguiseKind === "card" || disguiseKind === "card_and_data";
  const wantsData =
    disguiseKind === "data" || disguiseKind === "card_and_data";
  if (wantsCard) {
    if (!cardId || !AMARKET_CARDS_BY_ID.has(cardId)) {
      throw httpError("Pick a card you own to camouflage as a card", 400);
    }
    const { rows } = await client.query<{ qty: number; listed_qty: number }>(
      `SELECT qty, listed_qty FROM amarket_holdings
       WHERE account_id = $1 AND card_id = $2 FOR UPDATE`,
      [accountId, cardId],
    );
    const available = (rows[0]?.qty ?? 0) - (rows[0]?.listed_qty ?? 0);
    if (available < 1) {
      throw httpError("You do not have that card free", 400);
    }
    await client.query(
      `UPDATE amarket_holdings
       SET listed_qty = listed_qty + 1
       WHERE account_id = $1 AND card_id = $2`,
      [accountId, cardId],
    );
  }
  let subjectKind: string | null = null;
  let subjectId: string | null = null;
  let subjectLabel: string | null = null;
  let qty = 0;
  if (wantsData) {
    if (!packetId || dataQty < 1) {
      throw httpError("Pick data you hold to camouflage as data", 400);
    }
    const { rows } = await client.query<{
      id: string;
      qty: number;
      subject_kind: string;
      subject_id: string;
      subject_label: string;
    }>(
      `SELECT id, qty, subject_kind, subject_id, subject_label
       FROM data_packets
       WHERE id = $1 AND owner_account_id = $2
         AND still_occupies_memory = TRUE
         AND reserved_by_job_id IS NULL
         AND reserved_by_virus_id IS NULL
       FOR UPDATE`,
      [packetId, accountId],
    );
    const packet = rows[0];
    if (!packet || packet.qty < dataQty) {
      throw httpError("Not enough free data on that packet", 400);
    }
    if (packet.qty === dataQty) {
      await client.query(
        `UPDATE data_packets SET reserved_by_virus_id = $2 WHERE id = $1`,
        [packet.id, virusId],
      );
    } else {
      await client.query(
        `UPDATE data_packets SET qty = qty - $2 WHERE id = $1`,
        [packet.id, dataQty],
      );
      await client.query(
        `INSERT INTO data_packets (
           owner_account_id, subject_kind, subject_id, subject_label,
           qty, source, usable_for_scam_sale, still_occupies_memory,
           reserved_by_virus_id
         ) VALUES ($1, $2, $3, $4, $5, 'steal', TRUE, TRUE, $6)`,
        [
          accountId,
          packet.subject_kind,
          packet.subject_id,
          packet.subject_label,
          dataQty,
          virusId,
        ],
      );
    }
    subjectKind = packet.subject_kind;
    subjectId = packet.subject_id;
    subjectLabel = packet.subject_label;
    qty = dataQty;
  }
  await client.query(
    `UPDATE viruses
     SET disguise_kind = $2,
         disguise_card_id = $3,
         disguise_data_qty = $4,
         disguise_subject_kind = $5,
         disguise_subject_id = $6,
         disguise_subject_label = $7,
         updated_at = now()
     WHERE id = $1`,
    [
      virusId,
      disguiseKind,
      wantsCard ? cardId : null,
      qty,
      subjectKind,
      subjectId,
      subjectLabel,
    ],
  );
}

async function releaseDisguise(
  client: PoolClient,
  row: VirusRow,
): Promise<void> {
  if (row.disguise_card_id) {
    await client.query(
      `UPDATE amarket_holdings
       SET listed_qty = GREATEST(0, listed_qty - 1)
       WHERE account_id = $1 AND card_id = $2`,
      [row.owner_account_id, row.disguise_card_id],
    );
  }
  await client.query(
    `UPDATE data_packets
     SET reserved_by_virus_id = NULL
     WHERE reserved_by_virus_id = $1`,
    [row.id],
  );
}

export async function startVirusCamouflage(
  accountId: string,
  opts: {
    virusId: string;
    disguiseKind: VirusDisguiseKind;
    cardId?: string | null;
    packetId?: string | null;
    dataQty?: number;
  },
): Promise<VirusStatusResponse> {
  await requireVirusApp(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await completeDueVirusWork();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<VirusRow>(
      `SELECT * FROM viruses WHERE id = $1 FOR UPDATE`,
      [opts.virusId],
    );
    const row = rows[0];
    if (!row || row.owner_account_id !== accountId) {
      throw httpError("Virus not found", 404);
    }
    if (row.status !== "ready" && row.status !== "camouflaged") {
      throw httpError("This virus cannot be camouflaged now", 400);
    }
    if (row.status === "camouflaged") {
      await releaseDisguise(client, row);
    }
    const accountant = await accountantOn(client, accountId);
    const price = purchasePrice(VIRUS_CAMOUFLAGE_COST, accountant);
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (moneyLessThan(moneyRows[0]?.money ?? "0", price)) {
      throw httpError("Not enough money", 400);
    }
    await applyMoneyDelta(
      client,
      accountId,
      -price,
      "virus_camouflage",
      "Virus camouflage",
    );
    await reserveDisguise(
      client,
      accountId,
      row.id,
      opts.disguiseKind,
      opts.cardId ?? null,
      opts.packetId ?? null,
      Math.max(0, Math.floor(opts.dataQty ?? 0)),
    );
    const ends = new Date(Date.now() + VIRUS_CAMOUFLAGE_MS);
    await client.query(
      `UPDATE viruses
       SET status = 'camouflaging',
           camouflage_started_at = now(),
           camouflage_ends_at = $2,
           updated_at = now()
       WHERE id = $1`,
      [row.id, ends.toISOString()],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getVirusStatus(accountId);
}

export async function listVirusOnAmarket(
  accountId: string,
  virusId: string,
  price: number,
): Promise<void> {
  await requireVirusApp(accountId);
  if (!(await isAppInstalled(accountId, "amarket"))) {
    throw httpError("Amarket is not installed. Buy it from Store", 403);
  }
  await assertAccountNotPoliceLocked(accountId);
  if (!Number.isInteger(price) || price < 0) {
    throw httpError("Price must be a whole number", 400);
  }
  await completeDueVirusWork();
  const { rows } = await pool.query<VirusRow>(
    `SELECT * FROM viruses WHERE id = $1`,
    [virusId],
  );
  const row = rows[0];
  if (!row || row.owner_account_id !== accountId) {
    throw httpError("Virus not found", 404);
  }
  const camouflagedCard =
    row.status === "camouflaged" &&
    (row.disguise_kind === "card" || row.disguise_kind === "card_and_data");
  const plain = row.status === "ready";
  if (!camouflagedCard && !plain) {
    throw httpError(
      "List a plain virus, or a camouflaged virus that looks like a card",
      400,
    );
  }
  const expires = new Date(
    Date.now() + AMARKET_CARD_LISTING_TTL_DAYS * 86_400_000,
  );
  await pool.query(
    `UPDATE viruses
     SET status = 'listed_amarket',
         listing_price = $2,
         listing_expires_at = $3,
         updated_at = now()
     WHERE id = $1`,
    [virusId, price, expires.toISOString()],
  );
}

export async function listVirusOnMarket(
  accountId: string,
  virusId: string,
  price: number,
): Promise<void> {
  await requireVirusApp(accountId);
  if (!(await isAppInstalled(accountId, "bigblackmarket"))) {
    throw httpError(
      "BigBlackMarket is not installed. Buy it from Store",
      403,
    );
  }
  await assertAccountNotPoliceLocked(accountId);
  if (!Number.isInteger(price) || price < 0) {
    throw httpError("Price must be a whole number", 400);
  }
  await completeDueVirusWork();
  const { rows } = await pool.query<VirusRow>(
    `SELECT * FROM viruses WHERE id = $1`,
    [virusId],
  );
  const row = rows[0];
  if (!row || row.owner_account_id !== accountId) {
    throw httpError("Virus not found", 404);
  }
  if (
    row.status !== "camouflaged" ||
    (row.disguise_kind !== "data" && row.disguise_kind !== "card_and_data")
  ) {
    throw httpError(
      "Only a camouflaged virus that looks like data can be listed on BigBlackMarket",
      400,
    );
  }
  const expires = new Date(Date.now() + MARKET_LISTING_TTL_DAYS * 86_400_000);
  await pool.query(
    `UPDATE viruses
     SET status = 'listed_market',
         listing_price = $2,
         listing_expires_at = $3,
         updated_at = now()
     WHERE id = $1`,
    [virusId, price, expires.toISOString()],
  );
}

export async function cancelVirusListing(
  accountId: string,
  virusId: string,
): Promise<void> {
  const { rows } = await pool.query<VirusRow>(
    `SELECT * FROM viruses WHERE id = $1 FOR UPDATE`,
    [virusId],
  );
  const row = rows[0];
  if (!row || row.owner_account_id !== accountId) {
    throw httpError("Listing not found", 404);
  }
  if (row.status !== "listed_amarket" && row.status !== "listed_market") {
    throw httpError("Listing not found", 404);
  }
  await pool.query(
    `UPDATE viruses
     SET status = CASE
           WHEN camouflaged_at IS NOT NULL THEN 'camouflaged'
           ELSE 'ready'
         END,
         listing_price = NULL,
         listing_expires_at = NULL,
         updated_at = now()
     WHERE id = $1`,
    [virusId],
  );
}

export async function transferDisguiseToBuyer(
  client: PoolClient,
  virus: VirusRow,
  buyerId: string,
): Promise<void> {
  if (virus.disguise_card_id) {
    await client.query(
      `UPDATE amarket_holdings
       SET qty = qty - 1, listed_qty = GREATEST(0, listed_qty - 1)
       WHERE account_id = $1 AND card_id = $2`,
      [virus.owner_account_id, virus.disguise_card_id],
    );
    await client.query(
      `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
       VALUES ($1, $2, 1, 0)
       ON CONFLICT (account_id, card_id)
       DO UPDATE SET qty = amarket_holdings.qty + 1`,
      [buyerId, virus.disguise_card_id],
    );
  }
  if (virus.disguise_data_qty > 0) {
    const { rows: packets } = await client.query<{
      id: string;
      qty: number;
      subject_kind: string;
      subject_id: string;
      subject_label: string;
    }>(
      `SELECT id, qty, subject_kind, subject_id, subject_label
       FROM data_packets
       WHERE reserved_by_virus_id = $1
       FOR UPDATE`,
      [virus.id],
    );
    for (const packet of packets) {
      await client.query(`DELETE FROM data_packets WHERE id = $1`, [packet.id]);
      await client.query(
        `INSERT INTO data_packets (
           owner_account_id, subject_kind, subject_id, subject_label,
           qty, source, usable_for_scam_sale, still_occupies_memory
         ) VALUES ($1, $2, $3, $4, $5, 'buy', TRUE, TRUE)`,
        [
          buyerId,
          packet.subject_kind,
          packet.subject_id,
          packet.subject_label,
          packet.qty,
        ],
      );
    }
    await client.query(
      `UPDATE player_state
       SET memory_used = GREATEST(0, memory_used - $2), updated_at = now()
       WHERE account_id = $1`,
      [virus.owner_account_id, virus.disguise_data_qty],
    );
    await client.query(
      `UPDATE player_state
       SET memory_used = memory_used + $2, updated_at = now()
       WHERE account_id = $1`,
      [buyerId, virus.disguise_data_qty],
    );
  }
}

export async function buyVirusListing(
  buyerId: string,
  listingId: string,
  venue: "amarket" | "market",
): Promise<boolean> {
  await completeDueVirusWork();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<VirusRow>(
      `SELECT * FROM viruses WHERE id = $1 FOR UPDATE`,
      [listingId],
    );
    const row = rows[0];
    const wantStatus = venue === "amarket" ? "listed_amarket" : "listed_market";
    if (!row || row.status !== wantStatus) {
      await client.query("ROLLBACK");
      return false;
    }
    if (row.listing_expires_at && row.listing_expires_at.getTime() <= Date.now()) {
      await client.query("ROLLBACK");
      return false;
    }
    if (row.owner_account_id === buyerId) {
      throw httpError("Cannot buy your own listing", 400);
    }
    const venueApp = venue === "amarket" ? "amarket" : "bigblackmarket";
    if (!(await isAppInstalled(buyerId, venueApp))) {
      throw httpError(
        venue === "amarket"
          ? "Amarket is not installed. Buy it from Store"
          : "BigBlackMarket is not installed. Buy it from Store",
        403,
      );
    }
    const price = Number(row.listing_price ?? 0);
    const {
      amarketCardBuyerTotal,
      amarketCardSellerPayout,
      bigBlackMarketBuyerTotal,
      bigBlackMarketSellerPayout,
    } = await import("@h4ck/shared");
    const buyerTotal =
      venue === "amarket"
        ? amarketCardBuyerTotal(price)
        : bigBlackMarketBuyerTotal(price);
    const sellerPayout =
      venue === "amarket"
        ? amarketCardSellerPayout(price)
        : bigBlackMarketSellerPayout(price);
    const camouflagedPreview = row.camouflaged_at != null;
    if (camouflagedPreview) {
      const { isNewbieShieldBlockingViruses } = await import(
        "./virusEffects.js"
      );
      if (await isNewbieShieldBlockingViruses(buyerId, client)) {
        throw httpError("This purchase cannot complete", 400);
      }
    }
    const { rows: moneyRows } = await client.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [buyerId],
    );
    if (Number(moneyRows[0]?.money ?? 0) < buyerTotal) {
      throw httpError("Not enough money", 400);
    }
    if (row.disguise_data_qty > 0) {
      const { rows: mem } = await client.query<{
        memory_cap: number;
        memory_used: number;
      }>(
        `SELECT memory_cap, memory_used FROM player_state
         WHERE account_id = $1 FOR UPDATE`,
        [buyerId],
      );
      const free =
        (mem[0]?.memory_cap ?? 0) - (mem[0]?.memory_used ?? 0);
      if (free < row.disguise_data_qty) {
        throw httpError("Not enough free Disk space", 400);
      }
    }
    await applyMoneyDelta(
      client,
      buyerId,
      -buyerTotal,
      venue === "amarket" ? "amarket_buy" : "market_buy",
      venue === "amarket" ? "Amarket buy" : "Data bought from player",
    );
    if (sellerPayout > 0) {
      await applyMoneyDelta(
        client,
        row.owner_account_id,
        sellerPayout,
        venue === "amarket" ? "amarket_sale" : "market_sale",
        venue === "amarket" ? "Amarket sale" : "Data sold to player",
      );
    }
    const camouflaged = row.camouflaged_at != null;
    if (camouflaged) {
      await transferDisguiseToBuyer(client, row, buyerId);
      const infect = await tryInfectFromCamouflagedVirus(client, {
        virusId: row.id,
        creatorAccountId: row.creator_account_id,
        victimAccountId: buyerId,
        virusType: row.virus_type,
      });
      if (infect === "blocked") {
        throw httpError("This purchase cannot complete", 400);
      }
      await client.query(
        `UPDATE viruses
         SET status = 'consumed',
             owner_account_id = $2,
             listing_price = NULL,
             listing_expires_at = NULL,
             updated_at = now()
         WHERE id = $1`,
        [row.id, buyerId],
      );
    } else {
      await client.query(
        `UPDATE viruses
         SET status = 'ready',
             owner_account_id = $2,
             listing_price = NULL,
             listing_expires_at = NULL,
             updated_at = now()
         WHERE id = $1`,
        [row.id, buyerId],
      );
    }
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listAmarketVirusListings(viewerId: string): Promise<
  Array<{
    id: string;
    sellerAccountId: string;
    sellerNick: string;
    cardId: string;
    cardName: string;
    seriesId: string;
    rarity: "common" | "uncommon" | "rare";
    imagePath: string;
    qty: number;
    price: number;
    status: "active";
    createdAt: string;
    expiresAt: string;
    mine: boolean;
    listingKind?: "card" | "virus";
    virusType?: string;
    virusName?: string;
    camouflagedVirus?: boolean;
  }>
> {
  await completeDueVirusWork();
  const { rows } = await pool.query<
    VirusRow & { seller_nick: string | null }
  >(
    `SELECT v.*, p.nick AS seller_nick
     FROM viruses v
     LEFT JOIN userfaces_profiles p ON p.account_id = v.owner_account_id
     JOIN accounts a ON a.id = v.owner_account_id AND a.anonymized_at IS NULL
     WHERE v.status = 'listed_amarket'
       AND v.listing_expires_at > now()`,
  );
  return rows.map((row) => {
    const mine = row.owner_account_id === viewerId;
    const camouflaged = row.camouflaged_at != null;
    if (camouflaged && row.disguise_card_id) {
      const def = AMARKET_CARDS_BY_ID.get(row.disguise_card_id);
      const series = def ? AMARKET_SERIES_BY_ID.get(def.seriesId) : undefined;
      return {
        id: row.id,
        sellerAccountId: row.owner_account_id,
        sellerNick: row.seller_nick ?? "Unknown",
        cardId: row.disguise_card_id,
        cardName: def?.name ?? row.disguise_card_id,
        seriesId: def?.seriesId ?? "",
        rarity: series?.rarity ?? "common",
        imagePath: def?.imagePath ?? "",
        qty: 1,
        price: Number(row.listing_price ?? 0),
        status: "active" as const,
        createdAt: row.created_at.toISOString(),
        expiresAt: (row.listing_expires_at ?? row.created_at).toISOString(),
        mine,
        listingKind: "card" as const,
        camouflagedVirus: mine ? true : undefined,
      };
    }
    return {
      id: row.id,
      sellerAccountId: row.owner_account_id,
      sellerNick: row.seller_nick ?? "Unknown",
      cardId: `virus-${row.virus_type}`,
      cardName: VIRUS_TYPE_NAMES[row.virus_type],
      seriesId: "virus",
      rarity: "common" as const,
      imagePath: "",
      qty: 1,
      price: Number(row.listing_price ?? 0),
      status: "active" as const,
      createdAt: row.created_at.toISOString(),
      expiresAt: (row.listing_expires_at ?? row.created_at).toISOString(),
      mine,
      listingKind: "virus" as const,
      virusType: row.virus_type,
      virusName: VIRUS_TYPE_NAMES[row.virus_type],
    };
  });
}

export async function listMarketVirusListings(viewerId: string): Promise<
  Array<{
    id: string;
    sellerAccountId: string;
    sellerNick: string;
    packetId: string;
    subjectKind: "npc" | "player" | "company" | "state";
    subjectId: string;
    subjectLabel: string;
    dataQty: number;
    price: number;
    status: "active";
    createdAt: string;
    expiresAt: string;
    mine: boolean;
    camouflagedVirus?: boolean;
  }>
> {
  await completeDueVirusWork();
  const { rows } = await pool.query<
    VirusRow & { seller_nick: string | null }
  >(
    `SELECT v.*, p.nick AS seller_nick
     FROM viruses v
     LEFT JOIN userfaces_profiles p ON p.account_id = v.owner_account_id
     JOIN accounts a ON a.id = v.owner_account_id AND a.anonymized_at IS NULL
     WHERE v.status = 'listed_market'
       AND v.listing_expires_at > now()`,
  );
  return rows.map((row) => {
    const mine = row.owner_account_id === viewerId;
    const kind = row.disguise_subject_kind;
    const subjectKind =
      kind === "npc" || kind === "player" || kind === "company" || kind === "state"
        ? kind
        : "player";
    return {
      id: row.id,
      sellerAccountId: row.owner_account_id,
      sellerNick: row.seller_nick ?? "Unknown",
      packetId: row.id,
      subjectKind,
      subjectId: row.disguise_subject_id ?? "",
      subjectLabel: row.disguise_subject_label ?? "Data",
      dataQty: row.disguise_data_qty,
      price: Number(row.listing_price ?? 0),
      status: "active" as const,
      createdAt: row.created_at.toISOString(),
      expiresAt: (row.listing_expires_at ?? row.created_at).toISOString(),
      mine,
      camouflagedVirus: mine ? true : undefined,
    };
  });
}

export type { VirusRow };

