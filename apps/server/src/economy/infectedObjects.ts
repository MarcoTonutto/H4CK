/**
 * Infected data and card groups from the new camouflage rule.
 * A group is one object: it moves whole, infects the next player once,
 * then becomes clean. The camouflager sees the mark. The recipient does not.
 */
import type { VirusTypeId } from "@h4ck/shared";
import type { PoolClient } from "pg";
import { tryInfectFromCamouflagedVirus } from "./virusEffects.js";

export interface InfectionStamp {
  virusId: string | null;
  creatorAccountId: string;
  camouflagerAccountId: string;
  virusType: VirusTypeId;
}

export interface InfectedCardGroupRow {
  id: string;
  account_id: string;
  card_id: string;
  qty: number;
  virus_id: string | null;
  creator_account_id: string;
  camouflager_account_id: string;
  virus_type: VirusTypeId;
  listing_id: string | null;
}

function httpError(message: string, statusCode: number, code?: string) {
  return Object.assign(new Error(message), { statusCode, code });
}

export function packetInfection(packet: {
  infection_active?: boolean | null;
  infection_virus_id?: string | null;
  infection_creator_account_id?: string | null;
  infection_camouflager_account_id?: string | null;
  infection_virus_type?: string | null;
}): InfectionStamp | null {
  if (!packet.infection_active) return null;
  if (
    !packet.infection_creator_account_id ||
    !packet.infection_camouflager_account_id ||
    !packet.infection_virus_type
  ) {
    return null;
  }
  return {
    virusId: packet.infection_virus_id ?? null,
    creatorAccountId: packet.infection_creator_account_id,
    camouflagerAccountId: packet.infection_camouflager_account_id,
    virusType: packet.infection_virus_type as VirusTypeId,
  };
}

export function viewerSeesInfection(
  stamp: InfectionStamp | null,
  viewerId: string,
): boolean {
  return Boolean(stamp && stamp.camouflagerAccountId === viewerId);
}

/** The object is always delivered, even when the recipient is protected or already infected. */
export async function infectRecipientFromObject(
  client: PoolClient,
  recipientId: string,
  stamp: InfectionStamp,
): Promise<void> {
  await tryInfectFromCamouflagedVirus(client, {
    virusId: stamp.virusId,
    creatorAccountId: stamp.creatorAccountId,
    infectorAccountId: stamp.camouflagerAccountId,
    victimAccountId: recipientId,
    virusType: stamp.virusType,
  });
}

export async function markPacketInfected(
  client: PoolClient,
  packetId: string,
  stamp: InfectionStamp,
): Promise<void> {
  await client.query(
    `UPDATE data_packets
     SET infection_active = TRUE,
         infection_virus_id = $2,
         infection_creator_account_id = $3,
         infection_camouflager_account_id = $4,
         infection_virus_type = $5,
         reserved_by_virus_id = NULL
     WHERE id = $1`,
    [
      packetId,
      stamp.virusId,
      stamp.creatorAccountId,
      stamp.camouflagerAccountId,
      stamp.virusType,
    ],
  );
}

export async function clearPacketInfection(
  client: PoolClient,
  packetId: string,
): Promise<void> {
  await client.query(
    `UPDATE data_packets
     SET infection_active = FALSE,
         infection_virus_id = NULL,
         infection_creator_account_id = NULL,
         infection_camouflager_account_id = NULL,
         infection_virus_type = NULL
     WHERE id = $1`,
    [packetId],
  );
}

export async function infectedCardQty(
  client: PoolClient,
  accountId: string,
  cardId: string,
): Promise<number> {
  const { rows } = await client.query<{ qty: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS qty
     FROM infected_card_groups
     WHERE account_id = $1 AND card_id = $2 AND listing_id IS NULL`,
    [accountId, cardId],
  );
  return Math.max(0, Math.floor(Number(rows[0]?.qty ?? 0)));
}

export async function cleanCardAvailable(
  client: PoolClient,
  accountId: string,
  cardId: string,
  qty: number,
  listedQty: number,
): Promise<number> {
  const infected = await infectedCardQty(client, accountId, cardId);
  return Math.max(0, qty - listedQty - infected);
}

export async function lockInfectedCardGroups(
  client: PoolClient,
  accountId: string,
  cardId: string,
): Promise<InfectedCardGroupRow[]> {
  const { rows } = await client.query<InfectedCardGroupRow>(
    `SELECT id, account_id, card_id, qty, virus_id, creator_account_id,
            camouflager_account_id, virus_type, listing_id
     FROM infected_card_groups
     WHERE account_id = $1 AND card_id = $2 AND listing_id IS NULL
     ORDER BY created_at ASC, id ASC
     FOR UPDATE`,
    [accountId, cardId],
  );
  return rows;
}

export async function insertInfectedCardGroup(
  client: PoolClient,
  opts: {
    accountId: string;
    cardId: string;
    qty: number;
    stamp: InfectionStamp;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO infected_card_groups (
       account_id, card_id, qty, virus_id, creator_account_id,
       camouflager_account_id, virus_type
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      opts.accountId,
      opts.cardId,
      opts.qty,
      opts.stamp.virusId,
      opts.stamp.creatorAccountId,
      opts.stamp.camouflagerAccountId,
      opts.stamp.virusType,
    ],
  );
}

/** Lock the exact infected card chosen by its owner. */
export async function selectInfectedCard(
  client: PoolClient,
  accountId: string,
  cardId: string,
  infectedCardId: string,
  qty: number,
): Promise<InfectedCardGroupRow> {
  if (qty !== 1) {
    throw httpError("An infected card is transferred one at a time", 400);
  }
  const groups = await lockInfectedCardGroups(client, accountId, cardId);
  const group = groups.find(
    (row) => row.id === infectedCardId && row.qty === 1,
  );
  if (!group) {
    throw httpError("Infected card not found", 400);
  }
  return group;
}

export async function takeInfectedCardGroup(
  client: PoolClient,
  accountId: string,
  cardId: string,
  qty: number,
  infectedCardId: string,
): Promise<InfectedCardGroupRow> {
  const group = await selectInfectedCard(
    client,
    accountId,
    cardId,
    infectedCardId,
    qty,
  );
  await client.query(`DELETE FROM infected_card_groups WHERE id = $1`, [
    group.id,
  ]);
  return group;
}

export function stampFromCardGroup(group: InfectedCardGroupRow): InfectionStamp {
  return {
    virusId: group.virus_id,
    creatorAccountId: group.creator_account_id,
    camouflagerAccountId: group.camouflager_account_id,
    virusType: group.virus_type,
  };
}

export async function listInfectedCardGroupsForOwner(
  client: PoolClient | null,
  accountId: string,
): Promise<InfectedCardGroupRow[]> {
  const runner = client;
  const sql = `SELECT id, account_id, card_id, qty, virus_id, creator_account_id,
            camouflager_account_id, virus_type, listing_id
     FROM infected_card_groups
     WHERE account_id = $1
     ORDER BY created_at ASC, id ASC`;
  if (runner) {
    const { rows } = await runner.query<InfectedCardGroupRow>(sql, [accountId]);
    return rows;
  }
  const { query } = await import("../db/pool.js");
  const { rows } = await query<InfectedCardGroupRow>(sql, [accountId]);
  return rows;
}

/** Owner uses, burns, or loses cards: whole infected groups can leave, nobody is infected. */
export async function consumeOwnedCards(
  client: PoolClient,
  accountId: string,
  cardId: string,
  qty: number,
): Promise<void> {
  const want = Math.max(0, Math.floor(qty));
  if (want <= 0) return;
  const groups = await lockInfectedCardGroups(client, accountId, cardId);
  let remaining = want;
  for (const group of groups) {
    if (remaining <= 0) break;
    if (group.qty > remaining) {
      throw httpError(
        "An infected card group moves whole. Choose that full quantity.",
        400,
      );
    }
    await client.query(`DELETE FROM infected_card_groups WHERE id = $1`, [
      group.id,
    ]);
    remaining -= group.qty;
  }
}
