/**
 * Local smoke for B.I.T.C.H.: unlock, scan holders, prepaid continuous delete,
 * upgrades, early stop without refund, insufficient funds, expiry, and one
 * deletion round per paid hour.
 */
import "dotenv/config";
import { mock } from "node:test";
import {
  BITCH_CONTINUOUS_DELETE_HOURLY_FEE,
  BITCH_DELETE_UPGRADE_BASE_COST,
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

async function main() {
  assert(BITCH_PRICE === 50_000, "unlock 50k");
  assert(BITCH_CONTINUOUS_DELETE_HOURLY_FEE === 1_000, "hourly fee 1k");
  assert(BITCH_DELETE_UPGRADE_BASE_COST === 100_000, "first upgrade 100k");
  assert(bitchDeleteUpgradeCost(1) === 100_000, "upgrade 1 cost");
  assert(bitchDeleteUpgradeCost(2) === 500_000, "upgrade 2 cost x5");
  assert(bitchDeleteUpgradeCost(3) === 2_500_000, "upgrade 3 cost x5");
  assert(bitchContinuousDeleteHourlyFee(0) === 1_000, "fee level 0");
  assert(bitchContinuousDeleteHourlyFee(1) === 2_000, "fee level 1 doubles");
  assert(bitchContinuousDeleteHourlyFee(2) === 4_000, "fee level 2 doubles");
  assert(bitchDeletePerHourRange(0).min === 0, "range0 min");
  assert(bitchDeletePerHourRange(0).max === 5, "range0 max");
  assert(bitchDeletePerHourRange(1).min === 5, "range1 min");
  assert(bitchDeletePerHourRange(1).max === 20, "range1 max");
  assert(bitchDeletePerHourRange(2).min === 10, "range2 min");
  assert(bitchDeletePerHourRange(2).max === 35, "range2 max");
  assert(bitchContinuousDeletePrepaidCost(3, 0) === 3_000, "prepaid 3h");
  assert(bitchContinuousDeletePrepaidCost(24, 1) === 48_000, "prepaid upgraded");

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

  // Upgrade ×5 costs + hourly/range after upgrade
  await fund(victim, 600_000);
  status = await upgradeBitchContinuousDelete(victim);
  assert(status.deleteUpgradeLevel === 1, "upgrade level 1");
  assert(status.constants.hourlyFee === 2_000, "hourly doubled");
  assert(status.constants.deletePerHourMin === 5, "min 5 after upgrade");
  assert(status.constants.deletePerHourMax === 20, "max 20 after upgrade");
  assert(status.constants.nextUpgradeCost === 500_000, "next upgrade 500k");
  assert((await moneyOf(victim)) === 500_000, "paid 100k for first upgrade");

  status = await upgradeBitchContinuousDelete(victim);
  assert(status.deleteUpgradeLevel === 2, "upgrade level 2");
  assert(status.constants.hourlyFee === 4_000, "hourly 4k");
  assert(status.constants.deletePerHourMin === 10, "min 10");
  assert(status.constants.deletePerHourMax === 35, "max 35");
  assert(bitchDeleteNextUpgradeCost(2) === 2_500_000, "third upgrade 2.5M");
  assert((await moneyOf(victim)) === 0, "paid 500k for second upgrade");

  // Mid-session upgrade locks session range; permanent level rises
  await fund(victim, 20_000);
  status = await setBitchContinuousDelete(victim, true, 2);
  assert(status.continuousDeletePrepaidCost === 8_000, "prepaid at level 2");
  assert(status.continuousDeleteSessionUpgradeLevel === 2, "session snap 2");
  assert(status.constants.sessionDeletePerHourMin === 10, "session min locked");
  assert(status.constants.sessionDeletePerHourMax === 35, "session max locked");

  await fund(victim, 2_500_000);
  status = await upgradeBitchContinuousDelete(victim);
  assert(status.deleteUpgradeLevel === 3, "permanent level 3 mid-run");
  assert(status.constants.hourlyFee === 8_000, "preview fee uses permanent");
  assert(
    status.continuousDeleteSessionUpgradeLevel === 2,
    "session level still 2",
  );
  assert(
    status.constants.sessionDeletePerHourMin === 10,
    "session range unchanged mid-run",
  );
  assert(
    status.constants.sessionDeletePerHourMax === 35,
    "session max unchanged mid-run",
  );

  // Expiry auto-off
  mock.timers.tick(2 * HOUR_MS);
  const expireTick = await tickBitch();
  assert(expireTick.expired >= 1, "session expired");
  status = await getBitchStatus(victim);
  assert(!status.continuousDeleteEnabled, "off after expiry");

  // Next turn-on uses new permanent level for prepaid + session lock
  await fund(victim, 20_000);
  status = await setBitchContinuousDelete(victim, true, 1);
  assert(status.continuousDeletePrepaidCost === 8_000, "next on uses level 3");
  assert(status.continuousDeleteSessionUpgradeLevel === 3, "session now 3");
  assert(status.constants.sessionDeletePerHourMin === 15, "session min 15");
  assert(status.constants.sessionDeletePerHourMax === 50, "session max 50");
  await setBitchContinuousDelete(victim, false);
  mock.timers.reset();

  await checkHourlyRounds();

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
