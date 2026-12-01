/**
 * Local smoke for Gambero onboarding: nick → work → H4CK → steal/scam → mission → done.
 */
import "dotenv/config";
import {
  GAMBERO_MISSION_TARGET_ID,
  GAMBERO_NICK,
  GAMBERO_STEAL_TARGET_ID,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { takeJob } from "../economy/salary.js";
import { installStoreApp } from "../economy/store.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { buyFirstServer, createBackup } from "../economy/serverhub.js";
import {
  forceCompleteJob,
  getH4ckStatus,
  startHack,
} from "../h4ck/service.js";
import { listMessages } from "../social/chat.js";
import { upsertMyProfile } from "../social/profile.js";
import {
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

async function fund(accountId: string, amount: number): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await applyMoneyDelta(client, accountId, amount, "smoke", "fund");
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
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

async function main() {
  await ensureGamberoSeeded();
  const stamp = Date.now();
  const accountId = await createAccount(`smoke-gambero-${stamp}@example.com`);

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

  const again = await ensureOnboardingStarted(accountId);
  assert(
    again?.messagesSent.filter((k) => k === "onb.work.01").length === 1,
    "work.01 idempotent",
  );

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

  await installStoreApp(accountId, "workworkwork");
  await takeJob(accountId, "software_engineer");
  await onJobTaken(accountId);
  await waitForStep(accountId, "hack_app");
  assert(
    (await getOnboardingStatus(accountId))?.messagesSent.includes(
      "onb.hack_app.01",
    ),
    "nudge H4CK",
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

  await startHack(accountId, {
    hackType: "steal_data",
    targetId: GAMBERO_STEAL_TARGET_ID,
    targetKind: "company",
  });
  const stealDone = await forceCompleteJob(accountId, "succeeded");
  await onHackFinished(accountId, stealDone);
  await waitForStep(accountId, "scam");

  await startHack(accountId, {
    hackType: "scam",
    targetId: GAMBERO_STEAL_TARGET_ID,
    targetKind: "company",
  });
  const scamDone = await forceCompleteJob(accountId, "succeeded");
  await onHackFinished(accountId, scamDone);
  await waitForStep(accountId, "mission");

  const h4ck = await getH4ckStatus(accountId);
  assert(
    h4ck.gamberoMissionTargetId === GAMBERO_MISSION_TARGET_ID,
    "mission target exposed",
  );

  await startHack(accountId, {
    hackType: "steal_data",
    targetId: GAMBERO_MISSION_TARGET_ID,
    targetKind: "company",
  });
  const missionDone = await forceCompleteJob(accountId, "succeeded");
  await onHackFinished(accountId, missionDone);
  await waitForStep(accountId, "server");

  await installStoreApp(accountId, "serverhub");
  await fund(accountId, 50_000);
  await buyFirstServer(accountId);
  await onServerPurchased(accountId);
  await waitForStep(accountId, "backup");

  await createBackup(accountId);
  await onBackupCreated(accountId);
  await waitForStep(accountId, "done");

  const done = await getOnboardingStatus(accountId);
  assert(done?.step === "done", "onboarding completed");
  assert(done?.completedAt, "completed_at set");
  assert(done?.messagesSent.includes("onb.police.02"), "closing message");

  const persisted = await ensureOnboardingStarted(accountId);
  assert(persisted?.step === "done", "progress survives re-ensure");

  console.log("SMOKE OK: gambero onboarding");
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
