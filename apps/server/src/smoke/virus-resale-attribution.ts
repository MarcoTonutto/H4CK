/**
 * Creator A sells a ready virus to B. B camouflages and sells the trap to C.
 * Antivirus names B. Siphon loot goes to B, not to A.
 */
import "dotenv/config";
import { VIRUS_CREATE_DATA_COST, virusMoneyStealAmount } from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import {
  completeDueAntivirusScans,
  getAntivirusStatus,
  startAntivirusScan,
} from "../economy/antivirus.js";
import { buyMarketListing, createMarketListing } from "../economy/market.js";
import { installStoreApp } from "../economy/store.js";
import {
  buyVirusListing,
  completeDueVirusWork,
  getVirusStatus,
  listVirusOnMarket,
  startVirusCamouflage,
  startVirusCraft,
} from "../economy/virus.js";
import { runVirusSiphons } from "../economy/virusEffects.js";
import {
  closeDailyMissions,
  markGamberoTutorialDone,
} from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<{ id: string; nick: string }> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-vra-${tag}-${stamp}@example.com`;
  const nick = `vra${tag}${stamp}`.slice(0, 20);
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
  await pool.query(
    `UPDATE player_state
     SET newbie_shield_ended = TRUE,
         memory_cap = 20000,
         memory_used = 0,
         money = 2000000
     WHERE account_id = $1`,
    [id],
  );
  return { id, nick };
}

async function giveCraftData(accountId: string, qty: number): Promise<void> {
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', $2, 'steal', TRUE, TRUE)`,
    [accountId, qty],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = memory_used + $2 WHERE account_id = $1`,
    [accountId, qty],
  );
}

async function moneyOf(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Number(rows[0]?.money ?? 0);
}

async function virusDataQty(
  ownerId: string,
  victimId: string,
): Promise<number> {
  const { rows } = await pool.query<{ qty: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS qty
     FROM data_packets
     WHERE owner_account_id = $1
       AND subject_kind = 'player'
       AND subject_id = $2
       AND source = 'virus'`,
    [ownerId, victimId],
  );
  return Number(rows[0]?.qty ?? 0);
}

async function main() {
  const creator = await makeAccount("a");
  const seller = await makeAccount("b");
  const victim = await makeAccount("c");

  await installStoreApp(creator.id, "virus");
  await installStoreApp(creator.id, "bigblackmarket");
  await installStoreApp(seller.id, "virus");
  await installStoreApp(seller.id, "bigblackmarket");
  await installStoreApp(victim.id, "bigblackmarket");
  await installStoreApp(victim.id, "antivirus");

  await giveCraftData(creator.id, VIRUS_CREATE_DATA_COST);
  await giveCraftData(seller.id, 1);

  await startVirusCraft(creator.id, "cash_siphon", [
    {
      subjectKind: "npc",
      subjectId: "npc-duna-the-dog",
      qty: VIRUS_CREATE_DATA_COST,
    },
  ]);
  await pool.query(
    `UPDATE viruses SET craft_ends_at = now() - interval '1 second'
     WHERE owner_account_id = $1 AND status = 'crafting'`,
    [creator.id],
  );
  await completeDueVirusWork();
  const crafted = await getVirusStatus(creator.id);
  const ready = crafted.inventory.find((item) => item.status === "ready");
  assert(ready, "creator has a ready virus");
  assert(ready.creatorAccountId === creator.id, "creator stays the maker");

  await listVirusOnMarket(creator.id, ready.id, 400);
  const soldToSeller = await buyVirusListing(seller.id, ready.id, "market");
  assert(soldToSeller, "seller buys the ready virus");
  const { rows: owned } = await pool.query<{
    creator_account_id: string;
    owner_account_id: string;
    status: string;
    camouflaged_at: Date | null;
  }>(
    `SELECT creator_account_id, owner_account_id, status, camouflaged_at
     FROM viruses WHERE id = $1`,
    [ready.id],
  );
  assert(owned[0]?.owner_account_id === seller.id, "buyer owns the ready virus");
  assert(
    owned[0]?.creator_account_id === creator.id,
    "ready virus keeps the original creator",
  );
  assert(owned[0]?.status === "ready", "uncamouflaged sale does not infect");
  const { rows: noInfectionYet } = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM virus_infections
     WHERE victim_account_id = $1 AND active = TRUE`,
    [seller.id],
  );
  assert(Number(noInfectionYet[0]?.n ?? 0) === 0, "buying a ready virus does not infect");

  const sellerStatus = await getVirusStatus(seller.id);
  const camoPacket = sellerStatus.packets.find(
    (packet) => packet.subjectLabel === "DunaTheDog" && packet.qty >= 1,
  );
  assert(camoPacket, "seller has data to camouflage");
  await startVirusCamouflage(seller.id, {
    virusId: ready.id,
    disguiseKind: "data",
    packetId: camoPacket.id,
    dataQty: 1,
  });
  await pool.query(
    `UPDATE viruses SET camouflage_ends_at = now() - interval '1 second'
     WHERE id = $1`,
    [ready.id],
  );
  await completeDueVirusWork();

  const { rows: infectedPackets } = await pool.query<{
    id: string;
    infection_creator_account_id: string;
    infection_camouflager_account_id: string;
  }>(
    `SELECT id, infection_creator_account_id, infection_camouflager_account_id
     FROM data_packets
     WHERE owner_account_id = $1 AND infection_active = TRUE`,
    [seller.id],
  );
  const trap = infectedPackets[0];
  assert(trap, "camouflage leaves an infected data group");
  assert(
    trap.infection_creator_account_id === creator.id,
    "infected group still records the original creator",
  );
  assert(
    trap.infection_camouflager_account_id === seller.id,
    "infected group records the camouflager",
  );

  const listing = await createMarketListing(seller.id, trap.id, 50);
  await buyMarketListing(victim.id, listing.id);

  const { rows: infections } = await pool.query<{
    creator_account_id: string;
    infector_account_id: string;
    victim_account_id: string;
    virus_type: string;
  }>(
    `SELECT creator_account_id, infector_account_id, victim_account_id, virus_type
     FROM virus_infections
     WHERE victim_account_id = $1 AND active = TRUE`,
    [victim.id],
  );
  assert(infections.length === 1, "victim is infected once");
  assert(
    infections[0]?.creator_account_id === creator.id,
    "infection still records the original creator",
  );
  assert(
    infections[0]?.infector_account_id === seller.id,
    "infection records the player who sold the trap",
  );
  assert(infections[0]?.virus_type === "cash_siphon", "infection keeps the virus type");

  const sellerInfections = await getVirusStatus(seller.id);
  assert(
    sellerInfections.outgoingInfections.some(
      (row) => row.victimAccountId === victim.id,
    ),
    "camouflager sees the outgoing infection",
  );
  const creatorInfections = await getVirusStatus(creator.id);
  assert(
    creatorInfections.outgoingInfections.every(
      (row) => row.victimAccountId !== victim.id,
    ),
    "original creator does not list an infection they did not deliver",
  );

  await startAntivirusScan(victim.id);
  await pool.query(
    `UPDATE antivirus_scans
     SET ends_at = now() - interval '1 second'
     WHERE account_id = $1 AND status = 'running'`,
    [victim.id],
  );
  await completeDueAntivirusScans();
  const scan = await getAntivirusStatus(victim.id);
  assert(scan.findings && scan.findings.length === 1, "scan finds the virus");
  assert(
    scan.findings[0]?.creatorNick === seller.nick,
    "scan names the player who sold the trap",
  );
  assert(
    scan.findings[0]?.creatorNick !== creator.nick,
    "scan does not name the original creator",
  );
  assert(
    scan.removeCost === scan.scanCost,
    "removing a virus costs the same list price as a scan",
  );
  assert(
    scan.removeCostNow === scan.scanCostNow,
    "removing a virus costs the same price now as a scan",
  );

  await startAntivirusScan(victim.id);
  const duringRescan = await getAntivirusStatus(victim.id);
  assert(duringRescan.scan?.status === "running", "second scan is running");
  assert(
    duringRescan.findings && duringRescan.findings.length === 1,
    "old scan findings stay visible while the new scan runs",
  );
  assert(
    duringRescan.findings[0]?.creatorNick === seller.nick,
    "old findings still name the player who sold the trap",
  );
  await pool.query(
    `UPDATE antivirus_scans
     SET ends_at = now() - interval '1 second'
     WHERE account_id = $1 AND status = 'running'`,
    [victim.id],
  );
  await completeDueAntivirusScans();
  const afterRescan = await getAntivirusStatus(victim.id);
  assert(
    afterRescan.findings && afterRescan.findings.length === 1,
    "new scan replaces findings when it finishes",
  );

  const victimMoneyBefore = await moneyOf(victim.id);
  const creatorMoneyBefore = await moneyOf(creator.id);
  const sellerMoneyBefore = await moneyOf(seller.id);
  const expectedTake = virusMoneyStealAmount(victimMoneyBefore);
  assert(expectedTake > 0, "victim has money for Cash Siphon");
  await pool.query(
    `INSERT INTO world_state (key, value, updated_at)
     VALUES ('virus_siphon_slot', '1970-01-01T00:00:00.000Z', now())
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = now()`,
  );
  await runVirusSiphons();
  const victimMoneyAfter = await moneyOf(victim.id);
  const creatorMoneyAfter = await moneyOf(creator.id);
  const sellerMoneyAfter = await moneyOf(seller.id);
  assert(
    victimMoneyAfter === victimMoneyBefore - expectedTake,
    "Cash Siphon takes money from the victim",
  );
  assert(
    sellerMoneyAfter === sellerMoneyBefore + expectedTake,
    "Cash Siphon pays the camouflager",
  );
  assert(
    creatorMoneyAfter === creatorMoneyBefore,
    "Cash Siphon does not pay the original creator",
  );
  const again = await runVirusSiphons();
  assert(again.processed === 0, "Cash Siphon does not run twice in the same 3 hour window");
  assert(
    (await moneyOf(victim.id)) === victimMoneyAfter,
    "same window does not take money again",
  );
  await pool.query(
    `INSERT INTO world_state (key, value, updated_at)
     VALUES ('virus_siphon_slot', '1970-01-01T00:00:00.000Z', now())
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = now()`,
  );
  await pool.query(
    `UPDATE virus_infections
     SET last_siphon_slot = '1970-01-01T00:00:00.000Z'
     WHERE victim_account_id = $1 AND virus_type = 'cash_siphon' AND active = TRUE`,
    [victim.id],
  );
  const secondTake = virusMoneyStealAmount(await moneyOf(victim.id));
  const sellerBeforeSecond = await moneyOf(seller.id);
  await runVirusSiphons();
  assert(
    (await moneyOf(victim.id)) === victimMoneyAfter - secondTake,
    "Cash Siphon takes the same full share on the next 3 hour window",
  );
  assert(
    (await moneyOf(seller.id)) === sellerBeforeSecond + secondTake,
    "the next 3 hour window pays the camouflager the full share",
  );

  await pool.query(
    `INSERT INTO virus_infections (
       creator_account_id, infector_account_id, victim_account_id, virus_type
     ) VALUES ($1, $2, $3, 'data_siphon')`,
    [creator.id, seller.id, victim.id],
  );
  const creatorVirusDataBefore = await virusDataQty(creator.id, victim.id);
  const sellerVirusDataBefore = await virusDataQty(seller.id, victim.id);
  await pool.query(
    `INSERT INTO world_state (key, value, updated_at)
     VALUES ('virus_siphon_slot', '1970-01-01T00:00:00.000Z', now())
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = now()`,
  );
  await runVirusSiphons();
  const creatorVirusDataAfter = await virusDataQty(creator.id, victim.id);
  const sellerVirusDataAfter = await virusDataQty(seller.id, victim.id);
  assert(
    sellerVirusDataAfter > sellerVirusDataBefore,
    "Data Siphon copies data to the camouflager",
  );
  assert(
    creatorVirusDataAfter === creatorVirusDataBefore,
    "Data Siphon does not copy data to the original creator",
  );

  console.log("virus-resale-attribution smoke ok");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
