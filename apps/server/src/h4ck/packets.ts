import {
  NPC_DATA_SALE_PRICE_PER_UNIT,
  npcSalePrice,
  type DataPacketView,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { query } from "../db/pool.js";
import {
  loadLockKeys,
  PACKET_NOT_LOCKED_SQL,
  packetLockKey,
} from "../economy/itemLock.js";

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
  reserved_by_job_id: string | null;
  reserved_by_virus_id: string | null;
  obtained_at: Date;
  mission_id: string | null;
  infection_active: boolean;
  infection_virus_id: string | null;
  infection_creator_account_id: string | null;
  infection_camouflager_account_id: string | null;
  infection_virus_type: string | null;
}

/** Free for scam / sale / bounty / other jobs: not listed, not reserved, not locked. */
const USABLE_FREE_SQL = `dp.usable_for_scam_sale = TRUE
       AND dp.still_occupies_memory = TRUE
       AND dp.reserved_by_job_id IS NULL
       AND dp.reserved_by_virus_id IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM market_listings ml
         WHERE ml.packet_id = dp.id
           AND ml.status = 'active'
           AND ml.expires_at > now()
       )
       AND ${PACKET_NOT_LOCKED_SQL}`;

export function packetToView(
  row: PacketRow,
  locked = false,
): DataPacketView {
  const reserved =
    row.reserved_by_job_id != null || row.reserved_by_virus_id != null;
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
    reservedByJobId: row.reserved_by_job_id,
    obtainedAt: row.obtained_at.toISOString(),
    npcSaleQuote:
      row.usable_for_scam_sale && !reserved && !locked
        ? npcSalePrice(row.qty)
        : 0,
    infected:
      Boolean(row.infection_active) &&
      row.infection_camouflager_account_id === row.owner_account_id,
    locked,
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
  const locks = await loadLockKeys(accountId, "data");
  return rows.map((row) =>
    packetToView(row, locks.has(packetLockKey(row))),
  );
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

export async function insertMissionPacket(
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
     ) VALUES ($1, $2, $3, $4, $5, 'mission', TRUE, TRUE, $6)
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

/**
 * Oldest free usable packet on a subject (not listed, not reserved).
 * Used as a presence check / AI Agents hint.
 */
export async function findUsablePacketOnSubject(
  accountId: string,
  subjectKind: TargetKind,
  subjectId: string,
  client?: PoolClient,
): Promise<PacketRow | null> {
  const sql = `SELECT dp.*
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND dp.subject_kind = $2
       AND dp.subject_id = $3
       AND ${USABLE_FREE_SQL}
     ORDER BY dp.obtained_at ASC, dp.id ASC
     LIMIT 1`;
  const params = [accountId, subjectKind, subjectId];
  if (client) {
    const { rows } = await client.query<PacketRow>(sql, params);
    return rows[0] ?? null;
  }
  const { rows } = await query<PacketRow>(sql, params);
  return rows[0] ?? null;
}

/**
 * Sum of free usable (scam/sale) in-memory qty on a subject.
 * Excludes active market listings and job reservations.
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
       AND ${USABLE_FREE_SQL}`;
  const params = [accountId, subjectKind, subjectId];
  if (client) {
    const { rows } = await client.query<{ qty: string }>(sql, params);
    return Math.max(0, Math.floor(Number(rows[0]?.qty ?? 0)));
  }
  const { rows } = await query<{ qty: string }>(sql, params);
  return Math.max(0, Math.floor(Number(rows[0]?.qty ?? 0)));
}

/** Clean free data that Scam and Sabotage can use without consuming an infected group. */
export async function sumCleanScamQtyOnSubject(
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
       AND dp.infection_active = FALSE
       AND ${USABLE_FREE_SQL}`;
  const params = [accountId, subjectKind, subjectId];
  const { rows } = client
    ? await client.query<{ qty: string }>(sql, params)
    : await query<{ qty: string }>(sql, params);
  return Math.max(0, Math.floor(Number(rows[0]?.qty ?? 0)));
}

export async function listCleanScamPackets(
  accountId: string,
): Promise<DataPacketView[]> {
  const { rows } = await query<PacketRow>(
    `SELECT dp.*
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND dp.infection_active = FALSE
       AND ${USABLE_FREE_SQL}
     ORDER BY dp.obtained_at DESC`,
    [accountId],
  );
  return rows.map((row) => packetToView(row, false));
}

/**
 * Lock free usable packets on a subject (ordered) for atomic carve/consume.
 * Skips active market listings and job reservations.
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
       AND ${USABLE_FREE_SQL}
     ORDER BY dp.obtained_at ASC, dp.id ASC
     FOR UPDATE OF dp`,
    [accountId, subjectKind, subjectId],
  );
  return rows;
}

/**
 * Free usable data grouped by target. Same filters as virus creation consume.
 */
export async function listUsableScamQtyBySubject(accountId: string): Promise<
  Array<{
    subjectKind: TargetKind;
    subjectId: string;
    subjectLabel: string;
    qty: number;
  }>
> {
  const { rows } = await query<{
    subject_kind: TargetKind;
    subject_id: string;
    subject_label: string;
    qty: number;
  }>(
    `SELECT dp.subject_kind, dp.subject_id, MIN(dp.subject_label) AS subject_label,
            SUM(dp.qty)::int AS qty
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND ${USABLE_FREE_SQL}
     GROUP BY dp.subject_kind, dp.subject_id
     ORDER BY MIN(dp.subject_label) ASC, dp.subject_kind ASC, dp.subject_id ASC`,
    [accountId],
  );
  return rows.map((row) => ({
    subjectKind: row.subject_kind,
    subjectId: row.subject_id,
    subjectLabel: row.subject_label,
    qty: Math.max(0, Math.floor(row.qty)),
  }));
}

/**
 * Lock every free usable packet for an account (all subjects).
 * Same filters as {@link lockUsableScamPacketsOnSubject}.
 */
export async function lockAllUsableScamPackets(
  client: PoolClient,
  accountId: string,
): Promise<PacketRow[]> {
  const { rows } = await client.query<PacketRow>(
    `SELECT dp.*
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND ${USABLE_FREE_SQL}
     ORDER BY dp.obtained_at ASC, dp.id ASC
     FOR UPDATE OF dp`,
    [accountId],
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
  const ordered = [...packets].sort((a, b) => {
    const ai = a.infection_active ? 1 : 0;
    const bi = b.infection_active ? 1 : 0;
    return ai - bi;
  });
  for (const packet of ordered) {
    if (remaining <= 0) break;
    if (packet.infection_active && packet.qty > remaining) continue;
    const take = packet.infection_active
      ? packet.qty
      : Math.min(packet.qty, remaining);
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
 * Move `qty` usable (non-listed, non-reserved) units on a subject into a fresh packet.
 * Memory used stays the same: units are only reshuffled for listing/sale/reserve.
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
  const infectedMatch = packets.find(
    (packet) => packet.infection_active && packet.qty === want,
  );
  const cleanPackets = packets.filter((packet) => !packet.infection_active);
  const cleanAvailable = cleanPackets.reduce((sum, p) => sum + p.qty, 0);
  const useInfected = cleanAvailable < want && Boolean(infectedMatch);
  const sourcePackets = useInfected && infectedMatch ? [infectedMatch] : cleanPackets;
  const available = sourcePackets.reduce((sum, p) => sum + p.qty, 0);
  if (want > available) {
    throw Object.assign(
      new Error(
        infectedMatch
          ? "An infected data group moves whole. Choose that full quantity."
          : `Not enough data. Need ${want}, have ${available}`,
      ),
      { statusCode: 400, code: "INSUFFICIENT_DATA" },
    );
  }

  // Whole single packet: reuse it without rewrite.
  if (sourcePackets.length === 1 && sourcePackets[0]!.qty === want) {
    return sourcePackets[0]!;
  }

  let remaining = want;
  let subjectKind: TargetKind | null = null;
  let subjectId: string | null = null;
  let subjectLabel: string | null = null;

  for (const packet of sourcePackets) {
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

/**
 * Carve `qty` free usable units and mark them reserved for `jobId`.
 * Caller must hold player lock; this locks free packets on the subject.
 */
export async function reservePacketsForJob(
  client: PoolClient,
  opts: {
    accountId: string;
    subjectKind: TargetKind;
    subjectId: string;
    qty: number;
    jobId: string;
  },
): Promise<PacketRow> {
  const want = Math.max(0, Math.floor(opts.qty));
  if (want <= 0) {
    throw Object.assign(
      new Error("Need at least 1 data on that target"),
      { statusCode: 400, code: "SCAM_NEEDS_PACKETS" },
    );
  }

  const locked = (
    await lockUsableScamPacketsOnSubject(
      client,
      opts.accountId,
      opts.subjectKind,
      opts.subjectId,
    )
  ).filter((packet) => !packet.infection_active);
  const available = locked.reduce((sum, p) => sum + p.qty, 0);
  if (available < want) {
    throw Object.assign(
      new Error(
        available <= 0
          ? "Scam needs at least 1 data on that target"
          : `Not enough free data. Need ${want}, have ${available}`,
      ),
      {
        statusCode: 400,
        code: available <= 0 ? "SCAM_NEEDS_PACKETS" : "INSUFFICIENT_DATA",
      },
    );
  }

  const carved = await carveUsableQtyOnSubject(
    client,
    opts.accountId,
    locked,
    want,
  );

  const { rows } = await client.query<PacketRow>(
    `UPDATE data_packets
     SET reserved_by_job_id = $2
     WHERE id = $1
     RETURNING *`,
    [carved.id, opts.jobId],
  );
  return rows[0]!;
}

/** Lock packets reserved by a job (FOR UPDATE). */
export async function lockReservedPacketsForJob(
  client: PoolClient,
  jobId: string,
): Promise<PacketRow[]> {
  const { rows } = await client.query<PacketRow>(
    `SELECT *
     FROM data_packets
     WHERE reserved_by_job_id = $1
     ORDER BY obtained_at ASC, id ASC
     FOR UPDATE`,
    [jobId],
  );
  return rows;
}

/**
 * Consume every packet reserved by `jobId` (success path).
 * Clears reservation as rows are deleted / emptied.
 */
export async function consumeReservedPacketsForJob(
  client: PoolClient,
  accountId: string,
  jobId: string,
): Promise<number> {
  const reserved = await lockReservedPacketsForJob(client, jobId);
  if (reserved.length === 0) return 0;
  return consumeScamPacketsLocked(client, accountId, reserved, Number.MAX_SAFE_INTEGER);
}

/**
 * Release reservation so data is free again (fail / police / soft-fail).
 * Idempotent.
 */
export async function releasePacketsForJob(
  client: PoolClient,
  jobId: string,
): Promise<number> {
  const { rows } = await client.query<{ qty: number }>(
    `UPDATE data_packets
     SET reserved_by_job_id = NULL
     WHERE reserved_by_job_id = $1
     RETURNING qty`,
    [jobId],
  );
  return rows.reduce((sum, r) => sum + Number(r.qty), 0);
}

/**
 * Release reservations for every job of an attacker that is no longer running
 * (used after police cancels concurrent jobs).
 */
export async function releasePacketsForNonRunningJobs(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  await client.query(
    `UPDATE data_packets dp
     SET reserved_by_job_id = NULL
     WHERE dp.owner_account_id = $1
       AND dp.reserved_by_job_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM hack_jobs hj
         WHERE hj.id = dp.reserved_by_job_id
           AND hj.status = 'running'
       )`,
    [accountId],
  );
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
       AND still_occupies_memory = TRUE
       AND reserved_by_job_id IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM inventory_item_locks lk
         WHERE lk.account_id = data_packets.owner_account_id
           AND lk.item_kind = 'data'
           AND lk.item_key = CASE
             WHEN data_packets.infection_active = TRUE
              AND data_packets.infection_camouflager_account_id = data_packets.owner_account_id
               THEN 'infected:' || data_packets.id::text
             ELSE data_packets.subject_kind || ':' || data_packets.subject_id
           END
       )`,
    [accountId, subjectKind, subjectId],
  );
  return Math.max(0, Math.floor(Number(rows[0]?.qty ?? 0)));
}

export { NPC_DATA_SALE_PRICE_PER_UNIT };
