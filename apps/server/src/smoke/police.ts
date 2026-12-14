/**
 * Police / Interception: dynamic fail bumps, decay helpers, confiscation, lock, Backup.
 */
import "dotenv/config";
import {
  INTERCEPTION_FAIL_COMPANY_MAX,
  INTERCEPTION_FAIL_COMPANY_MIN,
  INTERCEPTION_FAIL_NATION_MAX,
  INTERCEPTION_FAIL_NATION_MIN,
  INTERCEPTION_FAIL_PERSON_MAX,
  INTERCEPTION_FAIL_PERSON_MIN,
  POLICE_LOCK_BASE_MS,
  POLICE_LOCK_CAP_MS,
  TRACKING_AFTER_POLICE,
  TRACKING_DECAY_MS,
  axisStat,
  companyLevelFromDataStock,
  decayTracking,
  interceptionFailBump,
  interceptionFailBumpForAttacker,
  interceptionFailBumpRange,
  policeLockDurationMs,
  stateTempPower,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { createBackup } from "../economy/serverhub.js";
import { getOsStatus } from "../economy/police.js";
import { installStoreApp } from "../economy/store.js";
import {
  forceCompleteJob,
  getH4ckStatus,
  startHack,
} from "../h4ck/service.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";
import { listNotifications } from "../notifications/service.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(email: string): Promise<string> {
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [id]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await markGamberoTutorialDone(id);
  return id;
}

async function attackerPower(accountId: string): Promise<number> {
  const { rows } = await pool.query<{
    has_server: boolean;
    power_level: number;
  }>(
    `SELECT has_server, power_level FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return axisStat(Boolean(rows[0]?.has_server), Number(rows[0]?.power_level ?? 0));
}

async function expectedBump(
  accountId: string,
  kind: "npc" | "company" | "state" | "player",
  targetId: string,
): Promise<number> {
  const power = await attackerPower(accountId);
  const secTarget = await resolveTargetSecurity({
    targetKind: kind,
    targetId,
  });
  return interceptionFailBumpForAttacker({
    kind,
    power,
    secTarget,
    fromAgent: false,
  });
}

async function main() {
  // --- Pure helpers ---
  assert(policeLockDurationMs(0) === POLICE_LOCK_BASE_MS, "base lock 30m");
  assert(
    policeLockDurationMs(10) === POLICE_LOCK_BASE_MS + 60_000,
    "+1m per 10 data",
  );
  assert(
    policeLockDurationMs(10_000) === POLICE_LOCK_CAP_MS,
    "lock capped at 3h",
  );
  assert(
    decayTracking(1, 0, TRACKING_DECAY_MS) === 0,
    "full bar decays to 0 in 1 week",
  );
  assert(
    Math.abs(decayTracking(1, 0, TRACKING_DECAY_MS / 2) - 0.5) < 0.0001,
    "half week → half Interception",
  );
  assert(INTERCEPTION_FAIL_PERSON_MIN === 0.05, "people min 5%");
  assert(INTERCEPTION_FAIL_PERSON_MAX === 0.2, "people max 20%");
  assert(INTERCEPTION_FAIL_COMPANY_MIN === 0.15, "company min 15%");
  assert(INTERCEPTION_FAIL_COMPANY_MAX === 0.5, "company max 50%");
  assert(INTERCEPTION_FAIL_NATION_MIN === 0.5, "nation min 50%");
  assert(INTERCEPTION_FAIL_NATION_MAX === 0.8, "nation max 80%");
  assert(
    interceptionFailBumpRange("player").min === INTERCEPTION_FAIL_PERSON_MIN,
    "player → person band",
  );
  assert(
    interceptionFailBumpRange("npc").min === INTERCEPTION_FAIL_PERSON_MIN,
    "NPC → person band",
  );
  assert(
    interceptionFailBumpRange("company").min === INTERCEPTION_FAIL_COMPANY_MIN,
    "company band",
  );
  assert(
    interceptionFailBumpRange("state").min === INTERCEPTION_FAIL_NATION_MIN,
    "state band",
  );
  assert(
    stateTempPower({ allies: 2, friendlyStates: 3, companiesInTerritory: 1 }) ===
      2 * 5 + 3 + 1,
    "state temp power formula",
  );
  assert(
    companyLevelFromDataStock(4) === 20,
    "company level proxy from data_stock (Sec)",
  );
  const easyPerson = interceptionFailBump({
    kind: "npc",
    power: 100,
    secTarget: 1,
  });
  assert(
    easyPerson >= INTERCEPTION_FAIL_PERSON_MIN &&
      easyPerson < INTERCEPTION_FAIL_PERSON_MIN + 0.02,
    "easy person near min",
  );

  const stamp = Date.now();
  const accountId = await makeAccount(`smoke-police-${stamp}@example.com`);

  // Fund before paid Store unlocks (ServerHub 100+) and Backup
  await pool.query(
    `UPDATE player_state SET money = 50_000 WHERE account_id = $1`,
    [accountId],
  );

  await installStoreApp(accountId, "h4ck");
  await installStoreApp(accountId, "moneybank");
  await installStoreApp(accountId, "serverhub");

  // Steal once → packet at risk
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "npc-cafe-wifi",
    targetKind: "npc",
  });
  const stole = await forceCompleteJob(accountId, "succeeded");
  assert(stole.status === "succeeded", "steal succeeded");

  const beforeBackup = await getH4ckStatus(accountId);
  assert(beforeBackup.packets.length >= 1, "has packet");
  assert(
    beforeBackup.packets.every((p) => !p.backedUp),
    "packets at risk before backup",
  );

  // Second steal after bumping memory — keep one unprotected after backup
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "npc-corner-pos",
    targetKind: "npc",
  });
  await forceCompleteJob(accountId, "succeeded");

  const mid = await getH4ckStatus(accountId);
  assert(mid.packets.length >= 2, "two packets");

  await createBackup(accountId);
  const backed = await getH4ckStatus(accountId);
  assert(
    backed.packets.every((p) => p.backedUp),
    "backup marks all current packets protected",
  );

  // New steal after backup → at risk
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "npc-delivery-bot",
    targetKind: "npc",
  });
  await forceCompleteJob(accountId, "succeeded");
  const afterNew = await getH4ckStatus(accountId);
  const risk = afterNew.packets.filter((p) => !p.backedUp);
  const safe = afterNew.packets.filter((p) => p.backedUp);
  assert(risk.length >= 1, "new packet at risk");
  assert(safe.length >= 1, "older packets still backed up");
  const riskQty = risk.reduce((s, p) => s + p.qty, 0);

  // Trip police with confiscation
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.95,
         tracking_updated_at = now(),
         police_lock_until = NULL
     WHERE account_id = $1`,
    [accountId],
  );
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "npc-office-print",
    targetKind: "npc",
  });
  const failed = await forceCompleteJob(accountId, "failed");
  assert(failed.status === "failed", "forced fail");

  const { rows: lockRows } = await pool.query<{
    police_lock_until: Date | null;
    tracking: number;
    memory_used: number;
  }>(
    `SELECT police_lock_until, tracking, memory_used
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  assert(lockRows[0]?.police_lock_until, "police lock set");
  assert(
    Number(lockRows[0]!.tracking) === TRACKING_AFTER_POLICE,
    "heat set to half after raid (Burner Identity 0)",
  );

  const expectedLockMs = policeLockDurationMs(riskQty);
  const until = lockRows[0]!.police_lock_until!.getTime();
  assert(
    until > Date.now() + expectedLockMs - 60_000,
    "lock duration includes confiscation minutes",
  );
  assert(
    until <= Date.now() + expectedLockMs + 5_000,
    "lock duration not wildly over",
  );

  const afterRaid = await getH4ckStatus(accountId);
  assert(
    afterRaid.packets.every((p) => p.backedUp),
    "only backed-up packets remain",
  );
  assert(
    afterRaid.packets.every((p) => !risk.some((r) => r.id === p.id)),
    "at-risk packets confiscated",
  );
  assert(afterRaid.policeLockUntil, "status exposes lock");

  const os = await getOsStatus(accountId);
  assert(os.policeLocked === true, "os status locked");
  assert(
    Math.abs(os.tracking - TRACKING_AFTER_POLICE) < 0.01,
    "os heat near half",
  );

  // Gameplay mutations blocked
  let blocked = false;
  try {
    await startHack(accountId, {
      hackType: "steal_data",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
    });
  } catch (err: unknown) {
    blocked =
      err instanceof Error &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "POLICE_LOCK";
  }
  assert(blocked, "startHack blocked during lock");

  const notes = await listNotifications(accountId);
  const policeNote = notes.notifications.find((n) => n.kind === "police_lock");
  assert(policeNote, "police OS notification");
  assert(
    typeof policeNote!.meta?.confiscatedQty === "number" &&
      policeNote!.meta.confiscatedQty === riskQty,
    "notification includes confiscated qty",
  );

  // Dynamic fail bump — people (NPC)
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.2,
         tracking_updated_at = now(),
         police_lock_until = NULL
     WHERE account_id = $1`,
    [accountId],
  );
  const npcExpected = await expectedBump(accountId, "npc", "npc-cafe-wifi");
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "npc-cafe-wifi",
    targetKind: "npc",
  });
  const npcFail = await forceCompleteJob(accountId, "failed");
  assert(npcFail.status === "failed", "npc fail");
  assert(
    typeof npcFail.result?.heatBump === "number" &&
      Math.abs(Number(npcFail.result.heatBump) - npcExpected) < 0.001,
    `npc fail heatBump ~${npcExpected}`,
  );
  const bumped = await getH4ckStatus(accountId);
  assert(
    Math.abs(bumped.tracking - (0.2 + npcExpected)) < 0.001,
    "NPC fail bumps Interception by dynamic amount",
  );
  assert(
    bumped.constants.interceptionFailPersonMin === INTERCEPTION_FAIL_PERSON_MIN &&
      bumped.constants.interceptionFailPersonMax ===
        INTERCEPTION_FAIL_PERSON_MAX &&
      bumped.constants.interceptionFailCompanyMin ===
        INTERCEPTION_FAIL_COMPANY_MIN &&
      bumped.constants.interceptionFailNationMax === INTERCEPTION_FAIL_NATION_MAX,
    "status exposes Interception fail bands",
  );

  // Company dynamic band
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.05,
         tracking_updated_at = now(),
         police_lock_until = NULL,
         memory_used = GREATEST(memory_used, 80)
     WHERE account_id = $1`,
    [accountId],
  );
  const companyExpected = await expectedBump(
    accountId,
    "company",
    "company-civicnet-domo",
  );
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "company-civicnet-domo",
    targetKind: "company",
  });
  const companyFail = await forceCompleteJob(accountId, "failed");
  const companyBump = Number(companyFail.result?.heatBump ?? 0);
  assert(
    Math.abs(companyBump - companyExpected) < 0.0001,
    `company fail heat dynamic (got ${companyBump}, expected ${companyExpected})`,
  );
  assert(
    companyBump >= INTERCEPTION_FAIL_COMPANY_MIN &&
      companyBump <= INTERCEPTION_FAIL_COMPANY_MAX,
    "company bump inside band",
  );

  // Nation dynamic band
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.05,
         tracking_updated_at = now(),
         police_lock_until = NULL
     WHERE account_id = $1`,
    [accountId],
  );
  const stateExpected = await expectedBump(accountId, "state", "state-jota");
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "state-jota",
    targetKind: "state",
  });
  const stateFail = await forceCompleteJob(accountId, "failed");
  const stateBump = Number(stateFail.result?.heatBump ?? 0);
  assert(
    Math.abs(stateBump - stateExpected) < 0.0001,
    `state fail heat dynamic (got ${stateBump})`,
  );
  assert(
    stateBump >= INTERCEPTION_FAIL_NATION_MIN &&
      stateBump <= INTERCEPTION_FAIL_NATION_MAX,
    "nation bump inside band",
  );

  // Player vs player: person band
  const victimId = await makeAccount(`smoke-police-victim-${stamp}@example.com`);
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [victimId, `Vic${stamp.toString(36).slice(-6)}`],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = 20, tracking = 0 WHERE account_id = $1`,
    [victimId],
  );
  await pool.query(
    `UPDATE accounts SET created_at = now() - interval '40 days' WHERE id = $1`,
    [victimId],
  );
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.05,
         tracking_updated_at = now(),
         police_lock_until = NULL,
         memory_used = 80
     WHERE account_id = $1`,
    [accountId],
  );
  const pvpExpected = await expectedBump(accountId, "player", victimId);
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: victimId,
    targetKind: "player",
  });
  const pvpFail = await forceCompleteJob(accountId, "failed");
  const pvpBump = Number(pvpFail.result?.heatBump ?? 0);
  assert(
    Math.abs(pvpBump - pvpExpected) < 0.001,
    `player fail heat dynamic (got ${pvpBump})`,
  );

  // Counter-hack still adds zero Interception (covered elsewhere; sanity via formula range)
  assert(
    interceptionFailBump({ kind: "npc", power: 1, secTarget: 1 }) >=
      INTERCEPTION_FAIL_PERSON_MIN,
    "formula still returns a positive person bump",
  );

  console.log("SMOKE OK: police / Interception");
  console.log(
    JSON.stringify(
      {
        lockFormula: true,
        decay: true,
        confiscation: true,
        backupProtect: true,
        heatAfterRaid: TRACKING_AFTER_POLICE,
        confiscatedQty: riskQty,
        lockMs: expectedLockMs,
        osGate: true,
        notification: true,
        interceptionFail: {
          person: npcExpected,
          company: companyBump,
          nation: stateBump,
          player: pvpBump,
        },
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
