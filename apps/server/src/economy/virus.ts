/**
 * Virus app: craft, camouflage, inventory, Amarket and BigBlackMarket listings.
 */
import {
  AMARKET_CARDS_BY_ID,
  amarketCardLookup,
  isKnownAmarketCard,
  MARKET_LISTING_MIN_PRICE,
  MARKET_LISTING_TTL_DAYS,
  VIRUS_CAMOUFLAGE_COST,
  VIRUS_CAMOUFLAGE_MS,
  VIRUS_CREATE_DATA_COST,
  VIRUS_CREATE_MS,
  VIRUS_TYPE_BLURBS,
  VIRUS_TYPE_IDS,
  VIRUS_TYPE_NAMES,
  isValidMarketListingPrice,
  isVirusTypeId,
  dataGroupLockKey,
  purchasePrice,
  formatMoney,
  type VirusCraftDataChoice,
  type VirusDisguiseKind,
  type VirusItemStatus,
  type VirusItemView,
  type VirusStatusResponse,
  type VirusTypeId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import {
  consumeScamPacketsLocked,
  listUsableScamQtyBySubject,
  lockUsableScamPacketsOnSubject,
} from "../h4ck/packets.js";
import {
  maybeGrantAmarketPlayDrop,
  settleCompletedAmarketSeries,
} from "./amarket.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyLessThan } from "./moneySafe.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import {
  markPacketInfected,
  insertInfectedCardGroup,
  cleanCardAvailable,
} from "./infectedObjects.js";
import { tryInfectFromCamouflagedVirus } from "./virusEffects.js";
import {
  assertCardUnlocked,
  assertDataGroupUnlocked,
  assertPacketUnlocked,
  assertVirusUnlocked,
  clearVirusLock,
  loadLockKeys,
} from "./itemLock.js";

interface VirusRow {
  id: string;
  creator_account_id: string;
  owner_account_id: string;
  virus_type: VirusTypeId;
  status: VirusItemStatus;
  disguise_kind: VirusDisguiseKind | null;
  disguise_card_id: string | null;
  disguise_pack_id: string | null;
  disguise_component_id: string | null;
  disguise_special_id: string | null;
  disguise_data_qty: number;
  disguise_subject_kind: string | null;
  disguise_subject_id: string | null;
  disguise_subject_label: string | null;
  craft_started_at: Date | null;
  craft_ends_at: Date | null;
  camouflage_started_at: Date | null;
  camouflage_ends_at: Date | null;
  camouflaged_at: Date | null;
  camouflage_object_rule: boolean;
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
  return amarketCardLookup(cardId)?.name ?? cardId;
}

function toView(row: VirusRow, viewerId: string): VirusItemView {
  const youAreCreator = row.creator_account_id === viewerId;
  const isOwner = row.owner_account_id === viewerId;
  const camouflaged =
    row.camouflaged_at != null || row.status === "camouflaged";
  return {
    id: row.id,
    virusType: row.virus_type,
    name: VIRUS_TYPE_NAMES[row.virus_type],
    status: row.status,
    creatorAccountId: row.creator_account_id,
    ownerAccountId: row.owner_account_id,
    youAreCreator,
    camouflaged: camouflaged && isOwner,
    disguiseKind: isOwner ? row.disguise_kind : null,
    disguiseCardId: isOwner ? row.disguise_card_id : null,
    disguiseCardName: isOwner ? cardName(row.disguise_card_id) : null,
    disguiseDataQty: isOwner ? row.disguise_data_qty : 0,
    disguiseSubjectKind: isOwner ? row.disguise_subject_kind : null,
    craftStartedAt: row.craft_started_at
      ? row.craft_started_at.toISOString()
      : null,
    craftEndsAt: row.craft_ends_at ? row.craft_ends_at.toISOString() : null,
    camouflageStartedAt: row.camouflage_started_at
      ? row.camouflage_started_at.toISOString()
      : null,
    camouflageEndsAt: row.camouflage_ends_at
      ? row.camouflage_ends_at.toISOString()
      : null,
    createdAt: row.created_at.toISOString(),
  };
}

async function finishObjectCamouflage(
  client: PoolClient,
  row: VirusRow,
): Promise<void> {
  const stamp = {
    virusId: row.id,
    creatorAccountId: row.creator_account_id,
    camouflagerAccountId: row.owner_account_id,
    virusType: row.virus_type,
  };
  if (row.disguise_card_id) {
    await client.query(
      `UPDATE amarket_holdings
       SET listed_qty = GREATEST(0, listed_qty - $3)
       WHERE account_id = $1 AND card_id = $2`,
      [row.owner_account_id, row.disguise_card_id, Math.max(1, row.disguise_data_qty || 1)],
    );
    // Earlier camouflages could reserve several cards. All of them are released
    // above, and only the first card receives the virus.
    await insertInfectedCardGroup(client, {
      accountId: row.owner_account_id,
      cardId: row.disguise_card_id,
      qty: 1,
      stamp,
    });
  }
  if (row.disguise_kind === "pack" && row.disguise_pack_id) {
    await client.query(
      `UPDATE inventory_packs
       SET status = 'held',
           reserved_virus_id = NULL,
           infection_active = TRUE,
           infection_virus_id = $2,
           infection_creator_account_id = $3,
           infection_camouflager_account_id = $4,
           infection_virus_type = $5
       WHERE id = $1`,
      [
        row.disguise_pack_id,
        stamp.virusId,
        stamp.creatorAccountId,
        stamp.camouflagerAccountId,
        stamp.virusType,
      ],
    );
  }
  if (row.disguise_kind === "special" && row.disguise_special_id) {
    await client.query(
      `UPDATE inventory_specials
       SET status = 'held',
           reserved_virus_id = NULL,
           infection_active = TRUE,
           infection_virus_id = $2,
           infection_creator_account_id = $3,
           infection_camouflager_account_id = $4,
           infection_virus_type = $5
       WHERE id = $1`,
      [
        row.disguise_special_id,
        stamp.virusId,
        stamp.creatorAccountId,
        stamp.camouflagerAccountId,
        stamp.virusType,
      ],
    );
  }
  if (row.disguise_kind === "component" && row.disguise_component_id) {
    await client.query(
      `UPDATE inventory_components
       SET status = 'held',
           reserved_virus_id = NULL,
           infection_active = TRUE,
           infection_virus_id = $2,
           infection_creator_account_id = $3,
           infection_camouflager_account_id = $4,
           infection_virus_type = $5
       WHERE id = $1`,
      [
        row.disguise_component_id,
        stamp.virusId,
        stamp.creatorAccountId,
        stamp.camouflagerAccountId,
        stamp.virusType,
      ],
    );
  }
  if (row.disguise_data_qty > 0 && row.disguise_kind === "data") {
    const { rows: packets } = await client.query<{ id: string }>(
      `SELECT id FROM data_packets
       WHERE reserved_by_virus_id = $1
       FOR UPDATE`,
      [row.id],
    );
    for (const packet of packets) {
      await markPacketInfected(client, packet.id, stamp);
    }
  }
  await client.query(
    `UPDATE viruses
     SET status = 'consumed',
         camouflaged_at = now(),
         updated_at = now()
     WHERE id = $1`,
    [row.id],
  );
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
    const { rows: camo } = await client.query<VirusRow>(
      `UPDATE viruses
       SET status = 'camouflaged',
           camouflaged_at = now(),
           updated_at = now()
       WHERE status = 'camouflaging'
         AND camouflage_ends_at <= now()
         AND camouflage_object_rule = FALSE
       RETURNING *`,
    );
    n += camo.length;
    const { rows: objectCamo } = await client.query<VirusRow>(
      `SELECT * FROM viruses
       WHERE status = 'camouflaging'
         AND camouflage_ends_at <= now()
         AND camouflage_object_rule = TRUE
       FOR UPDATE`,
    );
    for (const row of objectCamo) {
      await finishObjectCamouflage(client, row);
      n += 1;
    }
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
    // A camouflaged virus is a trap. It cannot stay listed on BigBlackMarket.
    await client.query(
      `UPDATE viruses
       SET status = 'camouflaged',
           listing_price = NULL,
           listing_expires_at = NULL,
           updated_at = now()
       WHERE status IN ('listed_amarket', 'listed_market')
         AND camouflaged_at IS NOT NULL`,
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

function normalizeCraftDataChoice(
  raw: VirusCraftDataChoice[] | undefined,
): VirusCraftDataChoice[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw httpError("Choose which free data to use", 400, "NO_DATA_CHOICE");
  }
  const seen = new Set<string>();
  const choices: VirusCraftDataChoice[] = [];
  for (const row of raw) {
    const qty = Math.floor(Number(row.qty));
    if (!Number.isInteger(qty) || qty < 1) {
      throw httpError("Choose a whole data quantity of at least 1", 400);
    }
    const subjectKind = row.subjectKind;
    const subjectId = String(row.subjectId ?? "").trim();
    if (
      subjectKind !== "npc" &&
      subjectKind !== "player" &&
      subjectKind !== "company" &&
      subjectKind !== "state"
    ) {
      throw httpError("Choose which free data to use", 400);
    }
    if (!subjectId) {
      throw httpError("Choose which free data to use", 400);
    }
    const key = `${subjectKind}:${subjectId}`;
    if (seen.has(key)) {
      throw httpError("Choose each data target only once", 400);
    }
    seen.add(key);
    choices.push({ subjectKind, subjectId, qty });
  }
  const total = choices.reduce((sum, row) => sum + row.qty, 0);
  if (total !== VIRUS_CREATE_DATA_COST) {
    throw httpError(
      `Choose exactly ${formatMoney(VIRUS_CREATE_DATA_COST)} data. You chose ${formatMoney(total)}.`,
      400,
      "INSUFFICIENT_DATA",
    );
  }
  return choices.sort((a, b) => {
    const kind = a.subjectKind.localeCompare(b.subjectKind);
    return kind !== 0 ? kind : a.subjectId.localeCompare(b.subjectId);
  });
}

async function consumeCreateData(
  client: PoolClient,
  accountId: string,
  rawChoice: VirusCraftDataChoice[] | undefined,
): Promise<void> {
  const choices = normalizeCraftDataChoice(rawChoice);
  for (const choice of choices) {
    await assertDataGroupUnlocked(
      accountId,
      choice.subjectKind,
      choice.subjectId,
      client,
    );
    const packets = await lockUsableScamPacketsOnSubject(
      client,
      accountId,
      choice.subjectKind,
      choice.subjectId,
    );
    const have = packets.reduce((sum, packet) => sum + packet.qty, 0);
    if (have < choice.qty) {
      throw httpError(
        `Not enough free data on that target. You have ${have}.`,
        400,
        "INSUFFICIENT_DATA",
      );
    }
    const taken = await consumeScamPacketsLocked(
      client,
      accountId,
      packets,
      choice.qty,
    );
    if (taken !== choice.qty) {
      throw httpError("Not enough free data on that target", 400, "INSUFFICIENT_DATA");
    }
  }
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
  const virusLocks = await loadLockKeys(accountId, "virus");
  const views = virusRows.map((row) => ({
    ...toView(row, accountId),
    locked: virusLocks.has(row.id),
  }));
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
     WHERE i.infector_account_id = $1 AND i.active = TRUE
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
  const { rows: infectedCardRows } = await pool.query<{
    card_id: string;
    qty: string;
  }>(
    `SELECT card_id, COALESCE(SUM(qty), 0)::text AS qty
     FROM infected_card_groups
     WHERE account_id = $1
       AND listing_id IS NULL
     GROUP BY card_id`,
    [accountId],
  );
  const infectedCardQty = new Map(
    infectedCardRows.map((row) => [row.card_id, Math.max(0, Number(row.qty))]),
  );
  const { rows: packets } = await pool.query<{
    id: string;
    subject_label: string;
    subject_kind: string;
    subject_id: string;
    qty: number;
  }>(
    `SELECT id, subject_label, subject_kind, subject_id, qty FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE
       AND showcased = FALSE
       AND reserved_by_job_id IS NULL
       AND reserved_by_virus_id IS NULL
       AND infection_active = FALSE
       AND NOT EXISTS (
         SELECT 1 FROM market_listings ml
         WHERE ml.packet_id = data_packets.id
           AND ml.status = 'active'
           AND ml.expires_at > now()
       )
     ORDER BY obtained_at DESC`,
    [accountId],
  );
  const { rows: infectedData } = await pool.query<{
    subject_label: string;
    qty: number;
  }>(
    `SELECT subject_label, qty FROM data_packets
     WHERE owner_account_id = $1
       AND infection_active = TRUE
       AND infection_camouflager_account_id = $1
     ORDER BY obtained_at DESC`,
    [accountId],
  );
  const { rows: infectedCards } = await pool.query<{
    card_id: string;
    qty: number;
  }>(
    `SELECT card_id, qty FROM infected_card_groups
     WHERE account_id = $1
     ORDER BY created_at DESC`,
    [accountId],
  );
  const craftData = await listUsableScamQtyBySubject(accountId);
  const cardLocks = await loadLockKeys(accountId, "card");
  const dataLocks = await loadLockKeys(accountId, "data");

  return {
    installed,
    money: Number(moneyRows[0]?.money ?? 0),
    dataHeld: Number(moneyRows[0]?.memory_used ?? 0),
    createDataCost: VIRUS_CREATE_DATA_COST,
    craftData,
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
    cards: cards
      .filter((c) => !cardLocks.has(c.card_id))
      .map((c) => ({
        cardId: c.card_id,
        name: cardName(c.card_id) ?? c.card_id,
        availableQty: Math.max(
          0,
          c.qty - c.listed_qty - (infectedCardQty.get(c.card_id) ?? 0),
        ),
      }))
      .filter((c) => c.availableQty > 0),
    packs: (
      await (await import("./inventoryItems.js")).loadPackViews(accountId)
    )
      .filter((pack) => !pack.listed && !pack.locked && !pack.infected)
      .map((pack) => ({ id: pack.id, name: pack.name })),
    components: (
      await (await import("./inventoryItems.js")).loadComponentViews(accountId)
    )
      .filter((item) => !item.listed && !item.locked && !item.infected)
      .map((item) => ({ id: item.id, name: item.name })),
    specials: (
      await (await import("./specialItems.js")).loadSpecialViews(accountId)
    )
      .filter((item) => !item.listed && !item.locked && !item.infected)
      .map((item) => ({ id: item.id, name: item.name })),
    packets: packets
      .filter(
        (p) =>
          !dataLocks.has(
            dataGroupLockKey({
              subjectKind: p.subject_kind,
              subjectId: p.subject_id,
            }),
          ),
      )
      .map((p) => ({
        id: p.id,
        subjectLabel: p.subject_label,
        qty: p.qty,
      })),
    infectedObjects: [
      ...infectedData.map((row) => ({
        kind: "data" as const,
        label: row.subject_label,
        qty: row.qty,
      })),
      ...infectedCards.map((row) => ({
        kind: "card" as const,
        label: cardName(row.card_id) ?? row.card_id,
        qty: row.qty,
      })),
      ...(
        await (await import("./inventoryItems.js")).loadPackViews(accountId)
      )
        .filter((pack) => pack.infected)
        .map((pack) => ({
          kind: "pack" as const,
          label: pack.name,
          qty: 1,
        })),
      ...(
        await (await import("./inventoryItems.js")).loadComponentViews(
          accountId,
        )
      )
        .filter((item) => item.infected)
        .map((item) => ({
          kind: "component" as const,
          label: item.name,
          qty: 1,
        })),
    ],
    accountantDiscount,
    gameDayUtc: clock.gameDayUtc,
  };
}

export async function startVirusCraft(
  accountId: string,
  virusType: string,
  dataChoice: VirusCraftDataChoice[],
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
    await consumeCreateData(client, accountId, dataChoice);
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
  cardQty: number,
  packId: string | null = null,
  componentId: string | null = null,
  specialId: string | null = null,
): Promise<void> {
  if (disguiseKind === "special") {
    if (!specialId) {
      throw httpError("Pick a special item you own to camouflage", 400);
    }
    const { takeHeldSpecial } = await import("./specialItems.js");
    await takeHeldSpecial(client, accountId, specialId);
    await client.query(
      `UPDATE inventory_specials
       SET status = 'camouflaging', reserved_virus_id = $2
       WHERE id = $1`,
      [specialId, virusId],
    );
    await client.query(
      `UPDATE viruses
       SET disguise_kind = 'special',
           disguise_special_id = $2,
           disguise_card_id = NULL,
           disguise_pack_id = NULL,
           disguise_component_id = NULL,
           disguise_data_qty = 0,
           updated_at = now()
       WHERE id = $1`,
      [virusId, specialId],
    );
    return;
  }
  if (disguiseKind === "pack") {
    if (!packId) throw httpError("Pick a pack you own to camouflage", 400);
    const { takeHeldPack } = await import("./inventoryItems.js");
    await takeHeldPack(client, accountId, packId);
    await client.query(
      `UPDATE inventory_packs
       SET status = 'camouflaging', reserved_virus_id = $2
       WHERE id = $1`,
      [packId, virusId],
    );
    await client.query(
      `UPDATE viruses
       SET disguise_kind = 'pack',
           disguise_pack_id = $2,
           disguise_card_id = NULL,
           disguise_component_id = NULL,
           disguise_data_qty = 0,
           updated_at = now()
       WHERE id = $1`,
      [virusId, packId],
    );
    return;
  }
  if (disguiseKind === "component") {
    if (!componentId) {
      throw httpError("Pick a component you own to camouflage", 400);
    }
    const { takeHeldComponent } = await import("./inventoryItems.js");
    await takeHeldComponent(client, accountId, componentId);
    await client.query(
      `UPDATE inventory_components
       SET status = 'camouflaging', reserved_virus_id = $2
       WHERE id = $1`,
      [componentId, virusId],
    );
    await client.query(
      `UPDATE viruses
       SET disguise_kind = 'component',
           disguise_component_id = $2,
           disguise_card_id = NULL,
           disguise_pack_id = NULL,
           disguise_data_qty = 0,
           updated_at = now()
       WHERE id = $1`,
      [virusId, componentId],
    );
    return;
  }
  const wantsCard =
    disguiseKind === "card" || disguiseKind === "card_and_data";
  const wantsData =
    disguiseKind === "data" || disguiseKind === "card_and_data";
  if (wantsCard) {
    if (!cardId || !isKnownAmarketCard(cardId)) {
      throw httpError("Pick a card you own to camouflage as a card", 400);
    }
    const wantCards = Math.max(1, Math.floor(cardQty));
    await assertCardUnlocked(accountId, cardId, client);
    const { rows } = await client.query<{ qty: number; listed_qty: number }>(
      `SELECT qty, listed_qty FROM amarket_holdings
       WHERE account_id = $1 AND card_id = $2 FOR UPDATE`,
      [accountId, cardId],
    );
    const available = await cleanCardAvailable(
      client,
      accountId,
      cardId,
      rows[0]?.qty ?? 0,
      rows[0]?.listed_qty ?? 0,
    );
    if (available < wantCards) {
      throw httpError("You do not have that card free", 400);
    }
    await client.query(
      `UPDATE amarket_holdings
       SET listed_qty = listed_qty + $3
       WHERE account_id = $1 AND card_id = $2`,
      [accountId, cardId, wantCards],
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
      owner_account_id: string;
      infection_active: boolean;
      infection_camouflager_account_id: string | null;
    }>(
      `SELECT id, qty, subject_kind, subject_id, subject_label,
              owner_account_id, infection_active, infection_camouflager_account_id
       FROM data_packets
       WHERE id = $1 AND owner_account_id = $2
         AND still_occupies_memory = TRUE
         AND showcased = FALSE
         AND reserved_by_job_id IS NULL
         AND reserved_by_virus_id IS NULL
       FOR UPDATE`,
      [packetId, accountId],
    );
    const packet = rows[0];
    if (!packet || packet.qty < dataQty) {
      throw httpError("Not enough free data on that packet", 400);
    }
    if (packet.infection_active) {
      throw httpError("Not enough free data on that packet", 400);
    }
    const { rows: listedData } = await client.query(
      `SELECT 1 FROM market_listings
       WHERE packet_id = $1 AND status = 'active' AND expires_at > now()`,
      [packet.id],
    );
    if (listedData.length > 0) {
      throw httpError(
        "This data is for sale on BigBlackMarket. Cancel the listing to camouflage it.",
        400,
      );
    }
    await assertPacketUnlocked(accountId, packet, client);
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
      disguiseKind === "card" ? Math.max(1, Math.floor(cardQty)) : qty,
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
    const reservedCards =
      row.disguise_kind === "card"
        ? Math.max(1, row.disguise_data_qty || 1)
        : 1;
    await client.query(
      `UPDATE amarket_holdings
       SET listed_qty = GREATEST(0, listed_qty - $3)
       WHERE account_id = $1 AND card_id = $2`,
      [row.owner_account_id, row.disguise_card_id, reservedCards],
    );
  }
  await client.query(
    `UPDATE data_packets
     SET reserved_by_virus_id = NULL
     WHERE reserved_by_virus_id = $1`,
    [row.id],
  );
  await client.query(
    `UPDATE inventory_packs
     SET status = 'held', reserved_virus_id = NULL
     WHERE reserved_virus_id = $1`,
    [row.id],
  );
  await client.query(
    `UPDATE inventory_components
     SET status = 'held', reserved_virus_id = NULL
     WHERE reserved_virus_id = $1`,
    [row.id],
  );
  await client.query(
    `UPDATE inventory_specials
     SET status = 'held', reserved_virus_id = NULL
     WHERE reserved_virus_id = $1`,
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
    cardQty?: number;
    packId?: string | null;
    componentId?: string | null;
    specialId?: string | null;
  },
): Promise<VirusStatusResponse> {
  if (
    opts.disguiseKind !== "data" &&
    opts.disguiseKind !== "pack" &&
    opts.disguiseKind !== "component" &&
    opts.disguiseKind !== "special" &&
    opts.cardQty !== undefined &&
    opts.cardQty !== 1
  ) {
    throw httpError(
      "Choose only one card to camouflage a virus",
      400,
      "CAMOUFLAGE_SINGLE_CARD",
    );
  }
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
    await assertVirusUnlocked(accountId, row.id, client);
    if (opts.disguiseKind === "card_and_data") {
      throw httpError("Camouflage as data or as cards, not both", 400);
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
      Math.max(1, Math.floor(opts.cardQty ?? 1)),
      opts.packId ?? null,
      opts.componentId ?? null,
      opts.specialId ?? null,
    );
    const ends = new Date(Date.now() + VIRUS_CAMOUFLAGE_MS);
    await client.query(
      `UPDATE viruses
       SET status = 'camouflaging',
           camouflage_started_at = now(),
           camouflage_ends_at = $2,
           camouflage_object_rule = TRUE,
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
  _accountId: string,
  _virusId: string,
  _price: number,
): Promise<void> {
  throw httpError("List viruses on BigBlackMarket", 400);
}

export async function listVirusOnMarket(
  accountId: string,
  virusId: string,
  price: number,
): Promise<void> {
  if (!(await isAppInstalled(accountId, "bigblackmarket"))) {
    throw httpError(
      "BigBlackMarket is not installed. Buy it from Store",
      403,
    );
  }
  await assertAccountNotPoliceLocked(accountId);
  if (!isValidMarketListingPrice(price)) {
    throw httpError(
      `Price must be a whole number of ${MARKET_LISTING_MIN_PRICE} or more`,
      400,
    );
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
  if (row.status !== "ready" || row.camouflaged_at != null) {
    throw httpError(
      "List a ready virus that is not camouflaged",
      400,
    );
  }
  await assertVirusUnlocked(accountId, row.id);
  const expires = new Date(Date.now() + MARKET_LISTING_TTL_DAYS * 86_400_000);
  await pool.query(
    `UPDATE viruses
     SET status = 'listed_market',
         listing_price = $2,
         listing_expires_at = $3,
         updated_at = now()
     WHERE id = $1
       AND status = 'ready'
       AND camouflaged_at IS NULL`,
    [virusId, price, expires.toISOString()],
  );
}

export async function cancelVirusListing(
  accountId: string,
  virusId: string,
): Promise<void> {
  // A single conditional update lets only cancellation or purchase succeed.
  const { rowCount } = await pool.query(
    `UPDATE viruses
     SET status = CASE
           WHEN camouflaged_at IS NOT NULL THEN 'camouflaged'
           ELSE 'ready'
         END,
         listing_price = NULL,
         listing_expires_at = NULL,
         updated_at = now()
     WHERE id = $1
       AND owner_account_id = $2
       AND status = 'listed_market'`,
    [virusId, accountId],
  );
  if (!rowCount) {
    throw httpError("Listing not found", 404);
  }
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
  if (virus.disguise_pack_id) {
    await client.query(
      `UPDATE inventory_packs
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
      [virus.disguise_pack_id, buyerId],
    );
  }
  if (virus.disguise_component_id) {
    await client.query(
      `UPDATE inventory_components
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
      [virus.disguise_component_id, buyerId],
    );
  }
  if (virus.disguise_special_id) {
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
      [virus.disguise_special_id, buyerId],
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
    if (!row || row.status !== "listed_market") {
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
    if (row.camouflaged_at != null) {
      await client.query("ROLLBACK");
      return false;
    }
    await assertVirusUnlocked(row.owner_account_id, row.id, client);
    if (!(await isAppInstalled(buyerId, "bigblackmarket"))) {
      throw httpError(
        "BigBlackMarket is not installed. Buy it from Store",
        403,
      );
    }
    const price = Number(row.listing_price ?? 0);
    const { bigBlackMarketBuyerTotal, bigBlackMarketSellerPayout } =
      await import("@h4ck/shared");
    const buyerTotal = bigBlackMarketBuyerTotal(price);
    const sellerPayout = bigBlackMarketSellerPayout(price);
    // Lock both players in a stable order so crossed purchases cannot deadlock.
    for (const playerId of [buyerId, row.owner_account_id].sort()) {
      await client.query(
        `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
        [playerId],
      );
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
      "market_buy",
      "Bought from player",
    );
    if (sellerPayout > 0) {
      await applyMoneyDelta(
        client,
        row.owner_account_id,
        sellerPayout,
        "market_sale",
        "Sold to player",
      );
    }
    const camouflaged = row.camouflaged_at != null;
    if (camouflaged) {
      await transferDisguiseToBuyer(client, row, buyerId);
      if (row.disguise_card_id) {
        await settleCompletedAmarketSeries(client, buyerId);
      }
      await tryInfectFromCamouflagedVirus(client, {
        virusId: row.id,
        creatorAccountId: row.creator_account_id,
        infectorAccountId: row.owner_account_id,
        victimAccountId: buyerId,
        virusType: row.virus_type,
      });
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
      await clearVirusLock(row.id, client);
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
      await clearVirusLock(row.id, client);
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
     WHERE v.status = 'listed_market'
       AND v.listing_expires_at > now()
       AND v.camouflaged_at IS NULL`,
  );
  return rows.map((row) => {
    const mine = row.owner_account_id === viewerId;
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

export async function listMarketVirusListings(_viewerId: string): Promise<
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
  return [];
}

export type { VirusRow };

