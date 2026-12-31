/**
 * Owner lock for BigBlackMarket inventory items.
 * Locked items cannot be consumed, used, sold, or transferred.
 */
import {
  dataGroupLockKey,
  type SetInventoryLockRequest,
  type TargetKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";

export const ITEM_LOCKED_CODE = "ITEM_LOCKED";

export function itemLockedError(
  message = "This item is locked. Unlock it from BigBlackMarket.",
): Error {
  return Object.assign(new Error(message), {
    statusCode: 409,
    code: ITEM_LOCKED_CODE,
  });
}

type Queryable = PoolClient | typeof pool;

function runner(client?: PoolClient): Queryable {
  return client ?? pool;
}

export function packetLockKey(packet: {
  id: string;
  owner_account_id: string;
  subject_kind: string;
  subject_id: string;
  infection_active?: boolean | null;
  infection_camouflager_account_id?: string | null;
}): string {
  const infected =
    Boolean(packet.infection_active) &&
    packet.infection_camouflager_account_id === packet.owner_account_id;
  return dataGroupLockKey({
    infected,
    packetId: packet.id,
    subjectKind: packet.subject_kind,
    subjectId: packet.subject_id,
  });
}

export async function loadLockKeys(
  accountId: string,
  kind: "data" | "card" | "virus" | "pack" | "component" | "special",
  client?: PoolClient,
): Promise<Set<string>> {
  const { rows } = await runner(client).query<{ item_key: string }>(
    `SELECT item_key FROM inventory_item_locks
     WHERE account_id = $1 AND item_kind = $2`,
    [accountId, kind],
  );
  return new Set(rows.map((row) => row.item_key));
}

export async function isItemLocked(
  accountId: string,
  kind: "data" | "card" | "virus" | "pack" | "component" | "special",
  itemKey: string,
  client?: PoolClient,
): Promise<boolean> {
  const { rows } = await runner(client).query(
    `SELECT 1 FROM inventory_item_locks
     WHERE account_id = $1 AND item_kind = $2 AND item_key = $3`,
    [accountId, kind, itemKey],
  );
  return rows.length > 0;
}

export async function assertItemUnlocked(
  accountId: string,
  kind: "data" | "card" | "virus" | "pack" | "component" | "special",
  itemKey: string,
  client?: PoolClient,
): Promise<void> {
  if (await isItemLocked(accountId, kind, itemKey, client)) {
    throw itemLockedError();
  }
}

export async function assertPacketUnlocked(
  accountId: string,
  packet: {
    id: string;
    owner_account_id: string;
    subject_kind: string;
    subject_id: string;
    infection_active?: boolean | null;
    infection_camouflager_account_id?: string | null;
  },
  client?: PoolClient,
): Promise<void> {
  await assertItemUnlocked(accountId, "data", packetLockKey(packet), client);
}

export async function assertDataGroupUnlocked(
  accountId: string,
  subjectKind: TargetKind | string,
  subjectId: string,
  client?: PoolClient,
  packetId?: string,
): Promise<void> {
  if (packetId) {
    const { rows } = await runner(client).query<{
      id: string;
      owner_account_id: string;
      subject_kind: string;
      subject_id: string;
      infection_active: boolean;
      infection_camouflager_account_id: string | null;
    }>(
      `SELECT id, owner_account_id, subject_kind, subject_id,
              infection_active, infection_camouflager_account_id
       FROM data_packets
       WHERE id = $1 AND owner_account_id = $2`,
      [packetId, accountId],
    );
    const packet = rows[0];
    if (packet) {
      await assertPacketUnlocked(accountId, packet, client);
      return;
    }
  }
  await assertItemUnlocked(
    accountId,
    "data",
    dataGroupLockKey({ subjectKind, subjectId }),
    client,
  );
}

export async function assertCardUnlocked(
  accountId: string,
  cardId: string,
  client?: PoolClient,
): Promise<void> {
  await assertItemUnlocked(accountId, "card", cardId, client);
}

export async function assertVirusUnlocked(
  accountId: string,
  virusId: string,
  client?: PoolClient,
): Promise<void> {
  await assertItemUnlocked(accountId, "virus", virusId, client);
}

export async function clearVirusLock(
  virusId: string,
  client?: PoolClient,
): Promise<void> {
  await runner(client).query(
    `DELETE FROM inventory_item_locks
     WHERE item_kind = 'virus' AND item_key = $1`,
    [virusId],
  );
}

function showcaseLockedError(): Error {
  return Object.assign(
    new Error("This data is in the UserFaces showcase"),
    { statusCode: 409, code: "DATA_SHOWCASED" },
  );
}

/** Showcase lock stays until the owner removes the data from UserFaces. */
async function assertShowcasedDataStaysLocked(
  client: PoolClient,
  accountId: string,
  body: Extract<SetInventoryLockRequest, { kind: "data" }>,
): Promise<void> {
  if (body.packetId) {
    const { rows } = await client.query<{ showcased: boolean }>(
      `SELECT showcased FROM data_packets
       WHERE id = $1 AND owner_account_id = $2
         AND still_occupies_memory = TRUE`,
      [body.packetId, accountId],
    );
    if (rows[0]?.showcased) throw showcaseLockedError();
    return;
  }
  const { rows } = await client.query(
    `SELECT 1 FROM data_packets
     WHERE owner_account_id = $1
       AND subject_kind = $2
       AND subject_id = $3
       AND still_occupies_memory = TRUE
       AND showcased = TRUE
       AND NOT (
         infection_active = TRUE
         AND infection_camouflager_account_id = $1
       )
     LIMIT 1`,
    [accountId, body.subjectKind, body.subjectId],
  );
  if (rows.length > 0) throw showcaseLockedError();
}

async function requireMarket(accountId: string): Promise<void> {
  if (!(await isAppInstalled(accountId, "bigblackmarket"))) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "MARKET_NOT_INSTALLED" },
    );
  }
}

async function resolveDataLockKey(
  client: PoolClient,
  accountId: string,
  subjectKind: string,
  subjectId: string,
  packetId?: string,
): Promise<string> {
  if (packetId) {
    const { rows } = await client.query<{
      id: string;
      owner_account_id: string;
      subject_kind: string;
      subject_id: string;
      infection_active: boolean;
      infection_camouflager_account_id: string | null;
    }>(
      `SELECT id, owner_account_id, subject_kind, subject_id,
              infection_active, infection_camouflager_account_id
       FROM data_packets
       WHERE id = $1 AND owner_account_id = $2
         AND still_occupies_memory = TRUE
       FOR UPDATE`,
      [packetId, accountId],
    );
    const packet = rows[0];
    if (!packet) {
      throw Object.assign(new Error("Data not found"), { statusCode: 404 });
    }
    return packetLockKey(packet);
  }
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM data_packets
     WHERE owner_account_id = $1
       AND subject_kind = $2
       AND subject_id = $3
       AND still_occupies_memory = TRUE
       AND NOT (
         infection_active = TRUE
         AND infection_camouflager_account_id = $1
       )`,
    [accountId, subjectKind, subjectId],
  );
  if (Number(rows[0]?.n ?? 0) < 1) {
    throw Object.assign(new Error("Data not found"), { statusCode: 404 });
  }
  return dataGroupLockKey({ subjectKind, subjectId });
}

export async function setInventoryLock(
  accountId: string,
  body: SetInventoryLockRequest,
): Promise<{ ok: true; locked: boolean }> {
  await requireMarket(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );

    let kind: "data" | "card" | "virus" | "pack" | "component" | "special";
    let itemKey: string;
    if (body.kind === "data") {
      kind = "data";
      if (body.locked) {
        itemKey = await resolveDataLockKey(
          client,
          accountId,
          body.subjectKind,
          body.subjectId,
          body.packetId,
        );
      } else if (body.packetId) {
        itemKey = dataGroupLockKey({
          infected: true,
          packetId: body.packetId,
          subjectKind: body.subjectKind,
          subjectId: body.subjectId,
        });
      } else {
        itemKey = dataGroupLockKey({
          subjectKind: body.subjectKind,
          subjectId: body.subjectId,
        });
      }
    } else if (body.kind === "pack") {
      kind = "pack";
      itemKey = body.packId;
      if (body.locked) {
        const { rows } = await client.query<{ id: string }>(
          `SELECT id FROM inventory_packs
           WHERE id = $1 AND account_id = $2 AND status <> 'consumed'
           FOR UPDATE`,
          [body.packId, accountId],
        );
        if (!rows[0]) {
          throw Object.assign(new Error("Pack not found"), { statusCode: 404 });
        }
      }
    } else if (body.kind === "component") {
      kind = "component";
      itemKey = body.componentId;
      if (body.locked) {
        const { rows } = await client.query<{ id: string }>(
          `SELECT id FROM inventory_components
           WHERE id = $1 AND account_id = $2 AND status <> 'consumed'
           FOR UPDATE`,
          [body.componentId, accountId],
        );
        if (!rows[0]) {
          throw Object.assign(new Error("Component not found"), {
            statusCode: 404,
          });
        }
      }
    } else if (body.kind === "special") {
      kind = "special";
      itemKey = body.specialId;
      if (body.locked) {
        const { rows } = await client.query<{ id: string }>(
          `SELECT id FROM inventory_specials
           WHERE id = $1 AND account_id = $2 AND status <> 'consumed'
           FOR UPDATE`,
          [body.specialId, accountId],
        );
        if (!rows[0]) {
          throw Object.assign(new Error("Special item not found"), {
            statusCode: 404,
          });
        }
      }
    } else if (body.kind === "card") {
      kind = "card";
      itemKey = body.cardId;
      if (body.locked) {
        const { rows } = await client.query<{ qty: number }>(
          `SELECT qty FROM amarket_holdings
           WHERE account_id = $1 AND card_id = $2
           FOR UPDATE`,
          [accountId, body.cardId],
        );
        if (!rows[0] || rows[0].qty < 1) {
          throw Object.assign(new Error("Card not found"), { statusCode: 404 });
        }
      }
    } else {
      kind = "virus";
      itemKey = body.virusId;
      if (body.locked) {
        const { rows } = await client.query<{ id: string }>(
          `SELECT id FROM viruses
           WHERE id = $1 AND owner_account_id = $2
             AND status <> 'consumed'
           FOR UPDATE`,
          [body.virusId, accountId],
        );
        if (!rows[0]) {
          throw Object.assign(new Error("Virus not found"), { statusCode: 404 });
        }
      }
    }

    if (body.locked) {
      await client.query(
        `INSERT INTO inventory_item_locks (account_id, item_kind, item_key)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [accountId, kind, itemKey],
      );
    } else {
      if (body.kind === "data") {
        await assertShowcasedDataStaysLocked(client, accountId, body);
      }
      await client.query(
        `DELETE FROM inventory_item_locks
         WHERE account_id = $1 AND item_kind = $2 AND item_key = $3`,
        [accountId, kind, itemKey],
      );
    }

    await client.query("COMMIT");
    return { ok: true, locked: body.locked };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** SQL fragment: packet is not in a locked data group. Alias must be `dp`. */
export const PACKET_NOT_LOCKED_SQL = `NOT EXISTS (
         SELECT 1 FROM inventory_item_locks lk
         WHERE lk.account_id = dp.owner_account_id
           AND lk.item_kind = 'data'
           AND lk.item_key = CASE
             WHEN dp.infection_active = TRUE
              AND dp.infection_camouflager_account_id = dp.owner_account_id
               THEN 'infected:' || dp.id::text
             ELSE dp.subject_kind || ':' || dp.subject_id
           END
       )`;
