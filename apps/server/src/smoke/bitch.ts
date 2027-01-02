/**
 * Local smoke for B.I.T.C.H.: unlock, scan holders, prepaid continuous delete,
 * upgrades up to the highest level, early stop without refund, insufficient
 * funds, expiry, one deletion round per paid hour, and removal counted in data.
 */
import "dotenv/config";
import { mock } from "node:test";
import {
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE,
  BITCH_DELETE_UPGRADE_BASE_COST,
  BITCH_DELETE_UPGRADE_MAX_LEVEL,
  BITCH_PRICE,
  bitchContinuousDeleteHourlyFee,
  bitchContinuousDeletePrepaidCost,
  bitchDeleteNextUpgradeCost,
  bitchDeletePerHourRange,
  bitchDeleteUpgradeCost,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  countForeignHolders,
  getBitchHolders,
  getBitchStatus,
  listForeignHolders,
  setBitchContinuousDelete,
  setBitchScanEnabled,
  tickBitch,
  upgradeBitchContinuousDelete,
} from "../economy/bitch.js";
import { installStoreApp } from "../economy/store.js";

const HOUR_MS = 60 * 60 * 1000;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

function stampNick(): string {
  return `${Date.now()}`.slice(-6);
}

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function makeAccount(
  tag: string,
  nick?: string,
): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-bitch-${tag}-${stamp}@example.com`;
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
  if (nick) {
    await pool.query(
      `INSERT INTO userfaces_profiles (account_id, nick, nick_lower)
       VALUES ($1, $2, lower($2))`,
      [accountId, nick],
    );
  }
  return accountId;
}

async function plantForeignCopy(
  ownerId: string,
  subjectId: string,
  qty = 3,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory, backed_up
     ) VALUES ($1, 'player', $2, 'smoke-victim', $3, 'steal', TRUE, TRUE, TRUE)
     RETURNING id`,
    [ownerId, subjectId, qty],
  );
  await pool.query(
    `UPDATE player_state
     SET memory_used = memory_used + $2
     WHERE account_id = $1`,
    [ownerId, qty],
  );
  return rows[0]!.id;
}

async function moneyOf(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Number(rows[0]!.money);
}

async function startRun(tag: string, hours: number) {
  const owner = await makeAccount(`${tag}-owner`);
  const holder = await makeAccount(`${tag}-holder`);
  for (let i = 0; i < 25; i++) await plantForeignCopy(holder, owner, 1);
  await fund(owner, BITCH_PRICE + hours * BITCH_CONTINUOUS_DELETE_HOURLY_FEE);
  await installStoreApp(owner, "bitch");
  await setBitchContinuousDelete(owner, true, hours);
  assert((await moneyOf(owner)) === 0, `${tag}: paid ${hours}h`);
  return { owner, holder };
}

async function expectCopies(
  run: { owner: string; holder: string },
  expected: number,
  label: string,
): Promise<void> {
  const { rows } = await pool.query<{ copies: string; memory: string }>(
    `SELECT
       (SELECT count(*) FROM data_packets
         WHERE owner_account_id = $1 AND subject_id = $2)::text AS copies,
       (SELECT memory_used FROM player_state
         WHERE account_id = $1)::text AS memory`,
    [run.holder, run.owner],
  );
  const copies = Number(rows[0]!.copies);
  assert(copies === expected, `${label}: ${copies} copies, not ${expected}`);
  assert(Number(rows[0]!.memory) === expected, `${label}: holder memory`);
}

async function expectOff(accountId: string, label: string): Promise<void> {
  const status = await getBitchStatus(accountId);
  assert(!status.continuousDeleteEnabled, `${label}: still on`);
}

/** Moves only the application clock; no database row is edited by hand. */
async function checkHourlyRounds(): Promise<void> {
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  // Top of the level 0 range: every round removes exactly 5 copies.
  mock.method(Math, "random", () => 0.999999);
  const seconds = (n: number) => mock.timers.tick(n * 1000);

  const single = await startRun("one-hour", 1);
  seconds(3599);
  await tickBitch();
  await expectCopies(single, 25, "1h run before the hour ends");
  seconds(8);
  await tickBitch();
  await expectCopies(single, 20, "1h run at expiry");
  await expectOff(single.owner, "1h run");
  seconds(3600);
  await tickBitch();
  await expectCopies(single, 20, "1h run after expiry");

  // Worker ticks land a few uneven seconds after each paid hour.
  const three = await startRun("three-hours", 3);
  seconds(3614);
  await tickBitch();
  await expectCopies(three, 20, "3h run, hour 1");
  seconds(3591);
  await tickBitch();
  await expectCopies(three, 15, "3h run, hour 2");
  seconds(3604);
  await tickBitch();
  await expectCopies(three, 10, "3h run, hour 3 (expiry)");
  await expectOff(three.owner, "3h run");
  seconds(7200);
  await tickBitch();
  await expectCopies(three, 10, "3h run after expiry");

  const down = await startRun("worker-down", 4);
  seconds(10 * 3600);
  await tickBitch();
  await expectCopies(down, 5, "4h run with the worker down past expiry");
  await expectOff(down.owner, "worker down");

  const early = await startRun("early-stop", 5);
  seconds(3601);
  await tickBitch();
  seconds(3600);
  // Hour 2 has ended but the worker has not ticked yet.
  await setBitchContinuousDelete(early.owner, false);
  await expectCopies(early, 15, "stop after 2 full hours");
  assert((await moneyOf(early.owner)) === 0, "stop does not refund");
  seconds(4 * 3600);
  await tickBitch();
  await expectCopies(early, 15, "nothing after stop");

  const partial = await startRun("first-hour-stop", 2);
  seconds(3599);
  await setBitchContinuousDelete(partial.owner, false);
  await expectCopies(partial, 25, "stop inside the first hour");

  const race = await startRun("stop-race", 2);
  seconds(3601);
  await Promise.all([
    tickBitch(),
    setBitchContinuousDelete(race.owner, false),
  ]);
  await expectCopies(race, 20, "worker and stop at the same time");

  mock.restoreAll();
  mock.timers.reset();
}

/** Rows are [qty, showcased] of the holder's packets about the owner. */
async function holderPackets(run: { owner: string; holder: string }) {
  const { rows } = await pool.query<{ qty: number; showcased: boolean }>(
    `SELECT qty, showcased FROM data_packets
     WHERE owner_account_id = $1 AND subject_id = $2
     ORDER BY qty`,
    [run.holder, run.owner],
  );
  const { rows: state } = await pool.query<{
    memory_used: number;
    money: string;
  }>(
    `SELECT memory_used, money::text FROM player_state WHERE account_id = $1`,
    [run.holder],
  );
  return {
    free: rows.filter((r) => !r.showcased).map((r) => r.qty),
    showcased: rows.filter((r) => r.showcased).map((r) => r.qty),
    memory: state[0]!.memory_used,
    money: Number(state[0]!.money),
  };
}

const total = (values: number[]) => values.reduce((sum, n) => sum + n, 0);

async function listPacket(
  sellerId: string,
  subjectId: string,
  packetId: string,
  qty: number,
): Promise<void> {
  await pool.query(
    `INSERT INTO market_listings (
       seller_account_id, packet_id, subject_kind, subject_id, subject_label,
       data_qty, price, status, expires_at
     ) VALUES ($1, $2, 'player', $3, 'smoke-victim', $4, 500, 'active',
               now() + interval '7 days')`,
    [sellerId, packetId, subjectId, qty],
  );
}

async function listingStatuses(sellerId: string): Promise<string[]> {
  const { rows } = await pool.query<{ status: string }>(
    `SELECT status FROM market_listings WHERE seller_account_id = $1`,
    [sellerId],
  );
  return rows.map((r) => r.status);
}

/** A 1 hour run at level 0 whose roll is the maximum, 5 data. */
async function runOneHour(
  tag: string,
  plant: (holder: string, owner: string) => Promise<void>,
) {
  const owner = await makeAccount(`${tag}-owner`);
  const holder = await makeAccount(`${tag}-holder`);
  await plant(holder, owner);
  await fund(owner, BITCH_PRICE + BITCH_CONTINUOUS_DELETE_HOURLY_FEE);
  await installStoreApp(owner, "bitch");
  await setBitchContinuousDelete(owner, true, 1);
  mock.timers.tick(HOUR_MS + 5000);
  await tickBitch();
  await tickBitch();
  await expectOff(owner, tag);
  assert((await moneyOf(owner)) === 0, `${tag}: only the prepaid hour`);
  return { owner, holder };
}

async function checkDataRemoval(): Promise<void> {
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  mock.method(Math, "random", () => 0.999999);

  const split = await runOneHour("split", async (holder, owner) => {
    for (let i = 0; i < 3; i++) await plantForeignCopy(holder, owner, 3);
    const shown = await plantForeignCopy(holder, owner, 10);
    await pool.query(
      `UPDATE data_packets SET showcased = TRUE WHERE id = $1`,
      [shown],
    );
  });
  let after = await holderPackets(split);
  assert(total(after.free) === 4, `split: ${after.free} left, not 4`);
  assert(after.free.length === 2, `split: one packet gone, not ${after.free}`);
  assert(after.showcased.join() === "10", "split: showcase untouched");
  assert(after.memory === 14, `split: holder memory ${after.memory}`);
  assert(after.money === 0, "split: holder money untouched");

  for (const yieldLevel of [0, 20]) {
    const run = await runOneHour(`yield${yieldLevel}`, async (holder, owner) => {
      await pool.query(
        `UPDATE player_state SET loot_level = $3 WHERE account_id IN ($1, $2)`,
        [holder, owner, yieldLevel],
      );
      await plantForeignCopy(holder, owner, 30);
    });
    after = await holderPackets(run);
    assert(
      after.free.join() === "25",
      `Data Yield ${yieldLevel}: ${after.free} left, not 25`,
    );
    assert(after.memory === 25, `Data Yield ${yieldLevel}: holder memory`);
  }

  const few = await runOneHour("few", async (holder, owner) => {
    await plantForeignCopy(holder, owner, 2);
    await plantForeignCopy(holder, owner, 1);
  });
  after = await holderPackets(few);
  assert(after.free.length === 0 && after.memory === 0, "few: all removed");

  const listed = await runOneHour("listed", async (holder, owner) => {
    const packet = await plantForeignCopy(holder, owner, 12);
    await listPacket(holder, owner, packet, 12);
  });
  after = await holderPackets(listed);
  assert(after.free.join() === "7", `listed: ${after.free} left, not 7`);
  assert(after.memory === 7, "listed: holder memory");
  assert(after.money === 0, "listed: no money moves");
  assert(
    (await listingStatuses(listed.holder)).join() === "cancelled",
    "listed: smaller packet cancels its listing",
  );
  const held = await listForeignHolders(listed.owner);
  assert(held.holders[0]!.listedQty === 0, "listed: nothing for sale");

  const sold = await runOneHour("listed-whole", async (holder, owner) => {
    const packet = await plantForeignCopy(holder, owner, 3);
    await listPacket(holder, owner, packet, 3);
  });
  assert(
    (await listingStatuses(sold.holder)).length === 0,
    "listed-whole: listing leaves with the packet",
  );

  let virusId = "";
  const virus = await runOneHour("virus", async (holder, owner) => {
    const packet = await plantForeignCopy(holder, owner, 12);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO viruses (
         creator_account_id, owner_account_id, virus_type, status,
         disguise_kind, disguise_data_qty, camouflage_object_rule,
         camouflage_ends_at
       ) VALUES ($1, $1, 'data_siphon', 'camouflaging', 'data', 12, TRUE,
                 now() + interval '1 day')
       RETURNING id`,
      [holder],
    );
    virusId = rows[0]!.id;
    await pool.query(
      `UPDATE data_packets SET reserved_by_virus_id = $2 WHERE id = $1`,
      [packet, virusId],
    );
  });
  after = await holderPackets(virus);
  assert(after.free.join() === "7", `virus: ${after.free} left, not 7`);
  const { rows: disguise } = await pool.query<{ qty: number }>(
    `SELECT disguise_data_qty AS qty FROM viruses WHERE id = $1`,
    [virusId],
  );
  assert(disguise[0]!.qty === 7, `virus: disguise count ${disguise[0]!.qty}`);

  mock.restoreAll();
  mock.timers.reset();
}

/** Level 9 buys the last upgrade; stored levels above 10 are kept. */
async function checkLevelCap(): Promise<void> {
  const owner = await makeAccount("cap");
  await fund(owner, BITCH_PRICE);
  await installStoreApp(owner, "bitch");
  await getBitchStatus(owner);
  const setLevel = (level: number) =>
    pool.query(
      `UPDATE bitch_settings SET continuous_delete_upgrade_level = $2
       WHERE account_id = $1`,
      [owner, level],
    );

  await setLevel(9);
  await fund(owner, 1_968_300_000);
  let status = await upgradeBitchContinuousDelete(owner);
  assert(status.deleteUpgradeLevel === BITCH_DELETE_UPGRADE_MAX_LEVEL, "cap 10");
  assert(status.money === 0, "paid 1968300000 for level 10");
  assert(status.constants.hourlyFee === 59_049_000, "level 10 hourly");
  assert(status.constants.deletePerHourMin === 225, "level 10 min");
  assert(status.constants.deletePerHourMax === 951, "level 10 max");
  assert(status.constants.nextUpgradeCost === null, "no level 11");

  await fund(owner, 10_000_000_000);
  for (const level of [10, 12]) {
    await setLevel(level);
    const refused = await upgradeBitchContinuousDelete(owner).then(
      () => "",
      (err: { code?: string }) => err.code,
    );
    assert(refused === "UPGRADE_CAP", `level ${level}: upgrade refused`);
    status = await getBitchStatus(owner);
    assert(status.deleteUpgradeLevel === level, `level ${level} kept`);
    assert(status.constants.deletePerHourMax === 951, `level ${level} range`);
    assert(status.money === 10_000_000_000, `level ${level}: not charged`);
  }
}

async function main() {
  assert(BITCH_PRICE === 50_000, "unlock 50k");
  assert(BITCH_CONTINUOUS_DELETE_HOURLY_FEE === 1_000, "hourly fee 1k");
  assert(BITCH_DELETE_UPGRADE_BASE_COST === 100_000, "first upgrade 100k");
  assert(bitchDeleteUpgradeCost(1) === 100_000, "upgrade 1 cost");
  assert(bitchDeleteUpgradeCost(2) === 300_000, "upgrade 2 cost x3");
  assert(bitchDeleteUpgradeCost(3) === 900_000, "upgrade 3 cost x3");
  assert(bitchContinuousDeleteHourlyFee(0) === 1_000, "fee level 0");
  assert(bitchContinuousDeleteHourlyFee(1) === 3_000, "fee level 1 triples");
  assert(bitchContinuousDeleteHourlyFee(2) === 9_000, "fee level 2 triples");
  assert(bitchDeletePerHourRange(0).min === 0, "range0 min");
  assert(bitchDeletePerHourRange(0).max === 5, "range0 max");
  assert(bitchDeletePerHourRange(1).min === 2, "range1 min");
  assert(bitchDeletePerHourRange(1).max === 9, "range1 max");
  assert(bitchDeletePerHourRange(2).min === 4, "range2 min");
  assert(bitchDeletePerHourRange(2).max === 15, "range2 max");
  assert(bitchContinuousDeletePrepaidCost(3, 0) === 3_000, "prepaid 3h");
  assert(bitchContinuousDeletePrepaidCost(24, 1) === 72_000, "prepaid upgraded");

  const victim = await makeAccount("victim", `Vic${stampNick()}`);
  const nickA = `ThiefA${stampNick()}`;
  const nickB = `ThiefB${stampNick()}`;
  const thiefA = await makeAccount("thief-a", nickA);
  const thiefB = await makeAccount("thief-b", nickB);

  await plantForeignCopy(thiefA, victim, 4);
  await plantForeignCopy(thiefB, victim, 2);
  // Victim's own pack of someone else must NOT count / be wiped
  await plantForeignCopy(victim, thiefA, 5);

  let holders = await countForeignHolders(victim);
  assert(holders.people === 2, `people holders ${holders.people}`);
  assert(holders.companies === 0 && holders.nations === 0, "alpha zeros");

  let detail = await listForeignHolders(victim);
  assert(detail.holders.length === 2, `holder list ${detail.holders.length}`);
  assert(detail.totalQty === 6, `total qty ${detail.totalQty}`);
  assert(detail.holders[0]!.name === nickA, `top holder ${detail.holders[0]!.name}`);
  assert(detail.holders[0]!.qty === 4, `top qty ${detail.holders[0]!.qty}`);
  assert(detail.holders[0]!.listedQty === 0, "not listed yet");
  assert(detail.holders[1]!.name === nickB, `second ${detail.holders[1]!.name}`);
  assert(detail.holders[1]!.qty === 2, `second qty ${detail.holders[1]!.qty}`);

  await fund(victim, BITCH_PRICE);
  const unlock = await installStoreApp(victim, "bitch");
  assert(unlock.paid === BITCH_PRICE, `unlock paid ${unlock.paid}`);

  let status = await getBitchStatus(victim);
  assert(status.installed, "installed");
  assert(status.scanEnabled === true, "scan on by default");
  assert(status.holders.people === 2, "status holders 2");
  assert(status.holderList.length === 2, "status holder list");
  assert(status.holderTotalQty === 6, `status total ${status.holderTotalQty}`);
  assert(status.history.length >= 1, "snapshot written");
  assert(status.deleteUpgradeLevel === 0, "upgrade level 0");
  assert(status.constants.hourlyFee === 1_000, "status hourly 1k");
  assert(status.constants.deletePerHourMin === 0, "status min 0");
  assert(status.constants.deletePerHourMax === 5, "status max 5");
  assert(status.constants.durationMaxHours === 168, "max 168h");
  assert(
    status.constants.nextUpgradeCost === BITCH_DELETE_UPGRADE_BASE_COST,
    "next upgrade 100k",
  );
  assert(!("changeAllCost" in status.constants), "no change-all constant");

  const viaRoute = await getBitchHolders(victim);
  assert(viaRoute.totalQty === 6, "holders endpoint total");
  assert(viaRoute.holders[0]!.id === thiefA, "holders endpoint order");

  // Soft escrow: active BigBlackMarket listing still counts as held by seller
  const listedPacketId = await plantForeignCopy(thiefA, victim, 5);
  await pool.query(
    `INSERT INTO market_listings (
       seller_account_id, packet_id, subject_kind, subject_id, subject_label,
       data_qty, price, status, expires_at
     ) VALUES ($1, $2, 'player', $3, 'smoke-victim', 5, 500, 'active',
               now() + interval '7 days')`,
    [thiefA, listedPacketId, victim],
  );
  detail = await listForeignHolders(victim);
  const listedHolder = detail.holders.find((h) => h.id === thiefA);
  assert(listedHolder, "listed holder present");
  assert(listedHolder!.qty === 9, `listed holder qty ${listedHolder!.qty}`);
  assert(
    listedHolder!.listedQty === 5,
    `listed qty ${listedHolder!.listedQty}`,
  );
  assert(detail.totalQty === 11, `total with listing ${detail.totalQty}`);

  status = await setBitchScanEnabled(victim, false);
  assert(status.scanEnabled === false, "scan off");
  status = await setBitchScanEnabled(victim, true);
  assert(status.scanEnabled === true, "scan on again");

  // Insufficient funds: cannot turn on
  await fund(victim, 500);
  let blocked = false;
  try {
    await setBitchContinuousDelete(victim, true, 2);
  } catch {
    blocked = true;
  }
  assert(blocked, "insufficient funds blocks turn on");
  status = await getBitchStatus(victim);
  assert(!status.continuousDeleteEnabled, "still off after failed turn on");

  // Prepaid turn on: 3 hours × 1000 = 3000
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await fund(victim, 50_000);
  status = await setBitchContinuousDelete(victim, true, 3);
  assert(status.continuousDeleteEnabled, "delete on");
  assert(status.continuousDeleteDurationHours === 3, "duration 3");
  assert(status.continuousDeletePrepaidCost === 3_000, "prepaid 3k");
  assert(status.continuousDeleteSessionUpgradeLevel === 0, "session level 0");
  assert(status.money === 47_000, `money after prepaid ${status.money}`);
  assert(status.continuousDeleteEndsAt, "ends at set");

  // First paid hour ends (range 0..5 so deleted can be 0)
  mock.timers.tick(HOUR_MS);
  const tick = await tickBitch();
  assert(tick.deleted >= 0 && tick.deleted <= 5, `deleted ${tick.deleted}`);

  holders = await countForeignHolders(victim);
  assert(holders.people <= 2, "holders not increased");

  // Victim's pack of thiefA still present
  const { rows: ownPacks } = await pool.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM data_packets
     WHERE owner_account_id = $1
       AND subject_id = $2
       AND still_occupies_memory = TRUE`,
    [victim, thiefA],
  );
  assert(Number(ownPacks[0]!.n) === 1, "own inventory intact after delete tick");

  // Early stop: no refund
  const moneyBeforeStop = await moneyOf(victim);
  status = await setBitchContinuousDelete(victim, false);
  assert(!status.continuousDeleteEnabled, "delete off");
  assert(
    (await moneyOf(victim)) === moneyBeforeStop,
    "early stop does not refund",
  );

  // Upgrade ×3 costs + hourly/range after upgrade
  await fund(victim, 400_000);
  status = await upgradeBitchContinuousDelete(victim);
  assert(status.deleteUpgradeLevel === 1, "upgrade level 1");
  assert(status.constants.hourlyFee === 3_000, "hourly tripled");
  assert(status.constants.deletePerHourMin === 2, "min 2 after upgrade");
  assert(status.constants.deletePerHourMax === 9, "max 9 after upgrade");
  assert(status.constants.nextUpgradeCost === 300_000, "next upgrade 300k");
  assert((await moneyOf(victim)) === 300_000, "paid 100k for first upgrade");

  status = await upgradeBitchContinuousDelete(victim);
  assert(status.deleteUpgradeLevel === 2, "upgrade level 2");
  assert(status.constants.hourlyFee === 9_000, "hourly 9k");
  assert(status.constants.deletePerHourMin === 4, "min 4");
  assert(status.constants.deletePerHourMax === 15, "max 15");
  assert(bitchDeleteNextUpgradeCost(2) === 900_000, "third upgrade 900k");
  assert((await moneyOf(victim)) === 0, "paid 300k for second upgrade");

  // Mid-session upgrade locks session range; permanent level rises
  await fund(victim, 20_000);
  status = await setBitchContinuousDelete(victim, true, 2);
  assert(status.continuousDeletePrepaidCost === 18_000, "prepaid at level 2");
  assert(status.continuousDeleteSessionUpgradeLevel === 2, "session snap 2");
  assert(status.constants.sessionDeletePerHourMin === 4, "session min locked");
  assert(status.constants.sessionDeletePerHourMax === 15, "session max locked");

  await fund(victim, 900_000);
  status = await upgradeBitchContinuousDelete(victim);
  assert(status.deleteUpgradeLevel === 3, "permanent level 3 mid-run");
  assert(status.constants.hourlyFee === 27_000, "preview fee uses permanent");
  assert(
    status.continuousDeleteSessionUpgradeLevel === 2,
    "session level still 2",
  );
  assert(
    status.constants.sessionDeletePerHourMin === 4,
    "session range unchanged mid-run",
  );
  assert(
    status.constants.sessionDeletePerHourMax === 15,
    "session max unchanged mid-run",
  );

  // Expiry auto-off
  mock.timers.tick(2 * HOUR_MS);
  const expireTick = await tickBitch();
  assert(expireTick.expired >= 1, "session expired");
  status = await getBitchStatus(victim);
  assert(!status.continuousDeleteEnabled, "off after expiry");

  // Next turn-on uses new permanent level for prepaid + session lock
  await fund(victim, 30_000);
  status = await setBitchContinuousDelete(victim, true, 1);
  assert(status.continuousDeletePrepaidCost === 27_000, "next on uses level 3");
  assert(status.continuousDeleteSessionUpgradeLevel === 3, "session now 3");
  assert(status.constants.sessionDeletePerHourMin === 6, "session min 6");
  assert(status.constants.sessionDeletePerHourMax === 25, "session max 25");
  await setBitchContinuousDelete(victim, false);
  mock.timers.reset();

  await checkHourlyRounds();
  await checkDataRemoval();
  await checkLevelCap();

  console.log("SMOKE OK: bitch");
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
