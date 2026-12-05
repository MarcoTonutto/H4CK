/**
 * Local smoke for BigBlackMarket P2P listing + buy.
 */
import "dotenv/config";
import {
  BIG_BLACK_MARKET_PRICE,
  H4CK_PRICE,
  MARKET_LISTING_TTL_DAYS,
  bigBlackMarketBuyerTotal,
  bigBlackMarketSellerPayout,
  MEMORY_CAP_FIRST_SERVER,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { attemptBuyData } from "../economy/hooks.js";
import {
  buyMarketListing,
  cancelMarketListing,
  createMarketListing,
  getMarketStatus,
} from "../economy/market.js";
import { setMemoryUsedForTests } from "../economy/memory.js";
import { installStoreApp } from "../economy/store.js";
import { sellPacketToNpc } from "../h4ck/service.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-bm-${tag}-${stamp}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );
  const nick = `Bm${tag}${stamp}`.slice(0, 24);
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, $3, '')`,
    [accountId, nick, nick.toLowerCase()],
  );
  return accountId;
}

async function seedPacket(
  accountId: string,
  qty: number,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', 'npc-cafe-wifi', 'CafeWiFi_NPC', $2, 'steal', TRUE, TRUE)
     RETURNING id`,
    [accountId, qty],
  );
  await pool.query(
    `UPDATE player_state
     SET memory_used = memory_used + $2,
         memory_cap = GREATEST(memory_cap, memory_used + $2 + 10),
         has_server = TRUE
     WHERE account_id = $1`,
    [accountId, qty],
  );
  return rows[0]!.id;
}

async function main() {
  const sellerId = await makeAccount("A");
  const buyerId = await makeAccount("B");

  // Unlock BigBlackMarket for both
  await fund(sellerId, BIG_BLACK_MARKET_PRICE + H4CK_PRICE);
  await fund(buyerId, BIG_BLACK_MARKET_PRICE + 5000);
  await installStoreApp(sellerId, "bigblackmarket");
  await installStoreApp(buyerId, "bigblackmarket");
  await installStoreApp(sellerId, "h4ck");

  const packetId = await seedPacket(sellerId, 8);
  const locked = await getMarketStatus(sellerId);
  assert(locked.installed === true, "seller has BM");
  assert(locked.listingTtlDays === MARKET_LISTING_TTL_DAYS, "TTL 7 days");
  assert(
    locked.listablePackets.some((p) => p.id === packetId && !p.listed),
    "packet listable",
  );

  const listing = await createMarketListing(sellerId, packetId, 1500);
  assert(listing.price === 1500, "free price");
  assert(listing.dataQty === 8, "qty copied");
  assert(listing.mine === true, "mine flag");

  // Packet still occupies seller memory while listed
  const { rows: memRows } = await pool.query<{ memory_used: number }>(
    `SELECT memory_used FROM player_state WHERE account_id = $1`,
    [sellerId],
  );
  assert(memRows[0]!.memory_used >= 8, "seller memory still holds listed data");

  // NPC sale blocked while listed
  let npcBlocked = false;
  try {
    await sellPacketToNpc(sellerId, packetId);
  } catch (err) {
    npcBlocked =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "PACKET_LISTED";
  }
  assert(npcBlocked, "NPC sale blocked while listed");

  // Buyer memory full → buy blocked
  await pool.query(
    `UPDATE player_state
     SET memory_cap = $2, has_server = TRUE
     WHERE account_id = $1`,
    [buyerId, MEMORY_CAP_FIRST_SERVER],
  );
  const client = await pool.connect();
  try {
    await setMemoryUsedForTests(client, buyerId, MEMORY_CAP_FIRST_SERVER);
  } finally {
    client.release();
  }
  let buyBlocked = false;
  try {
    await attemptBuyData(buyerId, { listingId: listing.id });
  } catch (err) {
    buyBlocked =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "MEMORY_FULL";
  }
  assert(buyBlocked, "buy blocked when memory full");

  // Free space and buy
  const client2 = await pool.connect();
  try {
    await setMemoryUsedForTests(client2, buyerId, 0);
  } finally {
    client2.release();
  }
  const listPrice = 1500;
  const buyerTotal = bigBlackMarketBuyerTotal(listPrice);
  const sellerNet = bigBlackMarketSellerPayout(listPrice);
  await fund(buyerId, buyerTotal);

  const bought = await buyMarketListing(buyerId, listing.id);
  assert(bought.ok === true, "buy ok");
  assert(bought.paid === buyerTotal, "paid list + 2% buyer fee");
  assert(bought.qty === 8, "qty transferred");

  const { rows: sellerAfter } = await pool.query<{
    money: string;
    memory_used: number;
  }>(`SELECT money::text, memory_used FROM player_state WHERE account_id = $1`, [
    sellerId,
  ]);
  assert(
    Number(sellerAfter[0]!.money) === sellerNet,
    "seller received price − 2% fee",
  );
  assert(sellerAfter[0]!.memory_used === 0, "seller memory freed");

  const { rows: buyerPackets } = await pool.query<{
    source: string;
    qty: number;
  }>(
    `SELECT source, qty FROM data_packets
     WHERE owner_account_id = $1 AND still_occupies_memory = TRUE`,
    [buyerId],
  );
  assert(buyerPackets.length === 1, "buyer has packet");
  assert(buyerPackets[0]!.source === "buy", "source=buy");
  assert(buyerPackets[0]!.qty === 8, "buyer qty");

  // Cancel path
  const packet2 = await seedPacket(sellerId, 3);
  const listing2 = await createMarketListing(sellerId, packet2, 100);
  await cancelMarketListing(sellerId, listing2.id);
  const afterCancel = await getMarketStatus(sellerId);
  assert(
    !afterCancel.listings.some((l) => l.id === listing2.id),
    "cancelled listing gone from active feed",
  );

  // Immediate NPC sale after cancel
  const quoteRow = afterCancel.listablePackets.find((p) => p.id === packet2);
  assert(quoteRow?.npcSaleQuote === 300, "status exposes NPC quote");
  const moneyBeforeNpc = Number(
    (
      await pool.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [sellerId],
      )
    ).rows[0]!.money,
  );
  const npcSale = await sellPacketToNpc(sellerId, packet2);
  assert(npcSale.paid === 3 * 100, "NPC sale 100×qty");
  assert(
    npcSale.balanceAfter === moneyBeforeNpc + npcSale.paid,
    "NPC sale credited",
  );

  // Gate: no BigBlackMarket → NPC sale refused
  const noBmId = await makeAccount("C");
  await fund(noBmId, H4CK_PRICE);
  await installStoreApp(noBmId, "h4ck");
  const orphanPacket = await seedPacket(noBmId, 2);
  let gateBlocked = false;
  try {
    await sellPacketToNpc(noBmId, orphanPacket);
  } catch (err) {
    gateBlocked =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "MARKET_NOT_INSTALLED";
  }
  assert(gateBlocked, "NPC sale requires BigBlackMarket");

  await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
    [sellerId, buyerId, noBmId],
  ]);

  console.log("SMOKE OK: bigblackmarket listing + buy + NPC sale");
  console.log(
    JSON.stringify(
      {
        unlock: BIG_BLACK_MARKET_PRICE,
        listingTtlDays: MARKET_LISTING_TTL_DAYS,
        paid: bought.paid,
        qty: bought.qty,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
