/**
 * Police / heat: fail bump gradient, decay helpers, confiscation, lock formula, Backup protect.
 */
import "dotenv/config";
import {
  HEAT_COMPANY_MAX,
  HEAT_COMPANY_MIN,
  HEAT_PLAYER_EQUAL,
  HEAT_PLAYER_MAX,
  HEAT_PLAYER_MIN,
  HEAT_STATE_MAX,
  HEAT_STATE_MIN,
  POLICE_LOCK_BASE_MS,
  POLICE_LOCK_CAP_MS,
  TRACKING_AFTER_POLICE,
  TRACKING_DECAY_MS,
  TRACKING_FAIL_BUMP,
  companyLevelFromDataStock,
  decayTracking,
  heatFailBumpForTarget,
  heatFailBumpFromRelative,
  policeLockDurationMs,
  relativeLevelRatio,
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
import { listNotifications } from "../notifications/service.js";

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
  return id;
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
    "half week → half heat",
  );
  assert(TRACKING_FAIL_BUMP === 0.1, "NPC / equal-peer baseline 10%");
  assert(
    Math.abs(heatFailBumpForTarget("player", 100, 0) - HEAT_PLAYER_MIN) <
      0.0001,
    "player much weaker (ratio 0) → ~5%",
  );
  assert(
    Math.abs(heatFailBumpForTarget("player", 100, 50) - 0.075) < 0.0001,
    "player half-level continuous mid (~7.5%)",
  );
  assert(
    Math.abs(heatFailBumpForTarget("player", 100, 100) - HEAT_PLAYER_EQUAL) <
      0.0001,
    "player equal → ~10%",
  );
  assert(
    Math.abs(heatFailBumpForTarget("player", 100, 400) - HEAT_PLAYER_MAX) <
      0.0001,
    "player much stronger → 30%",
  );
  const midPlayer = heatFailBumpFromRelative(100, 200, {
    min: HEAT_PLAYER_MIN,
    equal: HEAT_PLAYER_EQUAL,
    max: HEAT_PLAYER_MAX,
  });
  assert(
    midPlayer > HEAT_PLAYER_EQUAL && midPlayer < HEAT_PLAYER_MAX,
    "player mid-gradient continuous (not tiered)",
  );
  assert(
    heatFailBumpForTarget("company", 100, 20) >= HEAT_COMPANY_MIN - 0.0001,
    "company floor ≥20%",
  );
  assert(
    heatFailBumpForTarget("company", 10, 400) <= HEAT_COMPANY_MAX + 0.0001,
    "company cap 50%",
  );
  assert(
    heatFailBumpForTarget("state", 100, 20) >= HEAT_STATE_MIN - 0.0001,
    "state floor ≥50%",
  );
  assert(
    heatFailBumpForTarget("state", 10, 400) <= HEAT_STATE_MAX + 0.0001,
    "state cap 100%",
  );
  assert(
    heatFailBumpForTarget("npc", 1, 999) === TRACKING_FAIL_BUMP,
    "NPC flat baseline",
  );
  assert(
    stateTempPower({ allies: 2, friendlyStates: 3, companiesInTerritory: 1 }) ===
      2 * 5 + 3 + 1,
    "state temp power formula",
  );
  assert(
    companyLevelFromDataStock(4) === 20,
    "company level proxy from data_stock",
  );
  assert(relativeLevelRatio(0, 10) === 10, "attacker level floors at 1");

  const stamp = Date.now();
  const accountId = await makeAccount(`smoke-police-${stamp}@example.com`);

  // Fund before paid Store unlocks (ServerHub 500+) and Backup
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
    "heat set to half after raid",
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

  // Fail bump without raid — NPC baseline +10%
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.2,
         tracking_updated_at = now(),
         police_lock_until = NULL
     WHERE account_id = $1`,
    [accountId],
  );
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "npc-cafe-wifi",
    targetKind: "npc",
  });
  const npcFail = await forceCompleteJob(accountId, "failed");
  assert(npcFail.status === "failed", "npc fail");
  assert(
    typeof npcFail.result?.heatBump === "number" &&
      Math.abs(Number(npcFail.result.heatBump) - TRACKING_FAIL_BUMP) < 0.001,
    "npc fail heatBump ~0.1",
  );
  const bumped = await getH4ckStatus(accountId);
  assert(
    Math.abs(bumped.tracking - (0.2 + TRACKING_FAIL_BUMP)) < 0.001,
    "NPC fail bumps heat by 0.1",
  );
  assert(
    bumped.constants.heatFailRanges.player.max === HEAT_PLAYER_MAX,
    "status exposes heat ranges",
  );

  // Company gradient endpoint (CivicNet soft target)
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.05,
         tracking_updated_at = now(),
         police_lock_until = NULL,
         memory_used = GREATEST(memory_used, 80)
     WHERE account_id = $1`,
    [accountId],
  );
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "company-civicnet-domo",
    targetKind: "company",
  });
  const companyFail = await forceCompleteJob(accountId, "failed");
  const companyBump = Number(companyFail.result?.heatBump ?? 0);
  assert(
    companyBump >= HEAT_COMPANY_MIN - 0.0001 &&
      companyBump <= HEAT_COMPANY_MAX + 0.0001,
    `company fail heat in 20–50% (got ${companyBump})`,
  );
  assert(
    companyFail.result?.targetLevelSource === "company_data_stock_proxy",
    "company uses data_stock proxy until employees exist",
  );

  // State gradient endpoint
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.05,
         tracking_updated_at = now(),
         police_lock_until = NULL
     WHERE account_id = $1`,
    [accountId],
  );
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: "state-portalia",
    targetKind: "state",
  });
  const stateFail = await forceCompleteJob(accountId, "failed");
  const stateBump = Number(stateFail.result?.heatBump ?? 0);
  assert(
    stateBump >= HEAT_STATE_MIN - 0.0001 && stateBump <= HEAT_STATE_MAX + 0.0001,
    `state fail heat in 50–100% (got ${stateBump})`,
  );

  // Player vs player gradient (weaker victim → ~5%)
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
  // Age victim past newbie shield
  await pool.query(
    `UPDATE accounts SET created_at = now() - interval '40 days' WHERE id = $1`,
    [victimId],
  );
  // Keep attacker under memory cap (no server → 100) while still stronger
  await pool.query(
    `UPDATE player_state
     SET tracking = 0.05,
         tracking_updated_at = now(),
         police_lock_until = NULL,
         memory_used = 80
     WHERE account_id = $1`,
    [accountId],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = 16 WHERE account_id = $1`,
    [victimId],
  );
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: victimId,
    targetKind: "player",
  });
  const pvpFail = await forceCompleteJob(accountId, "failed");
  const pvpBump = Number(pvpFail.result?.heatBump ?? 0);
  assert(
    pvpBump >= HEAT_PLAYER_MIN - 0.001 && pvpBump <= HEAT_PLAYER_EQUAL + 0.001,
    `weaker player fail heat near 5–10% (got ${pvpBump})`,
  );
  assert(
    pvpFail.result?.targetLevelSource === "player_memory",
    "player level from memory_used",
  );

  console.log("SMOKE OK: police / heat");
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
        heatGradient: {
          npc: TRACKING_FAIL_BUMP,
          company: companyBump,
          state: stateBump,
          playerWeaker: pvpBump,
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
