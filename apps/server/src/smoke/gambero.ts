/**
 * Local smoke for Gambero onboarding + post-onboarding NPC daily jobs.
 */
import "dotenv/config";
import {
  BIG_BLACK_MARKET_PRICE,
  DUNA_THE_DOG_NPC_MONEY,
  DUNA_THE_DOG_STEAL_DURATION_MS,
  FIRST_SERVER_COST,
  GAMBERO_ACCOUNT_ID,
  GAMBERO_DAILY_TEMPLATES,
  GAMBERO_FINAL_MISSION_REWARD,
  GAMBERO_MISSION_TARGET_ID,
  GAMBERO_NICK,
  GAMBERO_STEAL_TARGET_ID,
  GAMBERO_STEAL_TARGET_KIND,
  GAMBERO_STEAL_TARGET_LABEL,
  GAMBERO_STEAL_TARGET_SEC,
  H4CK_PRICE,
  HACK_TIME_FLOOR_PLAYER_MIN,
  SERVERHUB_PRICE,
  WORKWORKWORK_PRICE,
  axisStat,
  stealMinutes,
  worldNpcStealDurationMsOverride,
  worldNpcTargetAvailableMoney,
} from "@h4ck/shared";
import { hackDurationMs } from "../h4ck/estimates.js";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { getGlobalClock } from "../clock.js";
import { takeJob, addGameDays } from "../economy/salary.js";
import { installStoreApp } from "../economy/store.js";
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
  // Curve for Sec 1 + starter Bandwidth would be 24 min; DunaTheDog overrides to 10s.
  assert(
    stealMinutes(
      GAMBERO_STEAL_TARGET_SEC,
      axisStat(true, 0),
      HACK_TIME_FLOOR_PLAYER_MIN,
    ) === 24,
    "Sec-1 curve still 24 min without override",
  );
  assert(
    worldNpcStealDurationMsOverride(GAMBERO_STEAL_TARGET_ID) ===
      DUNA_THE_DOG_STEAL_DURATION_MS,
    "DunaTheDog Steal override = 10s",
  );
  assert(
    hackDurationMs({
      hackType: "steal_data",
      secTarget: GAMBERO_STEAL_TARGET_SEC,
      speed: axisStat(true, 0),
      targetKind: "npc",
      activeJobId: "software_engineer",
      targetId: GAMBERO_STEAL_TARGET_ID,
    }) === DUNA_THE_DOG_STEAL_DURATION_MS,
    "DunaTheDog Steal stays 10s even with Software Engineer time factor",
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
  assert(
    (await moneyOf(accountId)) === WORKWORKWORK_PRICE,
    "Gambero credited WorkWorkWork price",
  );

  const again = await ensureOnboardingStarted(accountId);
  assert(
    again?.messagesSent.filter((k) => k === "onb.work.01").length === 1,
    "work.01 idempotent",
  );
  assert(
    (await moneyOf(accountId)) === WORKWORKWORK_PRICE,
    "WorkWorkWork credit not doubled",
  );

  // Concurrent ensureOnboardingStarted must not double-pay WorkWorkWork credit.
  const raceId = await createAccount(`smoke-gambero-race-${stamp}@example.com`);
  await upsertMyProfile(raceId, `Race_${stamp % 100000}`, "race");
  await Promise.all([
    ensureOnboardingStarted(raceId),
    ensureOnboardingStarted(raceId),
    ensureOnboardingStarted(raceId),
    ensureOnboardingStarted(raceId),
  ]);
  assert(
    (await moneyOf(raceId)) === WORKWORKWORK_PRICE,
    "concurrent onboarding credits WorkWorkWork once",
  );
  const { rows: raceLedger } = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM money_ledger
     WHERE account_id = $1 AND kind = 'gambero_onboarding'
       AND memo LIKE '%WorkWorkWork%'`,
    [raceId],
  );
  assert(raceLedger[0]!.n === 1, "one WorkWorkWork ledger row under concurrency");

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
  assert(conv[0], "DM with Gambero exists");
  const messages = await listMessages(accountId, conv[0]!.id);
  assert(
    messages.some(
      (m) => m.senderNick === GAMBERO_NICK && m.body.includes("WorkWorkWork"),
    ),
    "Gambero work nudge in chat",
  );
  assert(
    !messages.some((m) => /free/i.test(m.body) && m.body.includes("H4CK")),
    "no free-app claim for H4CK",
  );

  await installStoreApp(accountId, "workworkwork");
  assert((await moneyOf(accountId)) === 0, "WorkWorkWork spend clears stipend");
  await takeJob(accountId, "software_engineer");
  const afterSalary = await moneyOf(accountId);
  assert(afterSalary > 0, "takeJob pays salary");
  await onJobTaken(accountId);
  await waitForStep(accountId, "server");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.server.01",
    ),
    "nudge ServerHub before H4CK",
  );
  assert(
    (await moneyOf(accountId)) ===
      afterSalary + SERVERHUB_PRICE + FIRST_SERVER_COST,
    "Gambero credited ServerHub + first server on top of salary",
  );

  const beforeServerSpend = await moneyOf(accountId);
  await installStoreApp(accountId, "serverhub");
  await buyFirstServer(accountId);
  assert(
    (await moneyOf(accountId)) ===
      beforeServerSpend - SERVERHUB_PRICE - FIRST_SERVER_COST,
    "ServerHub + first node spent",
  );
  await onServerPurchased(accountId);
  await waitForStep(accountId, "hack_app");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.hack_app.01",
    ),
    "nudge H4CK after server",
  );
  assert(
    (await moneyOf(accountId)) ===
      beforeServerSpend - SERVERHUB_PRICE - FIRST_SERVER_COST + H4CK_PRICE,
    "Gambero credited H4CK price after server spend",
  );

  const serverNudge = await listMessages(accountId, conv[0]!.id);
  const serverBody =
    serverNudge.find(
      (m) => m.senderNick === GAMBERO_NICK && m.body.includes("ServerHub"),
    )?.body ?? "";
  assert(
    serverBody.includes("Disk space and faster hacks"),
    "ServerHub nudge explains Disk space and faster hacks",
  );
  assert(
    !serverBody.includes("CivicNet Domo"),
    "ServerHub nudge does not push CivicNet Domo as a now-goal",
  );

  await installStoreApp(accountId, "h4ck");
  await onAppInstalled(accountId, "h4ck");
  await waitForStep(accountId, "steal");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.steal.01",
    ),
    "steal nudge",
  );

  const { rows: duna } = await pool.query<{
    sec_rating: number;
    money: string;
    label: string;
  }>(
    `SELECT sec_rating, money::text, label FROM world_targets WHERE id = $1`,
    [GAMBERO_STEAL_TARGET_ID],
  );
  assert(duna[0]?.sec_rating === GAMBERO_STEAL_TARGET_SEC, "DunaTheDog Sec 1");
  assert(duna[0]?.label === "DunaTheDog", "DunaTheDog label");
  assert(Number(duna[0]?.money) === DUNA_THE_DOG_NPC_MONEY, "DunaTheDog money 10");

  await startHack(accountId, {
    hackType: "steal_data",
    targetId: GAMBERO_STEAL_TARGET_ID,
    targetKind: GAMBERO_STEAL_TARGET_KIND,
  });
  const running = await getH4ckStatus(accountId);
  assert(running.activeJob, "Steal job running");
  const stealEnds = new Date(running.activeJob!.endsAt).getTime();
  const stealSkew = Math.abs(stealEnds - Date.now() - DUNA_THE_DOG_STEAL_DURATION_MS);
  assert(
    stealSkew < 2_500,
    `DunaTheDog Steal ends in ~10s (skew ${stealSkew}ms)`,
  );
  const stealDone = await forceCompleteJob(accountId, "succeeded");
  await onHackFinished(accountId, stealDone);
  await waitForStep(accountId, "market");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.market.01",
    ),
    "BigBlackMarket nudge after first Steal",
  );
  const moneyBeforeMarket = await moneyOf(accountId);
  assert(
    moneyBeforeMarket >= BIG_BLACK_MARKET_PRICE,
    "Gambero credited BigBlackMarket price",
  );

  await installStoreApp(accountId, "bigblackmarket");
  await onAppInstalled(accountId, "bigblackmarket");
  await waitForStep(accountId, "scam");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.market.02",
    ),
    "BigBlackMarket install ack",
  );
  assert(
    (await moneyOf(accountId)) === moneyBeforeMarket - BIG_BLACK_MARKET_PRICE,
    "BigBlackMarket spend clears stipend",
  );
  // Concurrent market credit must not double-pay.
  await Promise.all([
    onAppInstalled(accountId, "bigblackmarket"),
    onHackFinished(accountId, stealDone),
    ensureOnboardingStarted(accountId),
  ]);
  assert(
    (await moneyOf(accountId)) === moneyBeforeMarket - BIG_BLACK_MARKET_PRICE,
    "BigBlackMarket credit not doubled",
  );

  await startHack(accountId, {
    hackType: "scam",
    targetId: GAMBERO_STEAL_TARGET_ID,
    targetKind: GAMBERO_STEAL_TARGET_KIND,
  });
  const scamDone = await forceCompleteJob(accountId, "succeeded");
  await onHackFinished(accountId, scamDone);
  await waitForStep(accountId, "backup");

  const h4ck = await getH4ckStatus(accountId);
  assert(
    h4ck.gamberoMissionTargetId === null,
    "CivicNet Domo is not an onboarding mission target",
  );
  assert(
    !(await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.mission.01",
    ),
    "no CivicNet Domo mission nudge after first scam",
  );
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.backup.01",
    ),
    "backup nudge after DunaTheDog scam",
  );

  // Legacy rows stuck on the old CivicNet Domo mission step skip without that steal.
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
  assert(legacyStatus?.missionTargetId === null, "legacy mission target cleared");
  assert(
    legacyStatus?.messagesSent.includes("onb.backup.01"),
    "legacy backup nudge after skip",
  );
  assert(
    legacyStatus?.messagesSent.includes("onb.market.01"),
    "legacy mid-onboarding still gets BigBlackMarket credit once",
  );
  assert(
    (await moneyOf(legacyId)) === WORKWORKWORK_PRICE + BIG_BLACK_MARKET_PRICE,
    "legacy catch-up credits WorkWorkWork + BigBlackMarket only once each",
  );

  // Mid-onboarding on scam (pre-market step) stays on scam; credit is catch-up only.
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
    "mid-onboarding receives BigBlackMarket credit without install gate",
  );
  assert(
    (await moneyOf(midId)) === midMoneyBefore + BIG_BLACK_MARKET_PRICE,
    "mid-onboarding BigBlackMarket credit is atomic once",
  );
  await ensureOnboardingStarted(midId);
  assert(
    (await moneyOf(midId)) === midMoneyBefore + BIG_BLACK_MARKET_PRICE,
    "mid-onboarding BigBlackMarket credit not doubled",
  );

  // First Backup is free (no wallet top-up required).
  const balBeforeBackup = await moneyOf(accountId);
  const firstBackup = await createBackup(accountId);
  assert(firstBackup.paid === 0, "first Backup is free");
  assert(
    (await moneyOf(accountId)) === balBeforeBackup,
    "first Backup does not charge money",
  );
  await onBackupCreated(accountId);
  await waitForStep(accountId, "final_mission");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.police.02",
    ),
    "police tips before sample daily",
  );
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.final.01",
    ),
    "sample daily offer after Backup",
  );

  const h4ckFinal = await getH4ckStatus(accountId);
  assert(
    h4ckFinal.gamberoMissionTargetId === GAMBERO_STEAL_TARGET_ID,
    "sample daily exposes DunaTheDog as mission target",
  );
  assert(
    h4ckFinal.gamberoMissionTargetLabel === GAMBERO_STEAL_TARGET_LABEL,
    "sample daily exposes DunaTheDog label",
  );

  // Earlier tutorial Steal must not auto-complete the sample daily.
  await ensureOnboardingStarted(accountId);
  assert(
    (await getOnboardingStatus(accountId))?.step === "final_mission",
    "sample daily waits for a new Steal",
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
  assert(done?.messagesSent.includes("onb.final.02"), "sample daily reward message");
  assert(
    (await moneyOf(accountId)) === moneyBeforeFinal + GAMBERO_FINAL_MISSION_REWARD,
    "sample daily pays 5000 once",
  );
  const { rows: finalLedger } = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM money_ledger
     WHERE account_id = $1 AND kind = 'gambero_onboarding'
       AND memo LIKE '%sample daily%'`,
    [accountId],
  );
  assert(finalLedger[0]!.n === 1, "one sample daily ledger row");

  const persisted = await ensureOnboardingStarted(accountId);
  assert(persisted?.step === "done", "progress survives re-ensure");
  assert(
    (await moneyOf(accountId)) === moneyBeforeFinal + GAMBERO_FINAL_MISSION_REWARD,
    "sample daily reward not doubled on re-ensure",
  );

  // Players who finished before final_mission still get the sample daily once.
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
    "done players without sample daily are reopened",
  );

  // Same game day as completion → no daily yet (copy: tomorrow's whisper)
  const sameDay = await ensureDailyJob(accountId);
  assert(sameDay === null, "no daily on completion day");

  await pool.query(
    `UPDATE gambero_onboarding
     SET completed_at = (now() AT TIME ZONE 'utc') - interval '1 day'
     WHERE account_id = $1`,
    [accountId],
  );

  const daily = await ensureDailyJob(accountId);
  assert(daily, "daily offered next game day");
  assert(daily.status === "offered", "daily offered");
  assert(daily.templateId === GAMBERO_DAILY_TEMPLATES[0]!.id, "first template");
  assert(
    daily.targetId === GAMBERO_DAILY_TEMPLATES[0]!.targetId,
    "NPC target (no peer)",
  );
  assert(daily.gameDay === getGlobalClock().gameDayUtc, "today's game day");

  const againDaily = await ensureDailyJob(accountId);
  assert(againDaily?.id === daily.id, "one job per day idempotent");

  const { rows: dailyCount } = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM gambero_daily_jobs WHERE account_id = $1`,
    [accountId],
  );
  assert(dailyCount[0]!.n === 1, "exactly one daily row");

  const h4ckDaily = await getH4ckStatus(accountId);
  assert(
    h4ckDaily.gamberoDailyTargetId === daily.targetId,
    "H4CK exposes daily target",
  );
  assert(
    h4ckDaily.gamberoDailyTargetLabel === daily.targetLabel,
    "H4CK exposes daily label",
  );

  const { rows: moneyBefore } = await pool.query<{
    money: string;
    fame: string;
  }>(
    `SELECT money::text, fame::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const fameBefore = Number(moneyBefore[0]!.fame);
  const balanceBefore = Number(moneyBefore[0]!.money);

  await startHack(accountId, {
    hackType: "steal_data",
    targetId: daily.targetId,
    targetKind: "company",
  });
  const dailyHack = await forceCompleteJob(accountId, "succeeded");
  // forceComplete already hooks onHackFinished; call explicitly then poll.
  await onHackFinished(accountId, dailyHack);

  const payDeadline = Date.now() + 4000;
  let afterPay: {
    money: string;
    fame: string;
    status: string;
    reward_paid: boolean;
  } | null = null;
  while (Date.now() < payDeadline) {
    const { rows } = await pool.query<{
      money: string;
      fame: string;
      status: string;
      reward_paid: boolean;
    }>(
      `SELECT ps.money::text, ps.fame::text, d.status, d.reward_paid
       FROM player_state ps
       JOIN gambero_daily_jobs d ON d.account_id = ps.account_id
       WHERE ps.account_id = $1 AND d.id = $2`,
      [accountId, daily.id],
    );
    afterPay = rows[0] ?? null;
    if (afterPay?.status === "completed" && afterPay.reward_paid) break;
    await new Promise((r) => setTimeout(r, 40));
  }
  assert(afterPay?.status === "completed", "daily completed");
  assert(afterPay?.reward_paid, "reward paid");
  assert(
    Number(afterPay!.money) === balanceBefore + daily.rewardMoney,
    "money reward only",
  );
  assert(Number(afterPay!.fame) === fameBefore, "fame unchanged");

  let msgs = await listMessages(accountId, conv[0]!.id);
  const msgDeadline = Date.now() + 4000;
  while (
    Date.now() < msgDeadline &&
    !msgs.some((m) => m.body.includes(`${daily.rewardMoney} money landed`))
  ) {
    await new Promise((r) => setTimeout(r, 40));
    msgs = await listMessages(accountId, conv[0]!.id);
  }
  assert(
    msgs.some((m) => m.body.includes("Today's whisper")),
    "daily offer chat",
  );
  assert(
    msgs.some((m) => m.body.includes(`${daily.rewardMoney} money landed`)),
    "daily done chat",
  );

  // Second game day → new job (still one per day)
  const tomorrow = addGameDays(getGlobalClock().gameDayUtc, 1);
  const tomorrowDate = new Date(`${tomorrow}T12:00:00.000Z`);
  const next = await ensureDailyJob(accountId, tomorrowDate);
  assert(next, "next day daily");
  assert(next.gameDay === tomorrow, "next day stamp");
  assert(next.templateId === GAMBERO_DAILY_TEMPLATES[1]!.id, "rotates template");
  assert(next.id !== daily.id, "new row for new day");

  // Let forceComplete's fire-and-forget onHackFinished settle before closing pool.
  await new Promise((r) => setTimeout(r, 150));
  console.log("SMOKE OK: gambero onboarding + daily");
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
