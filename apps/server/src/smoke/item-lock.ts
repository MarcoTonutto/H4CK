/**
 * Inventory lock: locked data, cards, and viruses cannot be sold, used, or sent.
 */
import "dotenv/config";
import { AMARKET_SERIES } from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import { setInventoryLock } from "../economy/itemLock.js";
import { sendMail } from "../economy/mail.js";
import {
  buyMarketListing,
  createMarketListingFromSubject,
} from "../economy/market.js";
import { installStoreApp } from "../economy/store.js";
import { createAmarketListing } from "../economy/amarket.js";
import { listVirusOnMarket, startVirusCamouflage } from "../economy/virus.js";
import { sellSubjectQtyToNpc } from "../h4ck/sell.js";
import { startHack } from "../h4ck/service.js";
import { sumUsableScamQtyOnSubject } from "../h4ck/packets.js";
import {
  closeDailyMissions,
  markGamberoTutorialDone,
} from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function expectLocked(run: () => Promise<unknown>, msg: string) {
  let blocked = false;
  let code: string | undefined;
  try {
    await run();
  } catch (err) {
    blocked = true;
    code = (err as { code?: string }).code;
  }
  assert(blocked, msg);
  assert(code === "ITEM_LOCKED" || code === "SCAM_NEEDS_PACKETS" || code === "INSUFFICIENT_DATA" || code === "INSUFFICIENT_CARDS" || code === "INSUFFICIENT_VIRUSES" || code == null, `${msg} code ${code}`);
}

async function makeAccount(tag: string): Promise<{ id: string; nick: string }> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-lock-${tag}-${stamp}@example.com`;
  const nick = `Lk${tag}${stamp}`.slice(0, 20);
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash) VALUES ($1, $2) RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(
    `INSERT INTO player_state (account_id, money, memory_cap, memory_used, has_server)
     VALUES ($1, 500000, 20000, 0, TRUE)`,
    [id],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [id, nick],
  );
  await markGamberoTutorialDone(id);
  await closeDailyMissions(id);
  return { id, nick };
}

async function main() {
  const seller = await makeAccount("a");
  const buyer = await makeAccount("b");
  for (const app of ["bigblackmarket", "h4ck", "mail", "virus"] as const) {
    await installStoreApp(seller.id, app);
    await installStoreApp(buyer.id, app);
  }

  const cardId = AMARKET_SERIES[0]!.cards[0]!.id;
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 20, 'steal', TRUE, TRUE)`,
    [seller.id],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = 20 WHERE account_id = $1`,
    [seller.id],
  );
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 2, 0)`,
    [seller.id, cardId],
  );
  const { rows: virusRows } = await pool.query<{ id: string }>(
    `INSERT INTO viruses (
       creator_account_id, owner_account_id, virus_type, status
     ) VALUES ($1, $1, 'data_siphon', 'ready')
     RETURNING id`,
    [seller.id],
  );
  const virusId = virusRows[0]!.id;

  await setInventoryLock(seller.id, {
    kind: "data",
    subjectKind: "npc",
    subjectId: "npc-duna-the-dog",
    locked: true,
  });
  await setInventoryLock(seller.id, {
    kind: "card",
    cardId,
    locked: true,
  });
  await setInventoryLock(seller.id, {
    kind: "virus",
    virusId,
    locked: true,
  });

  assert(
    (await sumUsableScamQtyOnSubject(seller.id, "npc", "npc-duna-the-dog")) ===
      0,
    "locked data is not free for scam",
  );

  await expectLocked(
    () => sellSubjectQtyToNpc(seller.id, "npc", "npc-duna-the-dog", 1),
    "locked data cannot be sold now",
  );
  await expectLocked(
    () =>
      createMarketListingFromSubject(
        seller.id,
        "npc",
        "npc-duna-the-dog",
        1,
        100,
      ),
    "locked data cannot be listed",
  );
  await expectLocked(
    () =>
      startHack(seller.id, {
        hackType: "scam",
        targetKind: "npc",
        targetId: "npc-duna-the-dog",
        packetQty: 1,
      }),
    "locked data cannot start scam",
  );
  await expectLocked(
    () =>
      sendMail(seller.id, {
        toNick: buyer.nick,
        title: "Locked data",
        dataSubjectKind: "npc",
        dataSubjectId: "npc-duna-the-dog",
        dataQty: 1,
      }),
    "locked data cannot be mailed",
  );
  await expectLocked(
    () => createAmarketListing(seller.id, cardId, 1, 100),
    "locked card cannot be listed",
  );
  await expectLocked(
    () =>
      sendMail(seller.id, {
        toNick: buyer.nick,
        title: "Locked card",
        cardId,
        cardQty: 1,
      }),
    "locked card cannot be mailed",
  );
  await expectLocked(
    () => listVirusOnMarket(seller.id, virusId, 100),
    "locked virus cannot be listed",
  );
  const { rows: camouflagePackets } = await pool.query<{ id: string }>(
    `SELECT id FROM data_packets WHERE owner_account_id = $1 LIMIT 1`,
    [seller.id],
  );
  const camouflagePacketId = camouflagePackets[0]!.id;
  await expectLocked(
    () =>
      startVirusCamouflage(seller.id, {
        virusId,
        disguiseKind: "data",
        packetId: camouflagePacketId,
        dataQty: 1,
      }),
    "locked virus cannot be camouflaged",
  );
  await expectLocked(
    () =>
      sendMail(seller.id, {
        toNick: buyer.nick,
        title: "Locked virus",
        virusId,
      }),
    "locked virus cannot be mailed",
  );

  await setInventoryLock(seller.id, {
    kind: "data",
    subjectKind: "npc",
    subjectId: "npc-duna-the-dog",
    locked: false,
  });
  const listing = await createMarketListingFromSubject(
    seller.id,
    "npc",
    "npc-duna-the-dog",
    2,
    200,
  );
  await setInventoryLock(seller.id, {
    kind: "data",
    subjectKind: "npc",
    subjectId: "npc-duna-the-dog",
    locked: true,
  });
  await expectLocked(
    () => buyMarketListing(buyer.id, listing.id),
    "buy of listed locked data is refused while seller still owns it",
  );

  await setInventoryLock(seller.id, {
    kind: "data",
    subjectKind: "npc",
    subjectId: "npc-duna-the-dog",
    locked: false,
  });
  await buyMarketListing(buyer.id, listing.id);

  await setInventoryLock(seller.id, { kind: "card", cardId, locked: false });
  await createAmarketListing(seller.id, cardId, 1, 50);
  await setInventoryLock(seller.id, { kind: "virus", virusId, locked: false });
  await listVirusOnMarket(seller.id, virusId, 50);

  const sold = await sellSubjectQtyToNpc(
    seller.id,
    "npc",
    "npc-duna-the-dog",
    1,
  );
  assert(sold.qty === 1, "unlocked data can be sold");

  console.log("SMOKE OK: inventory item lock");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await pool.end();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
