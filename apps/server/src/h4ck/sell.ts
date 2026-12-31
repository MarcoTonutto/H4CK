/**
 * Immediate NPC data sale (100 × qty).
 * Gate: BigBlackMarket install (sale UI lives there, not H4CK).
 * Supports whole-packet sale, partial qty on a subject / packet, or a
 * multi-subject batch in one atomic credit (one rate-limit action).
 */
import {
  npcSalePrice,
  formatMoney,
  type SellNpcBatchLineRequest,
  type SellNpcBatchLineResult,
  type SellNpcBatchResponse,
  type TargetKind,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { isPacketListed } from "../economy/market.js";
import { isAppInstalled } from "../economy/store.js";
import {
  consumeScamPacketsLocked,
  assertPacketNotShowcased,
  getPacketForOwner,
  lockAllUsableScamPackets,
  lockUsableScamPacketsOnSubject,
  markPacketSold,
  type PacketRow,
} from "./packets.js";
import { assertNotPoliceLocked, lockPlayer } from "./guards.js";
import {
  assertDataGroupUnlocked,
  assertPacketUnlocked,
} from "../economy/itemLock.js";

async function requireMarketInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "MARKET_NOT_INSTALLED" },
    );
  }
}

function subjectKey(kind: TargetKind, id: string): string {
  return `${kind}:${id}`;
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

    if (packet.reserved_by_virus_id != null) {
      throw Object.assign(
        new Error("This data is being camouflaged and cannot be sold"),
        { statusCode: 400, code: "PACKET_RESERVED" },
      );
    }
    if (await isPacketListed(client, packet.id)) {
      throw Object.assign(
        new Error("Data is listed on BigBlackMarket. Cancel listing first"),
        { statusCode: 409, code: "PACKET_LISTED" },
      );
    }
    await assertPacketUnlocked(accountId, packet, client);

    const sellQty =
      qty == null ? packet.qty : Math.max(0, Math.floor(qty));
    if (!Number.isInteger(sellQty) || sellQty <= 0) {
      throw Object.assign(new Error("Quantity must be a positive integer"), {
        statusCode: 400,
      });
    }
    if (sellQty > packet.qty) {
      throw Object.assign(
        new Error(`Not enough data. Need ${formatMoney(sellQty)}, have ${formatMoney(packet.qty)}`),
        { statusCode: 400, code: "INSUFFICIENT_DATA" },
      );
    }
    if (packet.infection_active && sellQty !== packet.qty) {
      throw Object.assign(
        new Error("An infected data group moves whole. Choose that full quantity."),
        { statusCode: 400 },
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
    await assertDataGroupUnlocked(accountId, subjectKind, subjectId, client);

    const packets = (
      await lockUsableScamPacketsOnSubject(
        client,
        accountId,
        subjectKind,
        subjectId,
      )
    ).filter((packet) => !packet.infection_active);
    const available = packets.reduce((sum, p) => sum + p.qty, 0);
    if (available <= 0) {
      throw Object.assign(new Error("Data not found"), { statusCode: 404 });
    }
    if (sellQty > available) {
      throw Object.assign(
        new Error(`Not enough data. Need ${formatMoney(sellQty)}, have ${formatMoney(available)}`),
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

/** Technical cap so one sale can include every unlocked inventory row. */
const MAX_BATCH_LINES = 500;

/**
 * Sell a player-chosen selection (qty per subject) to the NPC buyer
 * in one atomic credit. Duplicate subjects are rejected. Empty / invalid
 * selection → 400. Counts as one rate-limit action at the route layer.
 */
export async function sellNpcBatch(
  accountId: string,
  lines: SellNpcBatchLineRequest[],
): Promise<SellNpcBatchResponse> {
  await requireMarketInstalled(accountId);

  if (!Array.isArray(lines) || lines.length === 0) {
    throw Object.assign(new Error("Pick at least one target to sell"), {
      statusCode: 400,
      code: "EMPTY_SELECTION",
    });
  }
  if (lines.length > MAX_BATCH_LINES) {
    throw Object.assign(
      new Error(`At most ${MAX_BATCH_LINES} targets per sale`),
      { statusCode: 400, code: "SELECTION_TOO_LARGE" },
    );
  }

  const normalized: SellNpcBatchLineRequest[] = [];
  const seen = new Set<string>();
  for (const raw of lines) {
    const subjectKind = raw.subjectKind;
    const subjectId =
      typeof raw.subjectId === "string" ? raw.subjectId.trim() : "";
    const qty = Math.floor(Number(raw.qty));
    if (
      subjectKind !== "npc" &&
      subjectKind !== "player" &&
      subjectKind !== "company" &&
      subjectKind !== "state"
    ) {
      throw Object.assign(new Error("Invalid target kind"), {
        statusCode: 400,
      });
    }
    if (!subjectId) {
      throw Object.assign(new Error("Invalid target id"), { statusCode: 400 });
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      throw Object.assign(new Error("Quantity must be a positive integer"), {
        statusCode: 400,
      });
    }
    const packetId =
      typeof raw.packetId === "string" && raw.packetId.trim()
        ? raw.packetId.trim()
        : undefined;
    const key = packetId
      ? `packet:${packetId}`
      : subjectKey(subjectKind, subjectId);
    if (seen.has(key)) {
      throw Object.assign(
        new Error("Each target can appear only once in a sale"),
        { statusCode: 400, code: "DUPLICATE_TARGET" },
      );
    }
    seen.add(key);
    normalized.push({ subjectKind, subjectId, qty, packetId });
  }
  normalized.sort((a, b) =>
    subjectKey(a.subjectKind, a.subjectId).localeCompare(
      subjectKey(b.subjectKind, b.subjectId),
    ),
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const player = await lockPlayer(client, accountId);
    assertNotPoliceLocked(player);

    const allPackets = await lockAllUsableScamPackets(client, accountId);
    const bySubject = new Map<string, PacketRow[]>();
    for (const packet of allPackets) {
      const key = subjectKey(packet.subject_kind, packet.subject_id);
      const cur = bySubject.get(key);
      if (cur) cur.push(packet);
      else bySubject.set(key, [packet]);
    }

    const resultLines: SellNpcBatchLineResult[] = [];
    let totalQty = 0;
    const consumePlan: { packets: PacketRow[]; qty: number }[] = [];

    for (const line of normalized) {
      await assertDataGroupUnlocked(
        accountId,
        line.subjectKind,
        line.subjectId,
        client,
        line.packetId,
      );
      const key = subjectKey(line.subjectKind, line.subjectId);
      const subjectPackets = bySubject.get(key) ?? [];
      if (line.packetId) {
        const packet = await getPacketForOwner(
          client,
          accountId,
          line.packetId,
          true,
        );
        assertPacketNotShowcased(packet);
      }
      const packets = line.packetId
        ? subjectPackets.filter((packet) => packet.id === line.packetId)
        : subjectPackets.filter((packet) => !packet.infection_active);
      const available = packets.reduce((sum, p) => sum + p.qty, 0);
      if (available <= 0) {
        throw Object.assign(new Error("Data not found"), {
          statusCode: 404,
          code: "DATA_NOT_FOUND",
        });
      }
      if (line.qty > available) {
        throw Object.assign(
          new Error(
            `Not enough data on ${packets[0]!.subject_label}. Need ${formatMoney(line.qty)}, have ${formatMoney(available)}`,
          ),
          { statusCode: 400, code: "INSUFFICIENT_DATA" },
        );
      }
      const label = packets[0]!.subject_label;
      totalQty += line.qty;
      resultLines.push({
        subjectKind: line.subjectKind,
        subjectId: line.subjectId,
        subjectLabel: label,
        qty: line.qty,
        paid: npcSalePrice(line.qty),
      });
      consumePlan.push({ packets, qty: line.qty });
    }

    const paid = npcSalePrice(totalQty);
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      paid,
      "npc_data_sale",
      `NPC buyer · batch ×${totalQty} (${resultLines.length} targets)`,
    );

    for (const plan of consumePlan) {
      const consumed = await consumeScamPacketsLocked(
        client,
        accountId,
        plan.packets,
        plan.qty,
      );
      if (consumed !== plan.qty) {
        throw Object.assign(
          new Error("Could not sell the requested quantity"),
          { statusCode: 500 },
        );
      }
    }

    await client.query("COMMIT");
    return {
      ok: true,
      paid,
      balanceAfter,
      qty: totalQty,
      lines: resultLines,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
