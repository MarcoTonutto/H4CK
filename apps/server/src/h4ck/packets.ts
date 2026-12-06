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
      throw Object.assign(new Error("Data not found"), { statusCode: 404 });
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
 * Sell a usable packet to the NPC buyer at 100 × qty.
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

/**
 * Sum of usable (scam/sale) in-memory qty on a subject — drives scam %.
 * Excludes packets currently listed on BigBlackMarket.
 */
export async function sumUsableScamQtyOnSubject(
  accountId: string,
  subjectKind: TargetKind,
  subjectId: string,
  client?: PoolClient,
): Promise<number> {
  const sql = `SELECT COALESCE(SUM(dp.qty), 0)::text AS qty
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND dp.subject_kind = $2
       AND dp.subject_id = $3
       AND dp.usable_for_scam_sale = TRUE
       AND dp.still_occupies_memory = TRUE
       AND NOT EXISTS (
         SELECT 1 FROM market_listings ml
         WHERE ml.packet_id = dp.id
           AND ml.status = 'active'
           AND ml.expires_at > now()
       )`;
  const params = [accountId, subjectKind, subjectId];
  if (client) {
    const { rows } = await client.query<{ qty: string }>(sql, params);
    return Math.max(0, Math.floor(Number(rows[0]?.qty ?? 0)));
  }
  const { rows } = await query<{ qty: string }>(sql, params);
  return Math.max(0, Math.floor(Number(rows[0]?.qty ?? 0)));
}

/**
 * Lock usable packets on a subject (ordered) for atomic scam consumption.
 * Skips active market listings.
 */
export async function lockUsableScamPacketsOnSubject(
  client: PoolClient,
  accountId: string,
  subjectKind: TargetKind,
  subjectId: string,
): Promise<PacketRow[]> {
  const { rows } = await client.query<PacketRow>(
    `SELECT dp.*
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND dp.subject_kind = $2
       AND dp.subject_id = $3
       AND dp.usable_for_scam_sale = TRUE
       AND dp.still_occupies_memory = TRUE
       AND NOT EXISTS (
         SELECT 1 FROM market_listings ml
         WHERE ml.packet_id = dp.id
           AND ml.status = 'active'
           AND ml.expires_at > now()
       )
     ORDER BY dp.obtained_at ASC, dp.id ASC
     FOR UPDATE OF dp`,
    [accountId, subjectKind, subjectId],
  );
  return rows;
}

/**
 * Consume up to `consumeQty` usable packets on a subject (FIFO).
 * Frees memory and deletes empty rows. Caller must hold packet locks.
 * Returns qty actually removed.
 */
export async function consumeScamPacketsLocked(
  client: PoolClient,
  accountId: string,
  packets: PacketRow[],
  consumeQty: number,
): Promise<number> {
  let remaining = Math.max(0, Math.floor(consumeQty));
  if (remaining <= 0 || packets.length === 0) return 0;

  let freed = 0;
  for (const packet of packets) {
    if (remaining <= 0) break;
    const take = Math.min(packet.qty, remaining);
    if (take <= 0) continue;

    if (take >= packet.qty) {
      await client.query(`DELETE FROM data_packets WHERE id = $1`, [
        packet.id,
      ]);
      freed += packet.qty;
      remaining -= packet.qty;
    } else {
      await client.query(
        `UPDATE data_packets SET qty = qty - $2 WHERE id = $1`,
        [packet.id, take],
      );
      freed += take;
      remaining -= take;
    }
  }

  if (freed > 0) {
    await client.query(
      `UPDATE player_state
       SET memory_used = GREATEST(0, memory_used - $2),
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, freed],
    );
  }
  return freed;
}

/**
 * Move `qty` usable (non-listed) units on a subject into a fresh packet.
 * Memory used stays the same: units are only reshuffled for listing/sale.
 * Caller must already hold usable packet locks for the subject.
 */
export async function carveUsableQtyOnSubject(
  client: PoolClient,
  accountId: string,
  packets: PacketRow[],
  qty: number,
): Promise<PacketRow> {
  const want = Math.max(0, Math.floor(qty));
  if (want <= 0) {
    throw Object.assign(new Error("Quantity must be a positive integer"), {
      statusCode: 400,
    });
  }
  const available = packets.reduce((sum, p) => sum + p.qty, 0);
  if (want > available) {
    throw Object.assign(
      new Error(`Not enough data. Need ${want}, have ${available}`),
      { statusCode: 400, code: "INSUFFICIENT_DATA" },
    );
  }

  // Whole single packet: reuse it without rewrite.
  if (packets.length === 1 && packets[0]!.qty === want) {
    return packets[0]!;
  }

  let remaining = want;
  let subjectKind: TargetKind | null = null;
  let subjectId: string | null = null;
  let subjectLabel: string | null = null;

  for (const packet of packets) {
    if (remaining <= 0) break;
    const take = Math.min(packet.qty, remaining);
    if (take <= 0) continue;
    subjectKind = packet.subject_kind;
    subjectId = packet.subject_id;
    subjectLabel = packet.subject_label;

    if (take >= packet.qty) {
      await client.query(`DELETE FROM data_packets WHERE id = $1`, [
        packet.id,
      ]);
      remaining -= packet.qty;
    } else {
      await client.query(
        `UPDATE data_packets SET qty = qty - $2 WHERE id = $1`,
        [packet.id, take],
      );
      remaining -= take;
    }
  }

  if (!subjectKind || !subjectId || !subjectLabel) {
    throw Object.assign(new Error("Data not found"), { statusCode: 404 });
  }

  const { rows } = await client.query<PacketRow>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, $2, $3, $4, $5, 'steal', TRUE, TRUE)
     RETURNING *`,
    [accountId, subjectKind, subjectId, subjectLabel, want],
  );
  return rows[0]!;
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
