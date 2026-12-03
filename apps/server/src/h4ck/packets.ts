import {
  NPC_DATA_SALE_PRICE_PER_UNIT,
  npcSalePrice,
  type DataPacketView,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { query } from "../db/pool.js";

export interface PacketRow {
  id: string;
  owner_account_id: string;
  subject_kind: TargetKind;
  subject_id: string;
  subject_label: string;
  qty: number;
  source: string;
  usable_for_scam_sale: boolean;
  still_occupies_memory: boolean;
  backed_up: boolean;
  obtained_at: Date;
  mission_id: string | null;
}

export function packetToView(row: PacketRow): DataPacketView {
  return {
    id: row.id,
    subjectKind: row.subject_kind,
    subjectId: row.subject_id,
    subjectLabel: row.subject_label,
    qty: row.qty,
    source: row.source,
    usableForScamSale: row.usable_for_scam_sale,
    stillOccupiesMemory: row.still_occupies_memory,
    backedUp: row.backed_up,
    obtainedAt: row.obtained_at.toISOString(),
    npcSaleQuote: row.usable_for_scam_sale
      ? npcSalePrice(row.qty)
      : 0,
  };
}

export async function listPackets(
  accountId: string,
): Promise<DataPacketView[]> {
  const { rows } = await query<PacketRow>(
    `SELECT *
     FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE
     ORDER BY obtained_at DESC`,
    [accountId],
  );
  return rows.map(packetToView);
}

export async function getPacketForOwner(
  client: PoolClient,
  accountId: string,
  packetId: string,
  forUpdate = false,
): Promise<PacketRow> {
  const { rows } = await client.query<PacketRow>(
    `SELECT *
     FROM data_packets
     WHERE id = $1 AND owner_account_id = $2
     ${forUpdate ? "FOR UPDATE" : ""}`,
    [packetId, accountId],
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error("Data packet not found"), { statusCode: 404 });
  }
  return row;
}

export async function insertStolenPacket(
  client: PoolClient,
  opts: {
    ownerAccountId: string;
    subjectKind: TargetKind;
    subjectId: string;
    subjectLabel: string;
    qty: number;
    missionId?: string | null;
  },
): Promise<PacketRow> {
  const { rows } = await client.query<PacketRow>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory, mission_id
     ) VALUES ($1, $2, $3, $4, $5, 'steal', TRUE, TRUE, $6)
     RETURNING *`,
    [
      opts.ownerAccountId,
      opts.subjectKind,
      opts.subjectId,
      opts.subjectLabel,
      opts.qty,
      opts.missionId ?? null,
    ],
  );
  return rows[0]!;
}

/**
 * Sell a usable packet to the NPC buyer at 200 × qty.
 * Removes the packet and frees memory.
 */
export async function markPacketSold(
  client: PoolClient,
  packetId: string,
): Promise<void> {
  await client.query(`DELETE FROM data_packets WHERE id = $1`, [packetId]);
}

export async function findUsablePacketOnSubject(
  accountId: string,
  subjectKind: TargetKind,
  subjectId: string,
): Promise<PacketRow | null> {
  const { rows } = await query<PacketRow>(
    `SELECT *
     FROM data_packets
     WHERE owner_account_id = $1
       AND subject_kind = $2
       AND subject_id = $3
       AND usable_for_scam_sale = TRUE
       AND still_occupies_memory = TRUE
     ORDER BY obtained_at ASC
     LIMIT 1`,
    [accountId, subjectKind, subjectId],
  );
  return rows[0] ?? null;
}

/** Sum of held (in-memory) data qty on a subject — used by Disinfo shift. */
export async function sumHeldDataQtyOnSubject(
  accountId: string,
  subjectKind: TargetKind,
  subjectId: string,
): Promise<number> {
  const { rows } = await query<{ qty: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS qty
     FROM data_packets
     WHERE owner_account_id = $1
       AND subject_kind = $2
       AND subject_id = $3
       AND still_occupies_memory = TRUE`,
    [accountId, subjectKind, subjectId],
  );
  return Math.max(0, Math.floor(Number(rows[0]?.qty ?? 0)));
}

export { NPC_DATA_SALE_PRICE_PER_UNIT };
