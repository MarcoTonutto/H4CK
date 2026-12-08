/**
 * Immediate NPC data sale (100 × qty).
 * Gate: BigBlackMarket install (sale UI lives there, not H4CK).
 * Supports whole-packet sale or partial qty on a subject / packet.
 */
import { npcSalePrice, type TargetKind } from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { isPacketListed } from "../economy/market.js";
import { isAppInstalled } from "../economy/store.js";
import {
  consumeScamPacketsLocked,
  getPacketForOwner,
  lockUsableScamPacketsOnSubject,
  markPacketSold,
} from "./packets.js";
import { assertNotPoliceLocked, lockPlayer } from "./guards.js";

async function requireMarketInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "MARKET_NOT_INSTALLED" },
    );
  }
}

/** Sell an entire packet (legacy) or a positive partial `qty` from it. */
export async function sellPacketToNpc(
  accountId: string,
  packetId: string,
  qty?: number,
): Promise<{ paid: number; balanceAfter: number; qty: number }> {
  await requireMarketInstalled(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const player = await lockPlayer(client, accountId);
    assertNotPoliceLocked(player);
    const packet = await getPacketForOwner(client, accountId, packetId, true);

    if (
      !packet.usable_for_scam_sale ||
      !packet.still_occupies_memory ||
      packet.reserved_by_job_id != null
    ) {
      throw Object.assign(
        new Error(
          packet.reserved_by_job_id != null
            ? "Data is reserved by a running Scam or Sabotage"
            : "Data cannot be sold (changed or already freed)",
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

    if (await isPacketListed(client, packet.id)) {
      throw Object.assign(
        new Error("Data is listed on BigBlackMarket. Cancel listing first"),
        { statusCode: 409, code: "PACKET_LISTED" },
      );
    }

    const sellQty =
      qty == null ? packet.qty : Math.max(0, Math.floor(qty));
    if (!Number.isInteger(sellQty) || sellQty <= 0) {
      throw Object.assign(new Error("Quantity must be a positive integer"), {
        statusCode: 400,
      });
    }
    if (sellQty > packet.qty) {
      throw Object.assign(
        new Error(`Not enough data. Need ${sellQty}, have ${packet.qty}`),
        { statusCode: 400, code: "INSUFFICIENT_DATA" },
      );
    }

    const paid = npcSalePrice(sellQty);
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      paid,
      "npc_data_sale",
      `NPC buyer · ${packet.subject_label} ×${sellQty}`,
    );

    if (sellQty >= packet.qty) {
      if (packet.still_occupies_memory) {
        await client.query(
          `UPDATE player_state
           SET memory_used = GREATEST(0, memory_used - $2),
               updated_at = now()
           WHERE account_id = $1`,
          [accountId, packet.qty],
        );
      }
      await markPacketSold(client, packet.id);
    } else {
      await client.query(
        `UPDATE data_packets SET qty = qty - $2 WHERE id = $1`,
        [packet.id, sellQty],
      );
      await client.query(
        `UPDATE player_state
         SET memory_used = GREATEST(0, memory_used - $2),
             updated_at = now()
         WHERE account_id = $1`,
        [accountId, sellQty],
      );
    }

    await client.query("COMMIT");
    return { paid, balanceAfter, qty: sellQty };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Sell `qty` usable units on a subject (FIFO across packets). */
export async function sellSubjectQtyToNpc(
  accountId: string,
  subjectKind: TargetKind,
  subjectId: string,
  qty: number,
): Promise<{ paid: number; balanceAfter: number; qty: number }> {
  await requireMarketInstalled(accountId);

  const sellQty = Math.max(0, Math.floor(qty));
  if (!Number.isInteger(sellQty) || sellQty <= 0) {
    throw Object.assign(new Error("Quantity must be a positive integer"), {
      statusCode: 400,
    });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const player = await lockPlayer(client, accountId);
    assertNotPoliceLocked(player);

    const packets = await lockUsableScamPacketsOnSubject(
      client,
      accountId,
      subjectKind,
      subjectId,
    );
    const available = packets.reduce((sum, p) => sum + p.qty, 0);
    if (available <= 0) {
      throw Object.assign(new Error("Data not found"), { statusCode: 404 });
    }
    if (sellQty > available) {
      throw Object.assign(
        new Error(`Not enough data. Need ${sellQty}, have ${available}`),
        { statusCode: 400, code: "INSUFFICIENT_DATA" },
      );
    }

    const label = packets[0]!.subject_label;
    const paid = npcSalePrice(sellQty);
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      paid,
      "npc_data_sale",
      `NPC buyer · ${label} ×${sellQty}`,
    );

    const consumed = await consumeScamPacketsLocked(
      client,
      accountId,
      packets,
      sellQty,
    );
    if (consumed !== sellQty) {
      throw Object.assign(new Error("Could not sell the requested quantity"), {
        statusCode: 500,
      });
    }

    await client.query("COMMIT");
    return { paid, balanceAfter, qty: sellQty };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
