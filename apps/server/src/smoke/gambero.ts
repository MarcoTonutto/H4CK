/**
 * Local smoke for Gambero tutorial: one chat message per step, free Store unlocks,
 * no daily offers, no limbo when gift money was spent elsewhere.
 */
import "dotenv/config";
import {
  DUNA_THE_DOG_NPC_MONEY,
  DUNA_THE_DOG_STEAL_DURATION_MS,
  FIRST_SERVER_COST,
  GAMBERO_ACCOUNT_ID,
  GAMBERO_FINAL_MISSION_REWARD,
  GAMBERO_MISSION_TARGET_ID,
  GAMBERO_NICK,
  GAMBERO_STEAL_TARGET_ID,
  GAMBERO_STEAL_TARGET_KIND,
  GAMBERO_STEAL_TARGET_LABEL,
  GAMBERO_STEAL_TARGET_SEC,
  HACK_TIME_FLOOR_PLAYER_MIN,
  axisStat,
  stealMinutes,
  worldNpcStealDurationMsOverride,
  worldNpcTargetAvailableMoney,
} from "@h4ck/shared";
import { hackDurationMs } from "../h4ck/estimates.js";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { takeJob } from "../economy/salary.js";
import {
  acceptApplication,
  applyToCompany,
  foundCompany,
} from "../economy/entrepeniour.js";
import { getStoreStatus, installStoreApp } from "../economy/store.js";
import { buyFirstServer, createBackup } from "../economy/serverhub.js";
import {
  forceCompleteJob,
  getH4ckStatus,
  startHack,
} from "../h4ck/service.js";
import { listMessages } from "../social/chat.js";
import { upsertMyProfile } from "../social/profile.js";
import {
  ensureDailyJob,
  ensureGamberoSeeded,
  ensureOnboardingStarted,
  getOnboardingStatus,
  onAppInstalled,
  onBackupCreated,
  onHackFinished,
  onJobTaken,
  onServerPurchased,
} from "../gambero/service.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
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

async function waitForStep(
  accountId: string,
  step: string,
  timeoutMs = 4000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const status = await getOnboardingStatus(accountId);
    if (status?.step === step) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  const status = await getOnboardingStatus(accountId);
  throw new Error(
    `Timeout waiting for step=${step}, got ${status?.step ?? "null"}`,
  );
}

async function moneyOf(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Number(rows[0]!.money);
}

async function gamberoBodies(accountId: string): Promise<string[]> {
  const { rows: conv } = await pool.query<{ id: string }>(
    `SELECT c.id
     FROM chat_conversations c
     JOIN chat_participants p1 ON p1.conversation_id = c.id AND p1.account_id = $1
     JOIN chat_participants p2 ON p2.conversation_id = c.id AND p2.account_id = (
       SELECT account_id FROM userfaces_profiles WHERE nick_lower = lower($2)
     )
     LIMIT 1`,
    [accountId, GAMBERO_NICK],
  );
  if (!conv[0]) return [];
  const messages = await listMessages(accountId, conv[0].id);
  return messages
    .filter((m) => m.senderNick === GAMBERO_NICK)
    .map((m) => m.body);
}

function countBodiesMatching(bodies: string[], needle: string | RegExp): number {
  return bodies.filter((b) =>
    typeof needle === "string" ? b.includes(needle) : needle.test(b),
  ).length;
}

async function main() {
  await ensureGamberoSeeded();
  const stamp = Date.now();
  const accountId = await createAccount(`smoke-gambero-${stamp}@example.com`);

  const gamberoNpc = await pool.query<{ is_npc: boolean }>(
    `SELECT is_npc FROM accounts WHERE id = $1`,
    [GAMBERO_ACCOUNT_ID],
  );
  assert(gamberoNpc.rows[0]?.is_npc === true, "Gambero mailbox is_npc");

  assert(
    GAMBERO_STEAL_TARGET_ID === "npc-duna-the-dog" &&
      GAMBERO_STEAL_TARGET_LABEL === "DunaTheDog",
    "Gambero tutorial Steal target is DunaTheDog",
  );
  assert(
    stealMinutes(
      GAMBERO_STEAL_TARGET_SEC,
      axisStat(true, 0),
      HACK_TIME_FLOOR_PLAYER_MIN,
    ) === 30,
    "Sec-1 person floor is 30 min without override",
  );
  assert(
    worldNpcStealDurationMsOverride(GAMBERO_STEAL_TARGET_ID, {
      tutorialInProgress: true,
    }) === DUNA_THE_DOG_STEAL_DURATION_MS,
    "DunaTheDog Steal override = 10s during tutorial",
  );
  assert(
    worldNpcStealDurationMsOverride(GAMBERO_STEAL_TARGET_ID, {
      tutorialInProgress: false,
    }) === null,
    "DunaTheDog Steal override off after tutorial",
  );
  assert(
    hackDurationMs({
      hackType: "steal_data",
      secTarget: GAMBERO_STEAL_TARGET_SEC,
      speed: axisStat(true, 0),
      targetKind: "npc",
      activeJobId: "software_engineer",
      targetId: GAMBERO_STEAL_TARGET_ID,
      tutorialInProgress: true,
    }) === DUNA_THE_DOG_STEAL_DURATION_MS,
    "DunaTheDog Steal stays 10s in tutorial even with Software Engineer time factor",
  );
  assert(
    hackDurationMs({
      hackType: "steal_data",
      secTarget: GAMBERO_STEAL_TARGET_SEC,
      speed: axisStat(true, 0),
      targetKind: "npc",
      activeJobId: null,
      targetId: GAMBERO_STEAL_TARGET_ID,
      tutorialInProgress: false,
    }) ===
      Math.round(
        stealMinutes(
          GAMBERO_STEAL_TARGET_SEC,
          axisStat(true, 0),
          HACK_TIME_FLOOR_PLAYER_MIN,
        ) *
          60_000,
      ),
    "After tutorial DunaTheDog uses normal person Steal floor (30 min at base server)",
  );
  assert(
    worldNpcTargetAvailableMoney(
      GAMBERO_STEAL_TARGET_ID,
      GAMBERO_STEAL_TARGET_SEC,
    ) === DUNA_THE_DOG_NPC_MONEY,
    "DunaTheDog scam money fixed at 10",
  );

  let reserved = false;
  try {
    await upsertMyProfile(accountId, "gambero", "nope");
  } catch (err) {
    reserved =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "NICK_TAKEN";
  }
  assert(reserved, "Gambero nick reserved");

  await upsertMyProfile(accountId, `Player_${stamp % 100000}`, "fresh meat");
  const started = await ensureOnboardingStarted(accountId);
  assert(started?.step === "work", "starts on work step");
  assert(
    started?.messagesSent.includes("onb.work.01"),
    "first keyed message sent",
  );
  assert((await moneyOf(accountId)) === 0, "no WorkWorkWork cash gift");

  // Tutorial apps locked until their step (except WorkWorkWork on work).
  {
    const store = await getStoreStatus(accountId);
    const www = store.catalog.find((c) => c.listing.id === "workworkwork")!;
    const sh = store.catalog.find((c) => c.listing.id === "serverhub")!;
    const h4ck = store.catalog.find((c) => c.listing.id === "h4ck")!;
    const bm = store.catalog.find((c) => c.listing.id === "bigblackmarket")!;
    assert(www.locked === false && www.priceNow === 0, "WorkWorkWork unlocked free");
    assert(sh.locked === true, "ServerHub locked before server step");
    assert(h4ck.locked === true, "H4CK locked before hack_app step");
    assert(bm.locked === true, "BigBlackMarket locked before market step");
  }
  let lockedFail = false;
  try {
    await installStoreApp(accountId, "h4ck");
  } catch (err) {
    lockedFail =
      err instanceof Error && err.message.includes("Locked until Gambero");
  }
  assert(lockedFail, "cannot buy H4CK while locked");

  const again = await ensureOnboardingStarted(accountId);
  assert(
    again?.messagesSent.filter((k) => k === "onb.work.01").length === 1,
    "work.01 idempotent",
  );

  // A job at another player's company must also close the WorkWorkWork step.
  {
    const ownerId = await createAccount(
      `smoke-gambero-owner-${stamp}@example.com`,
    );
    await upsertMyProfile(
      ownerId,
      `Own${stamp.toString(36).slice(-6)}`,
      "boss",
    );
    await pool.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'entrepeniour', 0)`,
      [ownerId],
    );
    const company = await foundCompany(ownerId, {
      name: "Tutorial Hire Co",
      nationId: "golia",
      sectorId: "software",
    });

    const hireId = await createAccount(
      `smoke-gambero-hire-${stamp}@example.com`,
    );
    await upsertMyProfile(
      hireId,
      `Hir${stamp.toString(36).slice(-6)}`,
      "hire",
    );
    const hireStarted = await ensureOnboardingStarted(hireId);
    assert(hireStarted?.step === "work", "hire player starts on work step");
    await installStoreApp(hireId, "workworkwork");
    await onAppInstalled(hireId, "workworkwork");

    const application = await applyToCompany(hireId, company.id);
    await ensureOnboardingStarted(hireId);
    assert(
      (await getOnboardingStatus(hireId))?.step === "work",
      "pending company application is not a job yet",
    );

    await acceptApplication(ownerId, application.application.id);
    {
      const { rows: jobRows } = await pool.query<{
        active_job_id: string | null;
      }>(
        `SELECT active_job_id FROM player_state WHERE account_id = $1`,
        [hireId],
      );
      assert(
        jobRows[0]?.active_job_id == null,
        "player-company hire leaves NPC job empty",
      );
    }
    await onJobTaken(hireId);
    await waitForStep(hireId, "server");
    assert(
      (await getOnboardingStatus(hireId))?.messagesSent.includes(
        "onb.server.01",
      ),
      "nudge ServerHub after player-company job",
    );
  }

  let bodies = await gamberoBodies(accountId);
  assert(bodies.length === 1, "exactly one Gambero message at start");
  assert(bodies[0]!.includes("WorkWorkWork"), "work nudge in chat");
  assert(bodies[0]!.includes("**Store**"), "bold Store cue");

  const wwwInstall = await installStoreApp(accountId, "workworkwork");
  assert(wwwInstall.paid === 0, "WorkWorkWork Get is free");
  await onAppInstalled(accountId, "workworkwork");
  await takeJob(accountId, "software_engineer");
  const afterSalary = await moneyOf(accountId);
  assert(afterSalary > 0, "takeJob pays salary");
  await onJobTaken(accountId);
  await waitForStep(accountId, "server");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.server.01",
    ),
    "nudge ServerHub after job",
  );
  assert(
    (await moneyOf(accountId)) === afterSalary + FIRST_SERVER_COST,
    "Gambero credited first server node only",
  );

  bodies = await gamberoBodies(accountId);
  assert(bodies.length === 2, "one message for work→server advance");
  assert(
    bodies[1]!.includes("ServerHub") && bodies[1]!.includes("clocked in"),
    "server message combines congrats + next task",
  );
  assert(
    !bodies.some((b) => b === "Nice. You have a job. Payday lands when you show up."),
    "legacy work.02 text not sent as its own bubble",
  );

  {
    const store = await getStoreStatus(accountId);
    const sh = store.catalog.find((c) => c.listing.id === "serverhub")!;
    assert(sh.locked === false && sh.priceNow === 0, "ServerHub unlocked free");
  }

  // Anti-limbo: burn node money, catch-up tops up once.
  await pool.query(`UPDATE player_state SET money = 0 WHERE account_id = $1`, [
    accountId,
  ]);
  await ensureOnboardingStarted(accountId);
  assert(
    (await moneyOf(accountId)) === FIRST_SERVER_COST,
    "first server top-up when stuck without funds",
  );
  await ensureOnboardingStarted(accountId);
  assert(
    (await moneyOf(accountId)) === FIRST_SERVER_COST,
    "first server top-up not doubled",
  );

  const beforeServerSpend = await moneyOf(accountId);
  const shInstall = await installStoreApp(accountId, "serverhub");
  assert(shInstall.paid === 0, "ServerHub Get is free");
  await buyFirstServer(accountId);
  assert(
    (await moneyOf(accountId)) === beforeServerSpend - FIRST_SERVER_COST,
    "first node spent",
  );
  await onServerPurchased(accountId);
  await waitForStep(accountId, "hack_app");
  bodies = await gamberoBodies(accountId);
  assert(bodies.length === 3, "one message for server→hack_app");
  assert(bodies[2]!.includes("H4CK"), "H4CK unlock nudge");

  const h4ckInstall = await installStoreApp(accountId, "h4ck");
  assert(h4ckInstall.paid === 0, "H4CK Get is free");
  await onAppInstalled(accountId, "h4ck");
  await waitForStep(accountId, "steal");
  bodies = await gamberoBodies(accountId);
  assert(bodies.length === 4, "one message for hack_app→steal");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.steal.01",
    ),
    "steal nudge",
  );

  await startHack(accountId, {
    hackType: "steal_data",
    targetId: GAMBERO_STEAL_TARGET_ID,
    targetKind: GAMBERO_STEAL_TARGET_KIND,
  });
  const running = await getH4ckStatus(accountId);
  assert(running.activeJob, "Steal job running");
  const stealDone = await forceCompleteJob(accountId, "succeeded");
  await onHackFinished(accountId, stealDone);
  await waitForStep(accountId, "market");
  bodies = await gamberoBodies(accountId);
  assert(bodies.length === 5, "one message for steal→market");
  {
    const store = await getStoreStatus(accountId);
    const bm = store.catalog.find((c) => c.listing.id === "bigblackmarket")!;
    assert(
      bm.locked === false && bm.priceNow === 0,
      "BigBlackMarket unlocked free",
    );
  }

  const moneyBeforeMarket = await moneyOf(accountId);
  const bmInstall = await installStoreApp(accountId, "bigblackmarket");
  assert(bmInstall.paid === 0, "BigBlackMarket Get is free");
  assert(
    (await moneyOf(accountId)) === moneyBeforeMarket,
    "BigBlackMarket free Get does not drain wallet",
  );
  await onAppInstalled(accountId, "bigblackmarket");
  await waitForStep(accountId, "scam");
  bodies = await gamberoBodies(accountId);
  assert(bodies.length === 6, "one message for market→scam");

  await startHack(accountId, {
    hackType: "scam",
    targetId: GAMBERO_STEAL_TARGET_ID,
    targetKind: GAMBERO_STEAL_TARGET_KIND,
  });
  const scamDone = await forceCompleteJob(accountId, "succeeded");
  await onHackFinished(accountId, scamDone);
  await waitForStep(accountId, "backup");
  bodies = await gamberoBodies(accountId);
  assert(bodies.length === 7, "one message for scam→backup");

  const h4ck = await getH4ckStatus(accountId);
  assert(
    h4ck.gamberoMissionTargetId === null,
    "CivicNet Domo is not an onboarding mission target",
  );
  assert(
    h4ck.gamberoDailyTargetId === null &&
      h4ck.gamberoDailyTargetLabel === null &&
      h4ck.gamberoDailyObjectiveLabel === null,
    "daily fields always null",
  );

  // Legacy rows stuck on the old CivicNet Domo mission step skip.
  const legacyId = await createAccount(`smoke-gambero-legacy-${stamp}@example.com`);
  await upsertMyProfile(legacyId, `Leg${stamp.toString(36).slice(-6)}`, "legacy");
  await ensureOnboardingStarted(legacyId);
  await pool.query(
    `UPDATE gambero_onboarding
     SET step = 'mission', mission_target_id = $2,
         messages_sent = '["onb.work.01","onb.mission.01"]'::jsonb
     WHERE account_id = $1`,
    [legacyId, GAMBERO_MISSION_TARGET_ID],
  );
  await ensureOnboardingStarted(legacyId);
  await waitForStep(legacyId, "backup");
  const legacyStatus = await getOnboardingStatus(legacyId);
  assert(legacyStatus?.step === "backup", "legacy mission auto-skips to backup");
  assert(
    legacyStatus?.messagesSent.includes("onb.backup.01"),
    "legacy backup nudge after skip",
  );
  assert(
    legacyStatus?.messagesSent.includes("onb.market.01"),
    "legacy mid-onboarding still gets BigBlackMarket nudge once",
  );

  // Mid-onboarding on scam stays on scam; market nudge is catch-up only.
  const midId = await createAccount(`smoke-gambero-mid-${stamp}@example.com`);
  await upsertMyProfile(midId, `Mid${stamp.toString(36).slice(-6)}`, "mid");
  await ensureOnboardingStarted(midId);
  const midMoneyBefore = await moneyOf(midId);
  await pool.query(
    `UPDATE gambero_onboarding
     SET step = 'scam',
         messages_sent = '["onb.work.01","onb.steal.01","onb.steal.02","onb.scam.01"]'::jsonb
     WHERE account_id = $1`,
    [midId],
  );
  await ensureOnboardingStarted(midId);
  const midStatus = await getOnboardingStatus(midId);
  assert(midStatus?.step === "scam", "mid-onboarding scam step not rewound");
  assert(
    midStatus?.messagesSent.includes("onb.market.01"),
    "mid-onboarding receives BigBlackMarket nudge without install gate",
  );
  assert(
    (await moneyOf(midId)) === midMoneyBefore,
    "market catch-up does not pay Store price money",
  );
  {
    const store = await getStoreStatus(midId);
    const bm = store.catalog.find((c) => c.listing.id === "bigblackmarket")!;
    assert(
      bm.locked === false && bm.priceNow === 0,
      "mid-onboarding BigBlackMarket unlocked by step",
    );
  }

  // First Backup is free.
  const balBeforeBackup = await moneyOf(accountId);
  const firstBackup = await createBackup(accountId);
  assert(firstBackup.paid === 0, "first Backup is free");
  assert(
    (await moneyOf(accountId)) === balBeforeBackup,
    "first Backup does not charge money",
  );
  await onBackupCreated(accountId);
  await waitForStep(accountId, "final_mission");
  bodies = await gamberoBodies(accountId);
  assert(bodies.length === 8, "one message for backup→final_mission");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.final.01",
    ),
    "final tutorial offer after Backup",
  );
  assert(
    countBodiesMatching(bodies, /Interception/),
    "police tip folded into final offer",
  );

  const h4ckFinal = await getH4ckStatus(accountId);
  assert(
    h4ckFinal.gamberoMissionTargetId === GAMBERO_STEAL_TARGET_ID,
    "final job exposes DunaTheDog as mission target",
  );

  await ensureOnboardingStarted(accountId);
  assert(
    (await getOnboardingStatus(accountId))?.step === "final_mission",
    "final job waits for a new Steal",
  );
  assert(
    (await gamberoBodies(accountId)).length === 8,
    "re-ensure does not add a second final.01 bubble",
  );

  const moneyBeforeFinal = await moneyOf(accountId);
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: GAMBERO_STEAL_TARGET_ID,
    targetKind: GAMBERO_STEAL_TARGET_KIND,
  });
  const finalSteal = await forceCompleteJob(accountId, "succeeded");
  await onHackFinished(accountId, finalSteal);
  await waitForStep(accountId, "done");

  const done = await getOnboardingStatus(accountId);
  assert(done?.step === "done", "onboarding completed");
  assert(done?.completedAt, "completed_at set");
  assert(done?.messagesSent.includes("onb.final.02"), "final reward message");
  assert(
    done?.messagesSent.includes("onb.missions.01"),
    "Missions unlock message",
  );
  assert(
    (await moneyOf(accountId)) === moneyBeforeFinal + GAMBERO_FINAL_MISSION_REWARD,
    "final tutorial pays 5000 once",
  );
  bodies = await gamberoBodies(accountId);
  assert(bodies.length === 10, "final reward plus Missions unlock message");
  assert(
    bodies.some((b) => /missions arrive in the \*\*Missions\*\* app/i.test(b)),
    "Gambero says missions now come from the Missions app",
  );
  assert(
    !bodies.some((b) => /one job a day|daily jobs will look/i.test(b)),
    "copy no longer promises daily jobs",
  );

  const persisted = await ensureOnboardingStarted(accountId);
  assert(persisted?.step === "done", "progress survives re-ensure");
  assert(
    (await moneyOf(accountId)) === moneyBeforeFinal + GAMBERO_FINAL_MISSION_REWARD,
    "final reward not doubled on re-ensure",
  );

  // Players who finished before final_mission still get it once.
  const caughtId = await createAccount(`smoke-gambero-caught-${stamp}@example.com`);
  await upsertMyProfile(caughtId, `Cat${stamp.toString(36).slice(-6)}`, "caught");
  await ensureOnboardingStarted(caughtId);
  await pool.query(
    `UPDATE gambero_onboarding
     SET step = 'done', completed_at = now(),
         messages_sent = '["onb.work.01","onb.police.02"]'::jsonb
     WHERE account_id = $1`,
    [caughtId],
  );
  await ensureOnboardingStarted(caughtId);
  await waitForStep(caughtId, "final_mission");
  assert(
    (await getOnboardingStatus(caughtId))?.messagesSent.includes("onb.final.01"),
    "done players without final reward are reopened",
  );

  // Daily offers retired: always null, no new rows.
  assert((await ensureDailyJob(accountId)) === null, "no daily after done");
  await pool.query(
    `UPDATE gambero_onboarding
     SET completed_at = (now() AT TIME ZONE 'utc') - interval '1 day'
     WHERE account_id = $1`,
    [accountId],
  );
  assert((await ensureDailyJob(accountId)) === null, "no daily next day either");
  const { rows: dailyCount } = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM gambero_daily_jobs WHERE account_id = $1`,
    [accountId],
  );
  assert(dailyCount[0]!.n === 0, "no new daily rows created");

  await new Promise((r) => setTimeout(r, 150));
  console.log("SMOKE OK: gambero tutorial (one message, free unlocks, no daily)");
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
