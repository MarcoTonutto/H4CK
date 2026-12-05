/**
 * Immediate NPC data sale (100 × qty).
 * Gate: BigBlackMarket install (sale UI lives there, not H4CK).
 */
import { npcSalePrice } from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { isPacketListed } from "../economy/market.js";
import { isAppInstalled } from "../economy/store.js";
import { getPacketForOwner, markPacketSold } from "./packets.js";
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

export async function sellPacketToNpc(
  accountId: string,
  packetId: string,
): Promise<{ paid: number; balanceAfter: number; qty: number }> {
  await requireMarketInstalled(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const player = await lockPlayer(client, accountId);
    assertNotPoliceLocked(player);
    const packet = await getPacketForOwner(client, accountId, packetId, true);

    if (!packet.usable_for_scam_sale || !packet.still_occupies_memory) {
      throw Object.assign(
        new Error("Data cannot be sold (changed or already freed)"),
        { statusCode: 400 },
      );
    }

    if (await isPacketListed(client, packet.id)) {
      throw Object.assign(
        new Error("Data is listed on BigBlackMarket. Cancel listing first"),
        { statusCode: 409, code: "PACKET_LISTED" },
      );
    }

    const paid = npcSalePrice(packet.qty);
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      paid,
      "npc_data_sale",
      `NPC buyer · ${packet.subject_label} ×${packet.qty}`,
    );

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
    await client.query("COMMIT");
    return { paid, balanceAfter, qty: packet.qty };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
