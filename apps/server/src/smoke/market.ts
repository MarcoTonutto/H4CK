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
  createMarketListingFromSubject,
  getMarketStatus,
} from "../economy/market.js";
import { setMemoryUsedForTests } from "../economy/memory.js";
import { installStoreApp } from "../economy/store.js";
import { setInventoryLock } from "../economy/itemLock.js";
import {
  sellNpcBatch,
  sellPacketToNpc,
  sellSubjectQtyToNpc,
} from "../h4ck/service.js";
import {
  closeDailyMissions,
  markGamberoTutorialDone,
} from "./gamberoUnlock.js";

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
  await markGamberoTutorialDone(accountId);
  await closeDailyMissions(accountId);
  return accountId;
}

async function seedPacket(
  accountId: string,
  qty: number,
  subjectKind: "npc" | "player" | "company" | "state" = "npc",
  subjectId = "npc-cafe-wifi",
  subjectLabel = "CafeWiFi_NPC",
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, $2, $3, $4, $5, 'steal', TRUE, TRUE)
     RETURNING id`,
    [accountId, subjectKind, subjectId, subjectLabel, qty],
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

  // Unlock BigBlackMarket for both (Gambero tutorial Get is free after done)
  await fund(buyerId, 5000);
  await installStoreApp(sellerId, "bigblackmarket");
  await installStoreApp(buyerId, "bigblackmarket");
  await installStoreApp(sellerId, "h4ck");
  const sellerMoneyBeforeSale = await (async () => {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [sellerId],
    );
    return Number(rows[0]!.money);
  })();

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
    Number(sellerAfter[0]!.money) === sellerMoneyBeforeSale + sellerNet,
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

  // Partial NPC sale by subject + qty (45 → sell 15, keep 30)
  const partialSeller = await makeAccount("D");
  await fund(partialSeller, BIG_BLACK_MARKET_PRICE);
  await installStoreApp(partialSeller, "bigblackmarket");
  await seedPacket(partialSeller, 45);
  const moneyBeforePartial = Number(
    (
      await pool.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [partialSeller],
      )
    ).rows[0]!.money,
  );
  const partialNpc = await sellSubjectQtyToNpc(
    partialSeller,
    "npc",
    "npc-cafe-wifi",
    15,
  );
  assert(partialNpc.qty === 15, "partial NPC sold 15");
  assert(partialNpc.paid === 15 * 100, "partial NPC paid 100×15");
  assert(
    partialNpc.balanceAfter === moneyBeforePartial + 1500,
    "partial NPC credited",
  );
  const { rows: remainAfterNpc } = await pool.query<{ qty: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS qty
     FROM data_packets
     WHERE owner_account_id = $1
       AND subject_kind = 'npc'
       AND subject_id = 'npc-cafe-wifi'
       AND still_occupies_memory = TRUE`,
    [partialSeller],
  );
  assert(Number(remainAfterNpc[0]!.qty) === 30, "30 remain after NPC partial");

  // Partial listing by subject + qty (list 30 at total 3900 = 130/unit)
  const partialList = await createMarketListingFromSubject(
    partialSeller,
    "npc",
    "npc-cafe-wifi",
    30,
    3900,
  );
  assert(partialList.dataQty === 30, "partial list qty 30");
  assert(partialList.price === 3900, "partial list total price");
  const { rows: remainAfterList } = await pool.query<{ qty: string }>(
    `SELECT COALESCE(SUM(dp.qty), 0)::text AS qty
     FROM data_packets dp
     WHERE dp.owner_account_id = $1
       AND dp.subject_kind = 'npc'
       AND dp.subject_id = 'npc-cafe-wifi'
       AND dp.still_occupies_memory = TRUE
       AND NOT EXISTS (
         SELECT 1 FROM market_listings ml
         WHERE ml.packet_id = dp.id
           AND ml.status = 'active'
           AND ml.expires_at > now()
       )`,
    [partialSeller],
  );
  assert(Number(remainAfterList[0]!.qty) === 0, "all remaining listed");

  // Partial qty on a single packetId (split remainder)
  const splitSeller = await makeAccount("E");
  await fund(splitSeller, BIG_BLACK_MARKET_PRICE);
  await installStoreApp(splitSeller, "bigblackmarket");
  const fatPacket = await seedPacket(splitSeller, 20);
  const splitList = await createMarketListing(splitSeller, fatPacket, 800, 8);
  assert(splitList.dataQty === 8, "packetId partial list qty");
  const { rows: splitRemain } = await pool.query<{ qty: number }>(
    `SELECT qty FROM data_packets WHERE id = $1`,
    [fatPacket],
  );
  assert(splitRemain[0]!.qty === 12, "packet remainder after split list");
  const splitNpc = await sellPacketToNpc(splitSeller, fatPacket, 5);
  assert(splitNpc.qty === 5, "packetId partial NPC qty");
  assert(splitNpc.paid === 500, "packetId partial NPC paid");
  const { rows: afterSplitNpc } = await pool.query<{ qty: number }>(
    `SELECT qty FROM data_packets WHERE id = $1`,
    [fatPacket],
  );
  assert(afterSplitNpc[0]!.qty === 7, "packet remainder after split NPC");

  // Multi-subject NPC batch: one credit, per-line detail
  const batchSeller = await makeAccount("F");
  await fund(batchSeller, BIG_BLACK_MARKET_PRICE);
  await installStoreApp(batchSeller, "bigblackmarket");
  await seedPacket(batchSeller, 10, "npc", "npc-cafe-wifi", "Cafe Wifi");
  await seedPacket(
    batchSeller,
    7,
    "company",
    "company-seed-a",
    "Seed Co A",
  );
  const moneyBeforeBatch = Number(
    (
      await pool.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [batchSeller],
      )
    ).rows[0]!.money,
  );
  const batch = await sellNpcBatch(batchSeller, [
    { subjectKind: "npc", subjectId: "npc-cafe-wifi", qty: 4 },
    { subjectKind: "company", subjectId: "company-seed-a", qty: 7 },
  ]);
  assert(batch.qty === 11, "batch sold qty 11");
  assert(batch.paid === 1100, "batch paid 100×11");
  assert(batch.lines.length === 2, "batch two lines");
  assert(
    batch.balanceAfter === moneyBeforeBatch + 1100,
    "batch credited once",
  );
  const cafeLine = batch.lines.find((l) => l.subjectId === "npc-cafe-wifi");
  const coLine = batch.lines.find((l) => l.subjectId === "company-seed-a");
  assert(cafeLine?.qty === 4 && cafeLine.paid === 400, "batch cafe line");
  assert(coLine?.qty === 7 && coLine.paid === 700, "batch company line");
  const { rows: cafeLeft } = await pool.query<{ qty: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS qty
     FROM data_packets
     WHERE owner_account_id = $1
       AND subject_kind = 'npc'
       AND subject_id = 'npc-cafe-wifi'
       AND still_occupies_memory = TRUE`,
    [batchSeller],
  );
  assert(Number(cafeLeft[0]!.qty) === 6, "cafe remainder after batch");

  const wideSeller = await makeAccount("G");
  await fund(wideSeller, BIG_BLACK_MARKET_PRICE);
  await installStoreApp(wideSeller, "bigblackmarket");
  const wideLines: Array<{
    subjectKind: "npc";
    subjectId: string;
    qty: number;
  }> = [];
  for (let i = 0; i < 51; i += 1) {
    const subjectId = `npc-batch-${i}`;
    await seedPacket(wideSeller, 1, "npc", subjectId, `Batch ${i}`);
    wideLines.push({ subjectKind: "npc", subjectId, qty: 1 });
  }
  const wide = await sellNpcBatch(wideSeller, wideLines);
  assert(wide.qty === 51, "batch can sell more than 50 unlocked rows");
  assert(wide.paid === 5100, "wide batch paid 100×51");

  const lockedSeller = await makeAccount("H");
  await fund(lockedSeller, BIG_BLACK_MARKET_PRICE);
  await installStoreApp(lockedSeller, "bigblackmarket");
  await seedPacket(lockedSeller, 8, "npc", "npc-duna-the-dog", "DunaTheDog");
  await seedPacket(lockedSeller, 5, "npc", "npc-cafe-wifi", "CafeWiFi_NPC");
  await setInventoryLock(lockedSeller, {
    kind: "data",
    subjectKind: "npc",
    subjectId: "npc-duna-the-dog",
    locked: true,
  });
  let lockedBatchBlocked = false;
  try {
    await sellNpcBatch(lockedSeller, [
      { subjectKind: "npc", subjectId: "npc-duna-the-dog", qty: 8 },
      { subjectKind: "npc", subjectId: "npc-cafe-wifi", qty: 5 },
    ]);
  } catch (err) {
    lockedBatchBlocked = (err as { code?: string }).code === "ITEM_LOCKED";
  }
  assert(lockedBatchBlocked, "batch refuses a locked data row");
  const unlockedOnly = await sellNpcBatch(lockedSeller, [
    { subjectKind: "npc", subjectId: "npc-cafe-wifi", qty: 5 },
  ]);
  assert(unlockedOnly.qty === 5, "unlocked row still sells in a batch");
  const { rows: lockedLeft } = await pool.query<{ qty: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS qty
     FROM data_packets
     WHERE owner_account_id = $1
       AND subject_id = 'npc-duna-the-dog'
       AND still_occupies_memory = TRUE`,
    [lockedSeller],
  );
  assert(Number(lockedLeft[0]!.qty) === 8, "locked data stays after unlocked sale");

  await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
    [
      sellerId,
      buyerId,
      noBmId,
      partialSeller,
      splitSeller,
      batchSeller,
      wideSeller,
      lockedSeller,
    ],
  ]);

  console.log(
    "SMOKE OK: bigblackmarket listing + buy + NPC sale + partial + batch",
  );
  console.log(
    JSON.stringify(
      {
        unlock: BIG_BLACK_MARKET_PRICE,
        listingTtlDays: MARKET_LISTING_TTL_DAYS,
        paid: bought.paid,
        qty: bought.qty,
        partialNpcQty: partialNpc.qty,
        partialListQty: partialList.dataQty,
        batchQty: batch.qty,
        batchPaid: batch.paid,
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
