/**
 * Smoke for Missions: locked during tutorial, unlocked after Gambero done,
 * three daily and weekly offers, rewards and the pack for a full period.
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
  missionsWeeklyRewardMoney,
  type HackJobView,
  type MissionView,
  type MissionTargetRef,
} from "@h4ck/shared";
import {
  pickDailyMissions,
  pickDailyTargets,
  pickWeeklyTargets,
} from "../missions/targets.js";
import { getGlobalClock } from "../clock.js";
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

async function packs(accountId: string): Promise<string[]> {
  const { rows } = await pool.query<{ kind: string }>(
    `SELECT detail->>'kind' AS kind FROM amarket_audit_log
     WHERE account_id = $1 AND kind = 'pack_grant' ORDER BY kind DESC`,
    [accountId],
  );
  return rows.map((r) => r.kind);
}

async function paidTotal(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ paid: string }>(
    `SELECT COALESCE(SUM(amount), 0)::text AS paid
     FROM money_ledger
     WHERE account_id = $1 AND kind = 'mission_reward'`,
    [accountId],
  );
  return Number(rows[0]!.paid);
}

function finish(accountId: string, job: HackJobView, mission: MissionView) {
  return Promise.all(
    mission.targets.map((t) =>
      onMissionHackFinished(accountId, {
        ...job,
        targetId: t.id,
        targetKind: t.kind,
        hackType: missionTargetHackType(t),
      }),
    ),
  );
}

function assertDistinct(missions: MissionView[], label: string) {
  assert(missions.length === 3, `${label}: three jobs, got ${missions.length}`);
  const keys = missions.flatMap((m) => m.targets.map((t) => `${t.kind}:${t.id}`));
  assert(new Set(keys).size === keys.length, `${label}: distinct targets`);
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

  const [status, twin] = await Promise.all([
    getMissionsStatus(accountId),
    getMissionsStatus(accountId),
  ]);
  assert(status.unlocked === true, "unlocked after tutorial");
  assertDistinct(status.dailyMissions, "daily");
  assertDistinct(status.weeklyMissions, "weekly");
  assert(
    twin.dailyMissions.map((m) => m.id).join() ===
      status.dailyMissions.map((m) => m.id).join(),
    "concurrent loads share one set of jobs",
  );
  assert(
    status.dailyBonus?.pack === "standard" &&
      status.dailyBonus.cards === 3 &&
      !status.dailyBonus.granted,
    "daily bonus announced",
  );
  assert(
    status.weeklyBonus?.pack === "premium" && status.weeklyBonus.cards === 5,
    "weekly bonus announced",
  );
  const { rows: apps } = await pool.query(
    `SELECT 1 FROM installed_apps WHERE account_id = $1 AND app_id = 'missions'`,
    [accountId],
  );
  assert(apps.length === 1, "Gambero path installs Missions");

  const daily = status.dailyMissions[0]!;
  const target = daily.targets[0];
  assert(target, "daily has a target");
  const price = cheapestServerHubUpgradePrice({
    memoryLevel: 1,
    powerLevel: 0,
    speedLevel: 0,
    securityLevel: 0,
    lootLevel: 0,
  });
  const expected = missionsDailyRewardMoney(price);
  const expectedWeekly = missionsWeeklyRewardMoney(price);
  assert(
    status.dailyMissions.every((m) => m.rewardMoney === expected),
    `every daily job pays ${expected}`,
  );
  assert(
    status.weeklyMissions.every((m) => m.rewardMoney === expectedWeekly),
    `every weekly job pays ${expectedWeekly}`,
  );

  // Keep the two periods apart so each reward can be counted alone.
  await pool.query(
    `UPDATE player_missions SET targets = jsonb_build_array(jsonb_build_object(
       'kind', 'npc', 'id', 'smoke-' || slot, 'label', 'Smoke',
       'done', false, 'hackType', 'spy')),
       weekly_mode = 'strong'
     WHERE account_id = $1 AND kind = 'weekly'`,
    [accountId],
  );

  await startAssignedHack(accountId, target);
  const job = await forceCompleteJob(accountId, "succeeded");
  await onMissionHackFinished(accountId, job);
  const after = await getMissionsStatus(accountId);
  assert(
    after.dailyMissions[0]?.status === "completed",
    `daily completes on ${missionTargetHackType(target)}`,
  );
  assert((await paidTotal(accountId)) === expected, "daily reward paid once");
  assert(after.dailyBonus?.completed === 1, "daily progress counted");

  await finish(accountId, job, status.dailyMissions[1]!);
  assert((await packs(accountId)).length === 0, "no pack before the third job");
  await Promise.all([
    finish(accountId, job, status.dailyMissions[2]!),
    finish(accountId, job, status.dailyMissions[2]!),
  ]);
  assert((await paidTotal(accountId)) === expected * 3, "three daily rewards");
  assert((await packs(accountId)).join() === "standard", "one Standard pack");
  assert(
    (await getMissionsStatus(accountId)).dailyBonus?.granted === true,
    "daily bonus shown as granted",
  );

  await Promise.all(after.weeklyMissions.map((m) => finish(accountId, job, m)));
  assert(
    (await paidTotal(accountId)) === (expected + expectedWeekly) * 3,
    "three weekly rewards",
  );
  assert(
    (await packs(accountId)).join() === "standard,premium",
    "one Premium pack after concurrent weekly jobs",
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
  // With money for Hidden Port, three different actions are available.
  for (let i = 0; i < 20; i += 1) {
    const picks = await pickDailyMissions(noAppId, [], 3);
    const types = picks.map((m) => missionTargetHackType(m.targets[0]!));
    assert(new Set(types).size === 3, `distinct daily actions: ${types}`);
  }

  // A job offered before the change stays first and keeps its reward.
  const today = getGlobalClock().gameDayUtc;
  const [legacyTarget] = await pickDailyTargets(noAppId);
  await pool.query(
    `INSERT INTO player_missions (
       account_id, kind, period_key, title, brief, reward_money, targets
     ) VALUES ($1, 'daily', $2, 'Daily mission',
       'Old job. If you skip it, tomorrow brings a new job.', 777, $3::jsonb),
       ($1, 'secret', 'secret-1', 'Secret', 'Old secret', 0, '[]'::jsonb)`,
    [noAppId, today, JSON.stringify([legacyTarget])],
  );
  const noAppStatus = await getMissionsStatus(noAppId);
  assertDistinct(noAppStatus.dailyMissions, "filled day");
  assert(noAppStatus.dailyMissions[0]!.rewardMoney === 777, "old reward kept");
  assert(noAppStatus.dailyMissions[0]!.title === "Daily mission 1", "old job is first");
  assert(noAppStatus.dailyMissions[1]!.rewardMoney === expected, "new reward");
  for (const mission of [
    ...noAppStatus.dailyMissions,
    ...noAppStatus.weeklyMissions,
  ]) {
    for (const target of mission.targets) {
      assert(
        !isFakeNewserHackType(missionTargetHackType(target)),
        `Offered mission assigned ${missionTargetHackType(target)} without FakeNewser`,
      );
    }
  }

  // Narrow bands at other levels still fill every job.
  for (const level of [1, 5, 12, 20]) {
    await pool.query(
      `UPDATE player_state SET power_level = $2, security_level = $2
       WHERE account_id = $1`,
      [noAppId, level],
    );
    await pool.query(`DELETE FROM player_missions WHERE account_id = $1`, [
      noAppId,
    ]);
    const levelStatus = await getMissionsStatus(noAppId);
    assertDistinct(levelStatus.dailyMissions, `daily at level ${level}`);
    assertDistinct(levelStatus.weeklyMissions, `weekly at level ${level}`);
  }

  // Unused import guard for tutorial target constants in case pools change.
  void GAMBERO_STEAL_TARGET_ID;
  void GAMBERO_STEAL_TARGET_KIND;

  await new Promise((r) => setTimeout(r, 200));
  console.log("SMOKE OK: missions unlock, three jobs per period, rewards and packs");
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
