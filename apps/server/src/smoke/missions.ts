/**
 * Smoke for Missions: locked during tutorial, unlocked after Gambero done,
 * daily/weekly offers, steal completion pays money.
 */
import "dotenv/config";
import {
  GAMBERO_STEAL_TARGET_ID,
  GAMBERO_STEAL_TARGET_KIND,
  INDUSTRY_SECTOR_IDS,
  cheapestServerHubUpgradePrice,
  isFakeNewserHackType,
  missionTargetHackType,
  missionsDailyRewardMoney,
  type MissionTargetRef,
} from "@h4ck/shared";
import { pickDailyTargets, pickWeeklyTargets } from "../missions/targets.js";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import { getStoreStatus, installStoreApp } from "../economy/store.js";
import { forceCompleteJob, startHack } from "../h4ck/service.js";
import { upsertMyProfile } from "../social/profile.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";
import {
  getMissionsStatus,
  onMissionHackFinished,
} from "../missions/service.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function seedHeldData(
  accountId: string,
  target: MissionTargetRef,
  qty: number,
): Promise<void> {
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, $2, $3, $4, $5, 'steal', TRUE, TRUE)`,
    [accountId, target.kind, target.id, target.label, qty],
  );
  await pool.query(
    `UPDATE player_state
     SET memory_used = memory_used + $2, updated_at = now()
     WHERE account_id = $1`,
    [accountId, qty],
  );
}

async function startAssignedHack(
  accountId: string,
  target: MissionTargetRef,
): Promise<void> {
  const hackType = missionTargetHackType(target);
  if (hackType === "scam") {
    await seedHeldData(accountId, target, 5);
  }
  if (hackType === "sabotage") {
    await seedHeldData(accountId, target, 100);
    await pool.query(
      `UPDATE player_state SET money = money + 10000 WHERE account_id = $1`,
      [accountId],
    );
  }
  if (
    hackType === "hidden_port" ||
    hackType === "block_services" ||
    hackType === "electoral_interference"
  ) {
    await pool.query(
      `UPDATE player_state SET money = money + 100000 WHERE account_id = $1`,
      [accountId],
    );
  }
  await startHack(accountId, {
    hackType,
    targetId: target.id,
    targetKind: target.kind,
    ...(hackType === "disinfo"
      ? { sectorId: INDUSTRY_SECTOR_IDS[0], direction: "up" as const }
      : {}),
  });
}

async function createAccount(email: string): Promise<string> {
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
  return accountId;
}

async function main() {
  const stamp = Date.now();
  const lockedId = await createAccount(`smoke-missions-lock-${stamp}@example.com`);
  await upsertMyProfile(lockedId, `Ml${stamp.toString(36).slice(-6)}`, "lock");
  const lockedStore = await getStoreStatus(lockedId);
  const lockedListing = lockedStore.catalog.find((c) => c.listing.id === "missions");
  assert(lockedListing?.locked === true, "Missions locked before tutorial done");
  let refused = false;
  try {
    await installStoreApp(lockedId, "missions");
  } catch {
    refused = true;
  }
  assert(refused, "cannot install Missions during tutorial");
  const lockedStatus = await getMissionsStatus(lockedId);
  assert(lockedStatus.unlocked === false, "status locked during tutorial");

  const accountId = await createAccount(`smoke-missions-${stamp}@example.com`);
  await upsertMyProfile(accountId, `Ms${stamp.toString(36).slice(-6)}`, "ok");
  await markGamberoTutorialDone(accountId);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'h4ck', 0), ($1, 'serverhub', 0), ($1, 'fakenewser', 0)
     ON CONFLICT DO NOTHING`,
    [accountId],
  );
  await pool.query(
    `UPDATE player_state
     SET has_server = TRUE, memory_level = 1, memory_cap = 1000, money = 0
     WHERE account_id = $1`,
    [accountId],
  );

  const status = await getMissionsStatus(accountId);
  assert(status.unlocked === true, "unlocked after tutorial");
  assert(status.daily, "daily offered");
  assert(status.weekly, "weekly offered");
  const { rows: apps } = await pool.query(
    `SELECT 1 FROM installed_apps WHERE account_id = $1 AND app_id = 'missions'`,
    [accountId],
  );
  assert(apps.length === 1, "Gambero path installs Missions");

  const daily = status.daily!;
  const target = daily.targets[0];
  assert(target, "daily has a target");
  const expected = missionsDailyRewardMoney(
    cheapestServerHubUpgradePrice({
      memoryLevel: 1,
      powerLevel: 0,
      speedLevel: 0,
      securityLevel: 0,
      lootLevel: 0,
    }),
  );
  assert(
    daily.rewardMoney === expected,
    `daily reward ${daily.rewardMoney} vs ${expected}`,
  );

  await startAssignedHack(accountId, target);
  const job = await forceCompleteJob(accountId, "succeeded");
  await onMissionHackFinished(accountId, job);
  const after = await getMissionsStatus(accountId);
  assert(
    after.daily?.status === "completed",
    `daily completes on ${missionTargetHackType(target)}`,
  );
  const paid = await pool.query<{ paid: string }>(
    `SELECT COALESCE(SUM(amount), 0)::text AS paid
     FROM money_ledger
     WHERE account_id = $1 AND kind = 'mission_reward'`,
    [accountId],
  );
  assert(
    Number(paid.rows[0]!.paid) === daily.rewardMoney,
    "daily reward paid once",
  );

  const noAppId = await createAccount(
    `smoke-missions-nofake-${stamp}@example.com`,
  );
  await upsertMyProfile(noAppId, `Mn${stamp.toString(36).slice(-6)}`, "nofake");
  await markGamberoTutorialDone(noAppId);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'h4ck', 0), ($1, 'serverhub', 0)
     ON CONFLICT DO NOTHING`,
    [noAppId],
  );
  await pool.query(
    `UPDATE player_state
     SET has_server = TRUE, memory_level = 1, memory_cap = 1000, money = 200000
     WHERE account_id = $1`,
    [noAppId],
  );
  for (let i = 0; i < 40; i += 1) {
    const dailyPicks = await pickDailyTargets(noAppId);
    const weeklyPicks = await pickWeeklyTargets(noAppId, "multiple", 2);
    for (const target of [...dailyPicks, ...weeklyPicks]) {
      assert(
        !isFakeNewserHackType(missionTargetHackType(target)),
        `Missions assigned ${missionTargetHackType(target)} without FakeNewser`,
      );
    }
  }
  const noAppStatus = await getMissionsStatus(noAppId);
  for (const mission of [noAppStatus.daily, noAppStatus.weekly]) {
    for (const target of mission?.targets ?? []) {
      assert(
        !isFakeNewserHackType(missionTargetHackType(target)),
        `Offered mission assigned ${missionTargetHackType(target)} without FakeNewser`,
      );
    }
  }

  // Unused import guard for tutorial target constants in case pools change.
  void GAMBERO_STEAL_TARGET_ID;
  void GAMBERO_STEAL_TARGET_KIND;

  await new Promise((r) => setTimeout(r, 200));
  console.log("SMOKE OK: missions unlock, daily offer, assigned job reward");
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
