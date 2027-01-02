/**
 * Mail: write, send money, data, cards, and viruses.
 * Attachments stay on the mail until the recipient downloads them.
 */
import {
  AMARKET_CARDS_BY_ID,
  amarketCardLookup,
  MAIL_BODY_MAX,
  MAIL_TITLE_MAX,
  VIRUS_TYPE_NAMES,
  dataGroupLockKey,
  sanitizePlayerText,
  type MailAttachmentView,
  type MailMessageView,
  type MailStatusResponse,
  type TargetKind,
  type VirusItemView,
  type VirusTypeId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import {
  onMissionTrade,
  prepareMissionTrade,
  type MissionTrade,
} from "../missions/service.js";
import { createNotification } from "../notifications/service.js";
import { settleCompletedAmarketSeries } from "./amarket.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyLessThan } from "./moneySafe.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";
import {
  completeDueVirusWork,
  transferDisguiseToBuyer,
  type VirusRow,
} from "./virus.js";
import {
  cleanCardAvailable,
  infectRecipientFromObject,
  packetInfection,
  stampFromCardGroup,
  takeInfectedCardGroup,
  type InfectionStamp,
} from "./infectedObjects.js";
import { tryInfectFromCamouflagedVirus } from "./virusEffects.js";
import {
  markMailMissionCardSent,
  markMailMissionInstalled,
  maybeCompleteMailMission,
  offerMailMissionIfReady,
  readMailMission,
} from "../gambero/mailMission.js";
import {
  assertCardUnlocked,
  assertPacketUnlocked,
  assertVirusUnlocked,
  itemLockedError,
  loadLockKeys,
  packetLockKey,
} from "./itemLock.js";

interface MailRow {
  id: string;
  from_account_id: string;
  to_account_id: string;
  from_nick: string | null;
  to_nick: string | null;
  title: string;
  body: string;
  money_amount: string;
  data_qty: number;
  data_subject_kind: string | null;
  data_subject_id: string | null;
  data_subject_label: string | null;
  card_id: string | null;
  card_qty: number;
  pack_id: string | null;
  component_id: string | null;
  special_id: string | null;
  infection_active: boolean;
  infection_virus_id: string | null;
  infection_creator_account_id: string | null;
  infection_camouflager_account_id: string | null;
  infection_virus_type: string | null;
  additional_infection: InfectionStamp | null;
  virus_id: string | null;
  virus_camouflaged: boolean;
  virus_type: VirusTypeId | null;
  disguise_card_id: string | null;
  disguise_data_qty: number | null;
  disguise_subject_label: string | null;
  created_at: Date;
  read_at: Date | null;
  attachments_downloaded_at: Date | null;
}

const EMPTY_ATTACHMENT: MailAttachmentView = {
  money: 0,
  dataQty: 0,
  dataLabel: null,
  cardId: null,
  cardName: null,
  cardQty: 0,
  packId: null,
  packName: null,
  componentId: null,
  componentName: null,
  specialId: null,
  specialName: null,
  virusId: null,
  virusName: null,
  virusVisible: false,
};

function httpError(message: string, statusCode: number, code?: string) {
  return Object.assign(new Error(message), { statusCode, code });
}

async function requireMail(accountId: string): Promise<void> {
  if (!(await isAppInstalled(accountId, "mail"))) {
    throw httpError("Mail is not installed. Get it from Store", 403);
  }
}

async function nickOf(accountId: string): Promise<string> {
  const { rows } = await pool.query<{ nick: string }>(
    `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.nick ?? "Unknown";
}

function virusView(row: VirusRow, viewerId: string): VirusItemView {
  const youAreCreator = row.creator_account_id === viewerId;
  const isOwner = row.owner_account_id === viewerId;
  return {
    id: row.id,
    virusType: row.virus_type,
    name: VIRUS_TYPE_NAMES[row.virus_type],
    status: row.status,
    creatorAccountId: row.creator_account_id,
    ownerAccountId: row.owner_account_id,
    youAreCreator,
    camouflaged: row.camouflaged_at != null && isOwner,
    disguiseKind: isOwner ? row.disguise_kind : null,
    disguiseCardId: isOwner ? row.disguise_card_id : null,
    disguiseCardName: isOwner
      ? (amarketCardLookup(row.disguise_card_id ?? "")?.name ?? null)
      : null,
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

function mailHasAttachments(row: MailRow): boolean {
  return (
    Number(row.money_amount) > 0 ||
    row.data_qty > 0 ||
    Boolean(row.card_id) ||
    Boolean(row.pack_id) ||
    Boolean(row.component_id) ||
    Boolean(row.special_id) ||
    Boolean(row.virus_id)
  );
}

function attachmentFromRow(row: MailRow, viewerId: string): MailAttachmentView {
  const viewerIsRecipient = row.to_account_id === viewerId;
  const hideVirus = viewerIsRecipient && row.virus_camouflaged;
  const shownCardId =
    row.card_id ?? (hideVirus ? row.disguise_card_id : null);
  const shownDataQty =
    row.data_qty > 0
      ? row.data_qty
      : hideVirus
        ? Number(row.disguise_data_qty ?? 0)
        : 0;
  const shownDataLabel =
    row.data_subject_label ??
    (hideVirus ? row.disguise_subject_label : null);
  return {
    money: Number(row.money_amount),
    dataQty: shownDataQty,
    dataLabel: shownDataLabel,
    cardId: shownCardId,
    cardName: shownCardId
      ? (amarketCardLookup(shownCardId)?.name ?? shownCardId)
      : null,
    cardQty: shownCardId ? Math.max(1, row.card_qty || 1) : 0,
    packId: row.pack_id,
    packName: row.pack_id ? "Card pack" : null,
    componentId: row.component_id,
    componentName: row.component_id ? "Server component" : null,
    specialId: row.special_id,
    specialName: row.special_id ? "Special item" : null,
    virusId: hideVirus ? null : row.virus_id,
    virusName:
      hideVirus || !row.virus_type
        ? null
        : VIRUS_TYPE_NAMES[row.virus_type],
    virusVisible: Boolean(row.virus_id) && !hideVirus,
    ...(row.from_account_id === viewerId &&
    (row.infection_active || row.virus_camouflaged)
      ? { hasVirus: true }
      : {}),
  };
}

function toMailView(row: MailRow, viewerId: string): MailMessageView {
  const viewerIsRecipient = row.to_account_id === viewerId;
  const closedForRecipient = viewerIsRecipient && !row.read_at;
  const downloaded = row.attachments_downloaded_at != null;
  return {
    id: row.id,
    fromAccountId: row.from_account_id,
    fromNick: row.from_nick ?? "Unknown",
    toAccountId: row.to_account_id,
    toNick: row.to_nick ?? "Unknown",
    title: row.title,
    body: closedForRecipient ? "" : row.body,
    attachment: closedForRecipient
      ? EMPTY_ATTACHMENT
      : attachmentFromRow(row, viewerId),
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at ? row.read_at.toISOString() : null,
    attachmentsDownloadedAt: downloaded
      ? row.attachments_downloaded_at!.toISOString()
      : null,
    attachmentsPending:
      viewerIsRecipient && mailHasAttachments(row) && !downloaded,
    mine: row.from_account_id === viewerId,
  };
}

export async function getMailStatus(
  accountId: string,
): Promise<MailStatusResponse> {
  await completeDueVirusWork();
  await offerMailMissionIfReady(accountId);
  await markMailMissionInstalled(accountId);
  const installed = await isAppInstalled(accountId, "mail");
  const clock = getGlobalClock();
  const { rows: moneyRows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const mailSql = `
    SELECT m.*,
           pf.nick AS from_nick,
           pt.nick AS to_nick,
           v.virus_type,
           v.disguise_card_id,
           v.disguise_data_qty,
           v.disguise_subject_label
    FROM mail_messages m
    LEFT JOIN userfaces_profiles pf ON pf.account_id = m.from_account_id
    LEFT JOIN userfaces_profiles pt ON pt.account_id = m.to_account_id
    LEFT JOIN viruses v ON v.id = m.virus_id
  `;
  const { rows: inbox } = await pool.query<MailRow>(
    mailSql +
      ` WHERE m.to_account_id = $1 ORDER BY m.created_at DESC LIMIT 50`,
    [accountId],
  );
  const { rows: sent } = await pool.query<MailRow>(
    mailSql +
      ` WHERE m.from_account_id = $1 ORDER BY m.created_at DESC LIMIT 50`,
    [accountId],
  );
  const dataLocks = await loadLockKeys(accountId, "data");
  const cardLocks = await loadLockKeys(accountId, "card");
  const virusLocks = await loadLockKeys(accountId, "virus");
  const { rows: packets } = await pool.query<{
    subject_kind: TargetKind;
    subject_id: string;
    subject_label: string;
    qty: number;
  }>(
    `SELECT subject_kind, subject_id, MIN(subject_label) AS subject_label,
            SUM(qty)::int AS qty
     FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE
       AND showcased = FALSE
       AND reserved_by_job_id IS NULL
       AND reserved_by_virus_id IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM market_listings ml
         WHERE ml.packet_id = data_packets.id
           AND ml.status = 'active'
           AND ml.expires_at > now()
       )
       AND NOT (
         infection_active = TRUE
         AND infection_camouflager_account_id = $1
       )
     GROUP BY subject_kind, subject_id
     ORDER BY MIN(subject_label) ASC, subject_kind ASC, subject_id ASC`,
    [accountId],
  );
  const { rows: infectedPackets } = await pool.query<{
    id: string;
    subject_kind: TargetKind;
    subject_id: string;
    subject_label: string;
    qty: number;
  }>(
    `SELECT id, subject_kind, subject_id, subject_label, qty
     FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE
       AND showcased = FALSE
       AND reserved_by_job_id IS NULL
       AND reserved_by_virus_id IS NULL
       AND infection_active = TRUE
       AND infection_camouflager_account_id = $1
       AND NOT EXISTS (
         SELECT 1 FROM market_listings ml
         WHERE ml.packet_id = data_packets.id
           AND ml.status = 'active'
           AND ml.expires_at > now()
       )
     ORDER BY obtained_at ASC`,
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
  const { rows: infectedCardGroups } = await pool.query<{
    id: string;
    card_id: string;
    qty: number;
  }>(
    `SELECT id, card_id, qty FROM infected_card_groups
     WHERE account_id = $1
       AND listing_id IS NULL
     ORDER BY created_at ASC`,
    [accountId],
  );
  const infectedCardQty = new Map<string, number>();
  for (const group of infectedCardGroups) {
    infectedCardQty.set(
      group.card_id,
      (infectedCardQty.get(group.card_id) ?? 0) + group.qty,
    );
  }
  const { rows: viruses } = await pool.query<VirusRow>(
    `SELECT * FROM viruses
     WHERE owner_account_id = $1
       AND status IN ('ready', 'camouflaged')`,
    [accountId],
  );
  const mission = await readMailMission(accountId);
  const unreadCount = inbox.filter((m) => !m.read_at).length;
  return {
    installed,
    money: Number(moneyRows[0]?.money ?? 0),
    inbox: inbox.map((row) => toMailView(row, accountId)),
    sent: sent.map((row) => toMailView(row, accountId)),
    unreadCount,
    packets: [
      ...packets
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
          subjectKind: p.subject_kind,
          subjectId: p.subject_id,
          subjectLabel: p.subject_label,
          qty: p.qty,
        })),
      ...infectedPackets
        .filter(
          (p) =>
            !dataLocks.has(
              dataGroupLockKey({
                infected: true,
                packetId: p.id,
                subjectKind: p.subject_kind,
                subjectId: p.subject_id,
              }),
            ),
        )
        .map((p) => ({
          subjectKind: p.subject_kind,
          subjectId: p.subject_id,
          subjectLabel: `${p.subject_label} · Infected`,
          qty: p.qty,
          packetId: p.id,
          infected: true,
        })),
    ],
    cards: [
      ...cards.flatMap((c) => {
        if (cardLocks.has(c.card_id)) return [];
        const infected = infectedCardQty.get(c.card_id) ?? 0;
        const cleanQty = Math.max(0, c.qty - c.listed_qty - infected);
        if (cleanQty < 1) return [];
        return [
          {
            cardId: c.card_id,
            name: amarketCardLookup(c.card_id)?.name ?? c.card_id,
            availableQty: cleanQty,
          },
        ];
      }),
      ...infectedCardGroups
        .filter((group) => !cardLocks.has(group.card_id))
        .map((group) => ({
          cardId: group.card_id,
          name: `${amarketCardLookup(group.card_id)?.name ?? group.card_id} · Infected`,
          availableQty: group.qty,
          infected: true,
          groupId: group.id,
        })),
    ],
    viruses: viruses
      .filter((v) => !virusLocks.has(v.id))
      .map((v) => virusView(v, accountId)),
    packs: (await (await import("./inventoryItems.js")).loadPackViews(accountId))
      .filter((pack) => !pack.listed && !pack.locked)
      .map((pack) => ({
        id: pack.id,
        kind: pack.kind,
        name: pack.infected ? `${pack.name} · Infected` : pack.name,
        infected: pack.infected,
      })),
    components: (
      await (await import("./inventoryItems.js")).loadComponentViews(accountId)
    )
      .filter((item) => !item.listed && !item.locked)
      .map((item) => ({
        id: item.id,
        name: item.infected ? `${item.name} · Infected` : item.name,
        infected: item.infected,
      })),
    specials: (
      await (await import("./specialItems.js")).loadSpecialViews(accountId)
    )
      .filter((item) => !item.listed && !item.locked)
      .map((item) => ({
        id: item.id,
        name: item.infected ? `${item.name} · Infected` : item.name,
        infected: item.infected,
      })),
    gamberoMission: mission,
    gameDayUtc: clock.gameDayUtc,
  };
}

async function resolveRecipient(
  client: PoolClient,
  senderId: string,
  toNick: string,
): Promise<{ id: string; nick: string }> {
  const { rows } = await client.query<{
    id: string;
    nick: string;
    is_npc: boolean;
    anonymized_at: Date | null;
  }>(
    `SELECT a.id, p.nick, a.is_npc, a.anonymized_at
     FROM userfaces_profiles p
     JOIN accounts a ON a.id = p.account_id
     WHERE p.nick_lower = lower($1)`,
    [toNick.trim()],
  );
  const row = rows[0];
  if (!row || row.is_npc || row.anonymized_at) {
    throw httpError("Player not found", 404);
  }
  if (row.id === senderId) {
    throw httpError("You cannot mail yourself", 400);
  }
  return { id: row.id, nick: row.nick };
}

interface MailDataPacketRow {
  id: string;
  qty: number;
  subject_kind: string;
  subject_id: string;
  subject_label: string;
  infection_active: boolean;
  infection_virus_id: string | null;
  infection_creator_account_id: string | null;
  infection_camouflager_account_id: string | null;
  infection_virus_type: string | null;
}

async function consumeMailPackets(
  client: PoolClient,
  packets: MailDataPacketRow[],
  dataQty: number,
): Promise<void> {
  let remaining = dataQty;
  const ordered = [...packets].sort((a, b) => {
    const ai = a.infection_active ? 1 : 0;
    const bi = b.infection_active ? 1 : 0;
    return ai - bi;
  });
  for (const packet of ordered) {
    if (remaining <= 0) break;
    if (packet.infection_active && packet.qty !== remaining && packet.qty > remaining) {
      continue;
    }
    const take = packet.infection_active
      ? packet.qty
      : Math.min(packet.qty, remaining);
    if (packet.infection_active && take !== packet.qty) continue;
    if (packet.qty === take) {
      await client.query(`DELETE FROM data_packets WHERE id = $1`, [packet.id]);
    } else {
      await client.query(
        `UPDATE data_packets SET qty = qty - $2 WHERE id = $1`,
        [packet.id, take],
      );
    }
    remaining -= take;
  }
  if (remaining > 0) {
    throw httpError("Not enough free data", 400);
  }
}

async function takeMailDataFromSender(
  client: PoolClient,
  input: {
    fromAccountId: string;
    dataQty: number;
    packetId: string | null;
    dataSubjectKind: TargetKind | null;
    dataSubjectId: string | null;
  },
): Promise<{
  subjectKind: string;
  subjectId: string;
  subjectLabel: string;
  infection: InfectionStamp | null;
}> {
  let packets: MailDataPacketRow[];
  if (input.dataSubjectKind && input.dataSubjectId) {
    const { rows } = await client.query<MailDataPacketRow>(
      `SELECT id, qty, subject_kind, subject_id, subject_label,
              infection_active, infection_virus_id, infection_creator_account_id,
              infection_camouflager_account_id, infection_virus_type
       FROM data_packets
       WHERE owner_account_id = $1
         AND subject_kind = $2
         AND subject_id = $3
         AND still_occupies_memory = TRUE
         AND showcased = FALSE
         AND reserved_by_job_id IS NULL
         AND reserved_by_virus_id IS NULL
       ORDER BY obtained_at ASC, id ASC
       FOR UPDATE`,
      [input.fromAccountId, input.dataSubjectKind, input.dataSubjectId],
    );
    packets = rows;
  } else if (input.packetId) {
    const { rows } = await client.query<MailDataPacketRow>(
      `SELECT id, qty, subject_kind, subject_id, subject_label,
              infection_active, infection_virus_id, infection_creator_account_id,
              infection_camouflager_account_id, infection_virus_type
       FROM data_packets
       WHERE id = $1 AND owner_account_id = $2
         AND still_occupies_memory = TRUE
         AND showcased = FALSE
         AND reserved_by_job_id IS NULL
         AND reserved_by_virus_id IS NULL
       FOR UPDATE`,
      [input.packetId, input.fromAccountId],
    );
    packets = rows;
  } else {
    packets = [];
  }
  // Check listings after locking the packets, so a concurrent listing is visible.
  if (packets.length > 0) {
    const { rows: listed } = await client.query<{ packet_id: string }>(
      `SELECT packet_id FROM market_listings
       WHERE packet_id = ANY($1::uuid[])
         AND status = 'active'
         AND expires_at > now()`,
      [packets.map((packet) => packet.id)],
    );
    const listedIds = new Set(listed.map((row) => row.packet_id));
    if (input.packetId && listedIds.has(input.packetId)) {
      throw httpError(
        "Data is listed on BigBlackMarket. Cancel listing first",
        409,
        "PACKET_LISTED",
      );
    }
    packets = packets.filter((packet) => !listedIds.has(packet.id));
  }
  const dataLocks = await loadLockKeys(input.fromAccountId, "data", client);
  const unlockedPackets = packets.filter((packet) => {
    const key = packetLockKey({
      id: packet.id,
      owner_account_id: input.fromAccountId,
      subject_kind: packet.subject_kind,
      subject_id: packet.subject_id,
      infection_active: packet.infection_active,
      infection_camouflager_account_id: packet.infection_camouflager_account_id,
    });
    return !dataLocks.has(key);
  });
  const chooseMailPackets = (pool: MailDataPacketRow[]) =>
    input.packetId
      ? pool.filter((packet) => packet.id === input.packetId)
      : pool.filter((packet) => !packet.infection_active);
  const chosen = chooseMailPackets(unlockedPackets);
  const first = chosen[0];
  const available = chosen.reduce((sum, packet) => sum + packet.qty, 0);
  if (!first || available < input.dataQty) {
    const withLocked = chooseMailPackets(packets);
    const withLockedQty = withLocked.reduce((sum, packet) => sum + packet.qty, 0);
    if (withLocked[0] && withLockedQty >= input.dataQty) {
      throw itemLockedError();
    }
    throw httpError("Not enough free data", 400);
  }
  for (const packet of chosen) {
    await assertPacketUnlocked(
      input.fromAccountId,
      {
        id: packet.id,
        owner_account_id: input.fromAccountId,
        subject_kind: packet.subject_kind,
        subject_id: packet.subject_id,
        infection_active: packet.infection_active,
        infection_camouflager_account_id: packet.infection_camouflager_account_id,
      },
      client,
    );
  }
  if (first.infection_active && input.dataQty !== first.qty) {
    throw httpError(
      "An infected data group moves whole. Choose that full quantity.",
      400,
    );
  }
  await consumeMailPackets(client, chosen, input.dataQty);
  await client.query(
    `UPDATE player_state SET memory_used = GREATEST(0, memory_used - $2), updated_at = now()
     WHERE account_id = $1`,
    [input.fromAccountId, input.dataQty],
  );
  return {
    subjectKind: first.subject_kind,
    subjectId: first.subject_id,
    subjectLabel: first.subject_label,
    infection: packetInfection(first),
  };
}

async function recipientFreeDisk(
  client: PoolClient,
  accountId: string,
): Promise<number> {
  const { rows } = await client.query<{
    memory_cap: number;
    memory_used: number;
  }>(
    `SELECT memory_cap, memory_used FROM player_state
     WHERE account_id = $1 FOR UPDATE`,
    [accountId],
  );
  return (rows[0]?.memory_cap ?? 0) - (rows[0]?.memory_used ?? 0);
}

export async function sendMail(
  accountId: string,
  input: {
    toNick: string;
    title?: string;
    body?: string;
    money?: number;
    packetId?: string | null;
    dataSubjectKind?: TargetKind | null;
    dataSubjectId?: string | null;
    dataQty?: number;
    cardId?: string | null;
    cardQty?: number;
    infectedCardId?: string | null;
    virusId?: string | null;
    packId?: string | null;
    componentId?: string | null;
    specialId?: string | null;
  },
): Promise<MailStatusResponse> {
  await requireMail(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await completeDueVirusWork();
  const title = sanitizePlayerText(input.title ?? "", MAIL_TITLE_MAX);
  const body = sanitizePlayerText(input.body ?? "", MAIL_BODY_MAX);
  const money = Math.max(0, Math.floor(input.money ?? 0));
  const dataQty = Math.max(0, Math.floor(input.dataQty ?? 0));
  if (!title) {
    throw httpError("Write a title", 400);
  }
  const trades: MissionTrade[] = [];
  if (dataQty > 0) trades.push({ kind: "mail_data", qty: dataQty });
  if (input.cardId) trades.push({ kind: "mail_card", qty: 1 });
  await prepareMissionTrade(accountId, trades);
  let sentDataQty = 0;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const recipient = await resolveRecipient(client, accountId, input.toNick);
    if (money > 0) {
      const { rows } = await client.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
        [accountId],
      );
      if (moneyLessThan(rows[0]?.money ?? "0", money)) {
        throw httpError("Not enough money", 400);
      }
      await applyMoneyDelta(
        client,
        accountId,
        -money,
        "mail_send",
        `Mail to ${recipient.nick}`,
      );
    }

    let dataLabel: string | null = null;
    let dataKind: string | null = null;
    let dataSubjectId: string | null = null;
    let mailInfection: InfectionStamp | null = null;
    let additionalInfection: InfectionStamp | null = null;
    let cardQty = 0;
    if (
      dataQty > 0 &&
      ((input.dataSubjectKind && input.dataSubjectId) || input.packetId)
    ) {
      const taken = await takeMailDataFromSender(client, {
        fromAccountId: accountId,
        dataQty,
        packetId: input.packetId ?? null,
        dataSubjectKind: input.dataSubjectKind ?? null,
        dataSubjectId: input.dataSubjectId ?? null,
      });
      sentDataQty = dataQty;
      dataLabel = taken.subjectLabel;
      dataKind = taken.subjectKind;
      dataSubjectId = taken.subjectId;
      mailInfection = taken.infection;
    }

    if (input.infectedCardId && !input.cardId) {
      throw httpError("Choose the card to send", 400);
    }
    if (input.cardId) {
      if (!amarketCardLookup(input.cardId)) {
        throw httpError("Unknown card", 400);
      }
      await assertCardUnlocked(accountId, input.cardId, client);
      const { rows } = await client.query<{ qty: number; listed_qty: number }>(
        `SELECT qty, listed_qty FROM amarket_holdings
         WHERE account_id = $1 AND card_id = $2 FOR UPDATE`,
        [accountId, input.cardId],
      );
      const holdingQty = rows[0]?.qty ?? 0;
      const listedQty = rows[0]?.listed_qty ?? 0;
      const wantCards = Math.max(1, Math.floor(input.cardQty ?? 1));
      if (input.infectedCardId) {
        const group = await takeInfectedCardGroup(
          client,
          accountId,
          input.cardId,
          wantCards,
          input.infectedCardId,
        );
        cardQty = group.qty;
        if (mailInfection) {
          additionalInfection = stampFromCardGroup(group);
        } else {
          mailInfection = stampFromCardGroup(group);
        }
      } else {
        const clean = await cleanCardAvailable(
          client,
          accountId,
          input.cardId,
          holdingQty,
          listedQty,
        );
        if (clean < wantCards) {
          throw httpError("Not enough clean cards available", 400);
        }
        cardQty = wantCards;
      }
      if (holdingQty - listedQty < cardQty) {
        throw httpError("You do not have that card free", 400);
      }
      await client.query(
        `UPDATE amarket_holdings SET qty = qty - $3
         WHERE account_id = $1 AND card_id = $2`,
        [accountId, input.cardId, cardQty],
      );
      await markMailMissionCardSent(client, accountId);
    }

    const { takeHeldPack, takeHeldComponent } = await import(
      "./inventoryItems.js"
    );
    if (input.packId) {
      const pack = await takeHeldPack(client, accountId, input.packId);
      await client.query(
        `UPDATE inventory_packs SET status = 'in_mail' WHERE id = $1`,
        [pack.id],
      );
    }
    if (input.componentId) {
      const component = await takeHeldComponent(
        client,
        accountId,
        input.componentId,
      );
      await client.query(
        `UPDATE inventory_components SET status = 'in_mail' WHERE id = $1`,
        [component.id],
      );
    }
    if (input.specialId) {
      const { takeHeldSpecial } = await import("./specialItems.js");
      const special = await takeHeldSpecial(client, accountId, input.specialId);
      await client.query(
        `UPDATE inventory_specials SET status = 'in_mail' WHERE id = $1`,
        [special.id],
      );
    }

    let virusCamouflaged = false;
    if (input.virusId) {
      const { rows } = await client.query<VirusRow>(
        `SELECT * FROM viruses WHERE id = $1 FOR UPDATE`,
        [input.virusId],
      );
      const virus = rows[0];
      if (!virus || virus.owner_account_id !== accountId) {
        throw httpError("Virus not found", 404);
      }
      if (virus.status !== "ready" && virus.status !== "camouflaged") {
        throw httpError("This virus cannot be mailed now", 400);
      }
      await assertVirusUnlocked(accountId, virus.id, client);
      virusCamouflaged = virus.status === "camouflaged";
      await client.query(
        `UPDATE viruses
         SET status = 'in_mail', updated_at = now()
         WHERE id = $1`,
        [virus.id],
      );
    }

    if (
      !body &&
      money <= 0 &&
      dataQty <= 0 &&
      !input.cardId &&
      !input.packId &&
      !input.componentId &&
      !input.specialId &&
      !input.virusId
    ) {
      throw httpError("Write a message or attach something", 400);
    }

    await client.query(
      `INSERT INTO mail_messages (
         from_account_id, to_account_id, title, body, money_amount,
         data_qty, data_subject_kind, data_subject_id, data_subject_label,
         card_id, card_qty, virus_id, virus_camouflaged,
         infection_active, infection_virus_id, infection_creator_account_id,
         infection_camouflager_account_id, infection_virus_type,
         additional_infection, pack_id, component_id, special_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
      [
        accountId,
        recipient.id,
        title,
        body,
        money,
        dataQty,
        dataKind,
        dataSubjectId,
        dataLabel,
        input.cardId ?? null,
        cardQty,
        input.virusId ?? null,
        virusCamouflaged,
        Boolean(mailInfection),
        mailInfection?.virusId ?? null,
        mailInfection?.creatorAccountId ?? null,
        mailInfection?.camouflagerAccountId ?? null,
        mailInfection?.virusType ?? null,
        additionalInfection ? JSON.stringify(additionalInfection) : null,
        input.packId ?? null,
        input.componentId ?? null,
        input.specialId ?? null,
      ],
    );

    const fromNick = await nickOf(accountId);
    const preview = virusCamouflaged
      ? body || "You received a package."
      : body || "You have new mail.";
    await createNotification(
      recipient.id,
      {
        kind: "mail_message",
        title: `Mail from ${fromNick}`,
        body: preview,
        href: { app: "mail" },
      },
      client,
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  await onMissionTrade(accountId, [
    { kind: "mail_data", qty: sentDataQty },
    { kind: "mail_card", qty: input.cardId ? 1 : 0 },
  ]);
  await maybeCompleteMailMission(accountId);
  return getMailStatus(accountId);
}

export async function markMailRead(
  accountId: string,
  messageId: string,
): Promise<MailStatusResponse> {
  await pool.query(
    `UPDATE mail_messages
     SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND to_account_id = $2`,
    [messageId, accountId],
  );
  return getMailStatus(accountId);
}

export async function downloadMailAttachments(
  accountId: string,
  messageId: string,
): Promise<MailStatusResponse> {
  await requireMail(accountId);
  await completeDueVirusWork();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<MailRow>(
      `SELECT m.*,
              NULL::text AS from_nick,
              NULL::text AS to_nick,
              v.virus_type,
              v.disguise_card_id,
              v.disguise_data_qty,
              v.disguise_subject_label
       FROM mail_messages m
       LEFT JOIN viruses v ON v.id = m.virus_id
       WHERE m.id = $1 AND m.to_account_id = $2
       FOR UPDATE OF m`,
      [messageId, accountId],
    );
    const mail = rows[0];
    if (!mail) {
      throw httpError("Mail not found", 404);
    }
    if (!mail.read_at) {
      throw httpError("Open the mail first", 400);
    }
    if (mail.attachments_downloaded_at) {
      await client.query("COMMIT");
      return getMailStatus(accountId);
    }
    if (!mailHasAttachments(mail)) {
      await client.query(
        `UPDATE mail_messages
         SET attachments_downloaded_at = now()
         WHERE id = $1`,
        [mail.id],
      );
      await client.query("COMMIT");
      return getMailStatus(accountId);
    }

    let virus: VirusRow | null = null;
    if (mail.virus_id) {
      const { rows: virusRows } = await client.query<VirusRow>(
        `SELECT * FROM viruses WHERE id = $1 FOR UPDATE`,
        [mail.virus_id],
      );
      virus = virusRows[0] ?? null;
      if (!virus) {
        throw httpError("Virus not found", 404);
      }
    }

    const disguiseDataQty =
      mail.virus_camouflaged && virus ? virus.disguise_data_qty : 0;
    const neededDisk = mail.data_qty + disguiseDataQty;
    if (neededDisk > 0) {
      const free = await recipientFreeDisk(client, accountId);
      if (free < neededDisk) {
        throw httpError("Recipient Disk is full", 400);
      }
    }
    const money = Number(mail.money_amount);
    if (money > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        money,
        "mail_receive",
        `Mail from ${await nickOf(mail.from_account_id)}`,
      );
    }

    if (mail.data_qty > 0 && mail.data_subject_kind && mail.data_subject_id) {
      await client.query(
        `INSERT INTO data_packets (
           owner_account_id, subject_kind, subject_id, subject_label,
           qty, source, usable_for_scam_sale, still_occupies_memory
         ) VALUES ($1, $2, $3, $4, $5, 'mail', TRUE, TRUE)`,
        [
          accountId,
          mail.data_subject_kind,
          mail.data_subject_id,
          mail.data_subject_label,
          mail.data_qty,
        ],
      );
      await client.query(
        `UPDATE player_state SET memory_used = memory_used + $2, updated_at = now()
         WHERE account_id = $1`,
        [accountId, mail.data_qty],
      );
    }

    if (mail.pack_id || mail.component_id || mail.special_id) {
      const { deliverObjectTo } = await import("./inventoryItems.js");
      if (mail.pack_id) {
        const stamp = await deliverObjectTo(
          client,
          "pack",
          mail.pack_id,
          accountId,
        );
        if (stamp) await infectRecipientFromObject(client, accountId, stamp);
      }
      if (mail.component_id) {
        const stamp = await deliverObjectTo(
          client,
          "component",
          mail.component_id,
          accountId,
        );
        if (stamp) await infectRecipientFromObject(client, accountId, stamp);
      }
      if (mail.special_id) {
        const { deliverSpecialTo } = await import("./specialItems.js");
        const stamp = await deliverSpecialTo(
          client,
          mail.special_id,
          accountId,
        );
        if (stamp) await infectRecipientFromObject(client, accountId, stamp);
      }
    }

    let receivedCard = false;
    if (mail.card_id) {
      const grantQty = Math.max(1, mail.card_qty || 1);
      await client.query(
        `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
         VALUES ($1, $2, $3, 0)
         ON CONFLICT (account_id, card_id)
         DO UPDATE SET qty = amarket_holdings.qty + $3`,
        [accountId, mail.card_id, grantQty],
      );
      receivedCard = true;
    }

    if (mail.infection_active) {
      if (
        !mail.infection_creator_account_id ||
        !mail.infection_virus_type
      ) {
        throw httpError("This mail cannot be delivered", 400);
      }
      await infectRecipientFromObject(
        client,
        accountId,
        {
          virusId: mail.infection_virus_id,
          creatorAccountId: mail.infection_creator_account_id,
          camouflagerAccountId:
            mail.infection_camouflager_account_id ??
            mail.infection_creator_account_id,
          virusType: mail.infection_virus_type as VirusTypeId,
        },
      );
    }

    if (mail.additional_infection) {
      await infectRecipientFromObject(
        client,
        accountId,
        mail.additional_infection,
      );
    }

    if (virus) {
      if (mail.virus_camouflaged) {
        await transferDisguiseToBuyer(client, virus, accountId);
        if (virus.disguise_card_id) receivedCard = true;
        await tryInfectFromCamouflagedVirus(client, {
          virusId: virus.id,
          creatorAccountId: virus.creator_account_id,
          infectorAccountId: virus.owner_account_id,
          victimAccountId: accountId,
          virusType: virus.virus_type,
        });
        await client.query(
          `UPDATE viruses
           SET status = 'consumed', owner_account_id = $2, updated_at = now()
           WHERE id = $1`,
          [virus.id, accountId],
        );
      } else {
        await client.query(
          `UPDATE viruses
           SET status = 'ready', owner_account_id = $2, updated_at = now()
           WHERE id = $1`,
          [virus.id, accountId],
        );
      }
    }

    if (receivedCard) {
      await settleCompletedAmarketSeries(client, accountId);
    }

    await client.query(
      `UPDATE mail_messages
       SET attachments_downloaded_at = now()
       WHERE id = $1`,
      [mail.id],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return getMailStatus(accountId);
}
