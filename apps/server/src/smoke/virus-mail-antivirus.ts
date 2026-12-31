/**
 * Mail, Virus, Antivirus: install, craft data gate, mail send, scan pricing.
 */
import "dotenv/config";
import {
  ANTIVIRUS_PRICE,
  MAIL_PRICE,
  VIRUS_CREATE_DATA_COST,
  VIRUS_PRICE,
  antivirusScanCost,
} from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import { getAntivirusStatus } from "../economy/antivirus.js";
import {
  downloadMailAttachments,
  getMailStatus,
  markMailRead,
  sendMail,
} from "../economy/mail.js";
import { installStoreApp } from "../economy/store.js";
import { getAmarketStatus } from "../economy/amarket.js";
import { getMarketStatus } from "../economy/market.js";
import {
  completeDueVirusWork,
  getVirusStatus,
  cancelVirusListing,
  listVirusOnMarket,
  startVirusCamouflage,
  startVirusCraft,
} from "../economy/virus.js";
import { applyPoliceRaid } from "../economy/police.js";
import { cancelHack, startHack } from "../h4ck/service.js";
import { searchTargetsFor } from "../h4ck/targets.js";
import {
  closeDailyMissions,
  markGamberoTutorialDone,
} from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<{ id: string; nick: string }> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-vma-${tag}-${stamp}@example.com`;
  const nick = `vma${tag}${stamp}`.slice(0, 20);
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id, money) VALUES ($1, 0)`, [
    id,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower)
     VALUES ($1, $2, lower($2))`,
    [id, nick],
  );
  await markGamberoTutorialDone(id);
  await closeDailyMissions(id);
  return { id, nick };
}

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function main() {
  const a = await makeAccount("a");
  const b = await makeAccount("b");
  await fund(a.id, 1_000_000);
  await fund(b.id, 1_000_000);

  const mailInstall = await installStoreApp(a.id, "mail");
  assert(mailInstall.paid === MAIL_PRICE, "Mail is free");
  await installStoreApp(b.id, "mail");

  const virusInstall = await installStoreApp(a.id, "virus");
  assert(virusInstall.paid === VIRUS_PRICE, "Virus Store price");
  const avInstall = await installStoreApp(a.id, "antivirus");
  assert(avInstall.paid === ANTIVIRUS_PRICE, "Antivirus Store price");
  await installStoreApp(a.id, "bigblackmarket");
  await installStoreApp(b.id, "bigblackmarket");

  const dunaChoice = (qty: number) => [
    { subjectKind: "npc" as const, subjectId: "npc-duna-the-dog", qty },
  ];

  let craftBlocked = false;
  try {
    await startVirusCraft(a.id, "data_siphon", dunaChoice(VIRUS_CREATE_DATA_COST));
  } catch {
    craftBlocked = true;
  }
  assert(craftBlocked, "craft needs 5000 data");

  let missingChoice = false;
  try {
    await startVirusCraft(a.id, "data_siphon", []);
  } catch {
    missingChoice = true;
  }
  assert(missingChoice, "craft needs a data choice");

  await pool.query(
    `UPDATE player_state SET memory_cap = 20000, memory_used = 6200 WHERE account_id = $1`,
    [a.id],
  );
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES
       ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 3000, 'steal', TRUE, TRUE),
       ($1, 'npc', 'npc-softpay', 'SoftPay', 2500, 'steal', TRUE, TRUE),
       ($1, 'npc', 'npc-listed', 'ListedTarget', 400, 'steal', TRUE, TRUE),
       ($1, 'npc', 'npc-reserved', 'ReservedTarget', 300, 'steal', TRUE, TRUE)`,
    [a.id],
  );
  const { rows: listedRows } = await pool.query<{ id: string }>(
    `SELECT id FROM data_packets
     WHERE owner_account_id = $1 AND subject_id = 'npc-listed'`,
    [a.id],
  );
  await pool.query(
    `INSERT INTO market_listings (
       seller_account_id, packet_id, subject_kind, subject_id, subject_label,
       data_qty, price, status, expires_at
     ) VALUES ($1, $2, 'npc', 'npc-listed', 'ListedTarget', 400, 100, 'active', now() + interval '7 days')`,
    [a.id, listedRows[0]!.id],
  );
  await pool.query(
    `UPDATE data_packets
     SET reserved_by_virus_id = gen_random_uuid()
     WHERE owner_account_id = $1 AND subject_id = 'npc-reserved'`,
    [a.id],
  );

  const beforeCraft = await getVirusStatus(a.id);
  assert(
    beforeCraft.craftData.some(
      (row) => row.subjectId === "npc-duna-the-dog" && row.qty === 3000,
    ),
    "craft lists free DunaTheDog data",
  );
  assert(
    !beforeCraft.craftData.some((row) => row.subjectId === "npc-listed"),
    "listed data is not free to craft",
  );
  assert(
    !beforeCraft.craftData.some((row) => row.subjectId === "npc-reserved"),
    "reserved data is not free to craft",
  );

  let shortChoice = false;
  try {
    await startVirusCraft(a.id, "data_siphon", dunaChoice(3000));
  } catch {
    shortChoice = true;
  }
  assert(shortChoice, "craft refuses a quantity below 5000");

  let listedChoice = false;
  try {
    await startVirusCraft(a.id, "data_siphon", [
      { subjectKind: "npc", subjectId: "npc-listed", qty: 400 },
      { subjectKind: "npc", subjectId: "npc-duna-the-dog", qty: 3000 },
      { subjectKind: "npc", subjectId: "npc-softpay", qty: 1600 },
    ]);
  } catch {
    listedChoice = true;
  }
  assert(listedChoice, "craft refuses listed data");

  let reservedChoice = false;
  try {
    await startVirusCraft(a.id, "data_siphon", [
      { subjectKind: "npc", subjectId: "npc-reserved", qty: 300 },
      { subjectKind: "npc", subjectId: "npc-duna-the-dog", qty: 3000 },
      { subjectKind: "npc", subjectId: "npc-softpay", qty: 1700 },
    ]);
  } catch {
    reservedChoice = true;
  }
  assert(reservedChoice, "craft refuses reserved data");

  const crafted = await startVirusCraft(a.id, "data_siphon", [
    { subjectKind: "npc", subjectId: "npc-duna-the-dog", qty: 3000 },
    { subjectKind: "npc", subjectId: "npc-softpay", qty: 2000 },
  ]);
  assert(crafted.crafting.length === 1, "craft started");
  const leftoverSoft = await pool.query<{ qty: number }>(
    `SELECT COALESCE(SUM(qty), 0)::int AS qty FROM data_packets
     WHERE owner_account_id = $1 AND subject_id = 'npc-softpay'`,
    [a.id],
  );
  assert(leftoverSoft.rows[0]?.qty === 500, "craft uses only the chosen SoftPay quantity");
  const leftoverDuna = await pool.query<{ qty: number }>(
    `SELECT COALESCE(SUM(qty), 0)::int AS qty FROM data_packets
     WHERE owner_account_id = $1 AND subject_id = 'npc-duna-the-dog'`,
    [a.id],
  );
  assert(leftoverDuna.rows[0]?.qty === 0, "craft consumes the chosen DunaTheDog data");
  await pool.query(
    `UPDATE viruses SET craft_ends_at = now() - interval '1 second'
     WHERE owner_account_id = $1 AND status = 'crafting'`,
    [a.id],
  );
  const finished = await completeDueVirusWork();
  assert(finished >= 1, "craft completed");
  const afterCraft = await getVirusStatus(a.id);
  assert(
    afterCraft.inventory.some((item) => item.status === "ready"),
    "crafted virus is ready",
  );
  const readyVirus = afterCraft.inventory.find((item) => item.status === "ready");
  assert(readyVirus, "ready virus id");
  await listVirusOnMarket(a.id, readyVirus.id, 500);
  const sellerMarket = await getAmarketStatus(a.id);
  const buyerMarket = await getAmarketStatus(b.id);
  const sellerVirusListing = sellerMarket.listings.find(
    (row) => row.id === readyVirus.id && row.listingKind === "virus",
  );
  const buyerVirusListing = buyerMarket.listings.find(
    (row) => row.id === readyVirus.id && row.listingKind === "virus",
  );
  assert(sellerVirusListing?.mine, "seller sees own virus listing");
  assert(buyerVirusListing && !buyerVirusListing.mine, "buyer sees virus listing");
  await cancelVirusListing(a.id, readyVirus.id);
  const afterCancel = await getVirusStatus(a.id);
  assert(
    afterCancel.inventory.some(
      (item) => item.id === readyVirus.id && item.status === "ready",
    ),
    "cancelled virus listing is ready again",
  );
  const camoPacket = afterCraft.packets.find(
    (packet) => packet.subjectLabel === "SoftPay" && packet.qty >= 1,
  );
  assert(camoPacket, "leftover SoftPay packet for camouflage");
  await fund(a.id, 1_000_000);
  const camouflaged = await startVirusCamouflage(a.id, {
    virusId: readyVirus.id,
    disguiseKind: "data",
    packetId: camoPacket.id,
    dataQty: 1,
  });
  assert(
    camouflaged.inventory.some(
      (item) => item.id === readyVirus.id && item.status === "camouflaging",
    ),
    "camouflage still starts from a chosen packet",
  );
  await pool.query(
    `UPDATE viruses SET camouflage_ends_at = now() - interval '1 second'
     WHERE id = $1`,
    [readyVirus.id],
  );
  await completeDueVirusWork();
  const afterCamo = await getVirusStatus(a.id);
  assert(
    afterCamo.inventory.every((item) => item.id !== readyVirus.id),
    "new camouflage consumes the virus",
  );
  assert(
    afterCamo.infectedObjects.some(
      (item) => item.kind === "data" && item.qty === 1,
    ),
    "camouflager sees the infected data group",
  );
  const camouflagerMail = await getMailStatus(a.id);
  assert(
    camouflagerMail.packets.some(
      (packet) => packet.infected && packet.qty === 1,
    ),
    "camouflager Mail lists the infected data group",
  );
  const camouflagerMarket = await getMarketStatus(a.id);
  assert(
    camouflagerMarket.listablePackets.some((packet) => packet.infected),
    "camouflager Inventory marks the infected data group",
  );
  const recipientMarket = await getMarketStatus(b.id);
  assert(
    recipientMarket.listablePackets.every((packet) => !packet.infected),
    "another player Inventory does not mark infection",
  );

  await pool.query(
    `UPDATE data_packets SET backed_up = TRUE WHERE owner_account_id = $1`,
    [a.id],
  );
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES
       ($1, 'npc', 'npc-cafe-wifi', 'CafeWiFi', 8, 'steal', TRUE, TRUE),
       ($1, 'npc', 'npc-library-wifi', 'LibraryWifi', 5, 'steal', TRUE, TRUE)`,
    [a.id],
  );
  const { rows: raidVirusRows } = await pool.query<{ id: string }>(
    `INSERT INTO viruses (
       creator_account_id, owner_account_id, virus_type, status,
       camouflage_object_rule
     ) VALUES ($1, $1, 'thin_loot', 'ready', TRUE)
     RETURNING id`,
    [a.id],
  );
  const raidVirusId = raidVirusRows[0]!.id;
  const raidPacket = await pool.query<{ id: string }>(
    `SELECT id FROM data_packets
     WHERE owner_account_id = $1 AND subject_id = 'npc-cafe-wifi'`,
    [a.id],
  );
  await fund(a.id, 1_000_000);
  await startVirusCamouflage(a.id, {
    virusId: raidVirusId,
    disguiseKind: "data",
    packetId: raidPacket.rows[0]!.id,
    dataQty: 8,
  });
  const raidClient = await pool.connect();
  try {
    await raidClient.query("BEGIN");
    await raidClient.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [a.id],
    );
    const raid = await applyPoliceRaid(raidClient, a.id);
    await raidClient.query("COMMIT");
    assert(
      raid.confiscatedQty >= 13,
      "raid seizes unprotected free data and camouflage data",
    );
  } catch (err) {
    await raidClient.query("ROLLBACK");
    throw err;
  } finally {
    raidClient.release();
  }
  const reservedAfterRaid = await pool.query<{ qty: number }>(
    `SELECT COALESCE(SUM(qty), 0)::int AS qty FROM data_packets
     WHERE owner_account_id = $1 AND reserved_by_virus_id = $2`,
    [a.id, raidVirusId],
  );
  assert(
    reservedAfterRaid.rows[0]?.qty === 0,
    "police raid seizes data reserved by camouflage when it is not in Backup",
  );
  await pool.query(
    `UPDATE player_state SET police_lock_until = NULL WHERE account_id = $1`,
    [a.id],
  );
  await pool.query(
    `UPDATE viruses SET camouflage_ends_at = now() - interval '1 second'
     WHERE id = $1`,
    [raidVirusId],
  );
  await completeDueVirusWork();
  const { rows: raidVirusAfter } = await pool.query<{ status: string }>(
    `SELECT status FROM viruses WHERE id = $1`,
    [raidVirusId],
  );
  assert(
    raidVirusAfter[0]?.status === "consumed",
    "camouflage consumes the virus when the raid removed the data",
  );
  const afterRaidCamo = await getVirusStatus(a.id);
  assert(
    afterRaidCamo.inventory.every((item) => item.id !== raidVirusId),
    "consumed virus does not return to inventory after the raid",
  );
  assert(
    afterRaidCamo.infectedObjects.every(
      (item) => !(item.kind === "data" && item.qty === 8),
    ),
    "seized camouflage data do not become an infected object",
  );

  const { rows: missingVirusRows } = await pool.query<{ id: string }>(
    `INSERT INTO viruses (
       creator_account_id, owner_account_id, virus_type, status,
       camouflage_object_rule, disguise_kind, disguise_data_qty,
       disguise_subject_kind, disguise_subject_id, disguise_subject_label,
       camouflage_started_at, camouflage_ends_at
     ) VALUES (
       $1, $1, 'slow_hack', 'camouflaging', TRUE, 'data', 3,
       'npc', 'npc-library-wifi', 'LibraryWifi',
       now() - interval '5 hours', now() - interval '1 second'
     )
     RETURNING id`,
    [a.id],
  );
  const missingVirusId = missingVirusRows[0]!.id;
  await completeDueVirusWork();
  const { rows: missingAfter } = await pool.query<{ status: string }>(
    `SELECT status FROM viruses WHERE id = $1`,
    [missingVirusId],
  );
  assert(
    missingAfter[0]?.status === "consumed",
    "camouflage without the object consumes the virus",
  );
  const { rows: dropRows } = await pool.query<{ kind: string; detail: { source?: string } }>(
    `SELECT kind, detail FROM amarket_audit_log
     WHERE account_id = $1 AND kind = 'play_drop'`,
    [a.id],
  );
  assert(
    dropRows.every((row) => row.detail.source === "virus_create"),
    "virus craft uses the shared play drop",
  );

  const mail = await sendMail(a.id, {
    toNick: b.nick,
    title: "Smoke hello",
    body: "Hello from smoke",
    money: 25,
  });
  assert(mail.sent.length >= 1, "mail sent");
  const inbox = await getMailStatus(b.id);
  const receivedMail = inbox.inbox.find((m) => m.title === "Smoke hello");
  assert(receivedMail, "mail received");
  assert(receivedMail.body === "", "closed mail hides the body");
  const { rows: moneyBeforeOpen } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [b.id],
  );
  assert(
    Number(moneyBeforeOpen[0]?.money ?? 0) === 1_000_000,
    "unopened mail does not credit money",
  );
  await markMailRead(b.id, receivedMail.id);
  const opened = await getMailStatus(b.id);
  const openedMail = opened.inbox.find((m) => m.id === receivedMail.id);
  assert(openedMail?.body === "Hello from smoke", "opened mail shows the body");
  assert(openedMail?.attachmentsPending, "opened mail still holds attachments");
  await downloadMailAttachments(b.id, receivedMail.id);
  const { rows: moneyAfterDownload } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [b.id],
  );
  assert(
    Number(moneyAfterDownload[0]?.money ?? 0) === 1_000_025,
    "download credits mailed money",
  );

  const virusStatus = await getVirusStatus(a.id);
  assert(virusStatus.installed, "virus installed");
  const av = await getAntivirusStatus(a.id);
  assert(av.installed, "antivirus installed");
  const { rows: scanState } = await pool.query<{
    has_server: boolean;
    memory_level: number;
    power_level: number;
    speed_level: number;
    security_level: number;
    loot_level: number;
  }>(
    `SELECT has_server, memory_level, power_level, speed_level, security_level,
            loot_level
     FROM player_state WHERE account_id = $1`,
    [a.id],
  );
  const expectedScan = antivirusScanCost(Boolean(scanState[0]?.has_server), {
    memoryLevel: scanState[0]?.memory_level ?? 0,
    powerLevel: scanState[0]?.power_level ?? 0,
    speedLevel: scanState[0]?.speed_level ?? 0,
    securityLevel: scanState[0]?.security_level ?? 0,
    lootLevel: scanState[0]?.loot_level ?? 0,
  });
  assert(expectedScan != null && expectedScan > 0, "scan list price exists");
  assert(
    av.scanCost === expectedScan,
    "scan list price matches cheapest upgrade",
  );
  assert(av.scanCostNow != null && av.scanCostNow > 0, "scan has a price");
  assert(av.cheapestUpgrade != null, "cheapest ServerHub upgrade is listed");
  assert(
    av.removeCost === av.scanCost,
    "remove list price matches scan list price",
  );
  assert(
    av.removeCostNow === av.scanCostNow,
    "remove price now matches scan price now",
  );

  await installStoreApp(a.id, "h4ck");
  await pool.query(
    `UPDATE player_state
     SET newbie_shield_ended = TRUE, has_server = TRUE, speed_level = 1,
         power_level = 1, memory_cap = 10000, memory_used = 0
     WHERE account_id = $1`,
    [a.id],
  );
  await pool.query(
    `UPDATE player_state SET newbie_shield_ended = TRUE WHERE account_id = $1`,
    [b.id],
  );

  const jobMs = (job: { startedAt: string; endsAt: string }) =>
    new Date(job.endsAt).getTime() - new Date(job.startedAt).getTime();

  const stealNpc = () =>
    startHack(a.id, {
      hackType: "steal_data",
      targetId: "npc-duna-the-dog",
      targetKind: "npc",
    });

  const baseline = await stealNpc();
  const baselineMs = jobMs(baseline);
  await cancelHack(a.id, baseline.id);

  await pool.query(
    `INSERT INTO virus_infections (
       creator_account_id, infector_account_id, victim_account_id, virus_type
     ) VALUES ($1, $1, $2, 'slow_hack')`,
    [b.id, a.id],
  );
  const slowed = await stealNpc();
  const slowedMs = jobMs(slowed);
  assert(
    Math.abs(slowedMs - Math.round(baselineMs * 1.1)) <= 2_000,
    `Slow Hack lengthens the infected player's hack (got ${slowedMs}, base ${baselineMs})`,
  );
  await cancelHack(a.id, slowed.id);

  await pool.query(
    `INSERT INTO virus_infections (
       creator_account_id, infector_account_id, victim_account_id, virus_type
     ) VALUES ($1, $1, $2, 'dull_hack')`,
    [b.id, a.id],
  );
  const dulled = await stealNpc();
  assert(
    Math.abs(dulled.successChance - Math.max(0, baseline.successChance - 0.05)) <
      0.002,
    `Dull Hack lowers the infected player's success (got ${dulled.successChance}, base ${baseline.successChance})`,
  );
  await cancelHack(a.id, dulled.id);

  const search = await searchTargetsFor(a.id, {
    category: "person",
    q: "DunaTheDog",
    limit: 10,
  });
  const duna = search.results.find((row) => row.id === "npc-duna-the-dog");
  assert(duna?.estimates?.steal_data, "DunaTheDog steal estimate exists");
  assert(
    Math.abs(duna.estimates.steal_data.durationMs - slowedMs) <= 2_000,
    "target list estimate uses the attacker's Slow Hack",
  );
  assert(
    Math.abs(duna.estimates.steal_data.successChance - dulled.successChance) <
      0.002,
    "target list estimate uses the attacker's Dull Hack",
  );

  await pool.query(
    `INSERT INTO virus_infections (
       creator_account_id, infector_account_id, victim_account_id, virus_type
     ) VALUES ($1, $1, $2, 'slow_hack'), ($1, $1, $2, 'dull_hack')`,
    [a.id, b.id],
  );

  const healthy = await makeAccount("c");
  await fund(healthy.id, 1_000_000);
  await installStoreApp(healthy.id, "h4ck");
  await pool.query(
    `UPDATE player_state
     SET newbie_shield_ended = TRUE, has_server = TRUE, speed_level = 1,
         power_level = 1, memory_cap = 10000, memory_used = 0
     WHERE account_id = $1`,
    [healthy.id],
  );
  const healthyHack = await startHack(healthy.id, {
    hackType: "steal_data",
    targetId: b.id,
    targetKind: "player",
  });
  const healthyMs = jobMs(healthyHack);
  await cancelHack(healthy.id, healthyHack.id);
  await pool.query(
    `UPDATE virus_infections SET active = FALSE, removed_at = now()
     WHERE victim_account_id = $1`,
    [b.id],
  );
  const healthyAfter = await startHack(healthy.id, {
    hackType: "steal_data",
    targetId: b.id,
    targetKind: "player",
  });
  assert(
    Math.abs(jobMs(healthyAfter) - healthyMs) <= 2_000,
    "Slow Hack on the victim must not lengthen hacks against them",
  );
  assert(
    healthyHack.successChance === healthyAfter.successChance,
    "Dull Hack on the victim must not lower hacks against them",
  );
  await cancelHack(healthy.id, healthyAfter.id);

  await pool.query(
    `UPDATE player_state
     SET memory_cap = 10000, memory_used = 8
     WHERE account_id = $1`,
    [a.id],
  );
  await pool.query(
    `UPDATE player_state
     SET memory_cap = 10000, memory_used = 0
     WHERE account_id = $1`,
    [b.id],
  );
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES
       ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 3, 'steal', TRUE, TRUE),
       ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 5, 'steal', TRUE, TRUE)`,
    [a.id],
  );
  const grouped = await getMailStatus(a.id);
  const dunaPackets = grouped.packets.filter(
    (packet) => packet.subjectId === "npc-duna-the-dog",
  );
  assert(dunaPackets.length === 1, "Mail lists one row per subject");
  assert(dunaPackets[0]?.qty === 8, "Mail groups DunaTheDog data quantity");
  const afterDataMail = await sendMail(a.id, {
    toNick: b.nick,
    title: "Smoke data",
    body: "Data from smoke",
    dataSubjectKind: "npc",
    dataSubjectId: "npc-duna-the-dog",
    dataQty: 6,
  });
  const leftover = afterDataMail.packets.find(
    (packet) => packet.subjectId === "npc-duna-the-dog",
  );
  assert(leftover?.qty === 2, "Mail send draws quantity across grouped packets");
  const held = await pool.query<{ qty: number }>(
    `SELECT COALESCE(SUM(qty), 0)::int AS qty FROM data_packets
     WHERE owner_account_id = $1 AND subject_id = $2`,
    [b.id, "npc-duna-the-dog"],
  );
  assert(held.rows[0]?.qty === 0, "unopened mail does not give data");
  const dataInbox = await getMailStatus(b.id);
  const dataMail = dataInbox.inbox.find((m) => m.title === "Smoke data");
  assert(dataMail, "data mail received");
  await markMailRead(b.id, dataMail.id);
  await downloadMailAttachments(b.id, dataMail.id);
  const received = await pool.query<{ qty: number }>(
    `SELECT COALESCE(SUM(qty), 0)::int AS qty FROM data_packets
     WHERE owner_account_id = $1 AND subject_id = $2`,
    [b.id, "npc-duna-the-dog"],
  );
  assert(received.rows[0]?.qty === 6, "recipient gets the mailed data quantity");

  console.log("virus-mail-antivirus smoke ok");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
