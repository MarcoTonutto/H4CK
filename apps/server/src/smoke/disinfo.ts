/**
 * Disinfo MVP smoke: prefs seed, shift formula, scam-like duration, nation-only start.
 */
import "dotenv/config";
import {
  DISINFO_TIME_MULT,
  SERVERHUB_PRICE,
  axisStat,
  disinfoShiftPct,
  hackDurationMinutes,
  preferenceSimilarity,
  statePowerFromSeed,
  stateTargetSecurity,
  stateWorldTargetId,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { installStoreApp } from "../economy/store.js";
import {
  ensureNationPrefsSeeded,
  getPreferencePct,
  getLiveNationMod,
} from "../economy/nationPrefs.js";
import {
  forceCompleteJob,
  startHack,
} from "../h4ck/service.js";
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
  await markGamberoTutorialDone(id);
  return id;
}

async function main() {
  assert(Math.abs(disinfoShiftPct(0) - 0.001) < 1e-9, "shift @0");
  assert(Math.abs(disinfoShiftPct(1000) - 1) < 1e-9, "shift @1000");
  assert(
    Math.abs(preferenceSimilarity([50, 50], [50, 50]) - 1) < 1e-9,
    "sim identical",
  );
  assert(
    preferenceSimilarity([0, 0], [100, 100]) === 0,
    "sim opposite",
  );

  // Disinfo keeps max(120m, steal_raw × DISINFO_TIME_MULT); scam is the short 1–5 min window.
  assert(DISINFO_TIME_MULT === 2.5, "DISINFO_TIME_MULT constant");
  const durationOpts = {
    secTarget: 500,
    speed: 10,
    targetKind: "state" as const,
  };
  const disinfoMin = hackDurationMinutes({
    ...durationOpts,
    hackType: "disinfo",
  });
  const scamMin = hackDurationMinutes({ ...durationOpts, hackType: "scam" });
  const stealMin = hackDurationMinutes({
    ...durationOpts,
    hackType: "steal_data",
  });
  assert(
    disinfoMin === Math.max(120, ((120 * 500) / 10) * DISINFO_TIME_MULT),
    "disinfo curve",
  );
  assert(scamMin <= 5, "scam short window ≤5 min");
  assert(disinfoMin > stealMin, "disinfo slower than steal on same Sec/V");
  assert(disinfoMin > scamMin, "disinfo longer than short scam");

  await ensureNationPrefsSeeded();
  // Reset so repeated smoke runs can still observe an upward shift.
  await pool.query(
    `UPDATE nation_sector_prefs
     SET preference = 40, updated_at = now()
     WHERE nation_id = 'golia' AND sector_id = 'defense'`,
  );
  const before = await getPreferencePct("golia", "defense");
  assert(before > 0 && before < 100, "seeded pref room to rise");

  const stamp = Date.now();
  const accountId = await makeAccount(`smoke-disinfo-${stamp}@example.com`);
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [accountId, 1000 + SERVERHUB_PRICE],
  );
  await installStoreApp(accountId, "h4ck");
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'fakenewser', 0)
     ON CONFLICT DO NOTHING`,
    [accountId],
  );
  await installStoreApp(accountId, "serverhub");
  await pool.query(
    `UPDATE player_state
     SET has_server = TRUE, power_level = 20, speed_level = 20
     WHERE account_id = $1`,
    [accountId],
  );

  // Seed some nation data so shift is visible
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'state', $2, 'Golia', 400, 'steal', TRUE, TRUE)`,
    [accountId, stateWorldTargetId("golia")],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = 400 WHERE account_id = $1`,
    [accountId],
  );

  const modBefore = await getLiveNationMod("golia", "defense", true);

  const job = await startHack(accountId, {
    hackType: "disinfo",
    targetId: stateWorldTargetId("golia"),
    targetKind: "state",
    sectorId: "defense",
    direction: "up",
  });
  assert(job.hackType === "disinfo", "job type");
  assert(job.disinfoSectorId === "defense", "sector on job");
  assert(job.disinfoDirection === "up", "direction on job");

  const goliaSec = stateTargetSecurity(statePowerFromSeed("golia"));
  const speed = axisStat(true, 20);
  const expectedMin = hackDurationMinutes({
    hackType: "disinfo",
    secTarget: goliaSec,
    speed,
    targetKind: "state",
  });
  const durationMin =
    (new Date(job.endsAt).getTime() - new Date(job.startedAt).getTime()) /
    60_000;
  assert(
    Math.abs(durationMin - expectedMin) < 0.5,
    `disinfo job duration (~${expectedMin}m, got ${durationMin})`,
  );
  const scamLive = hackDurationMinutes({
    hackType: "scam",
    secTarget: goliaSec,
    speed,
    targetKind: "state",
  });
  assert(scamLive <= 5, "live scam short ≤5m");
  assert(expectedMin > scamLive, "live disinfo longer than short scam");

  const done = await forceCompleteJob(accountId, "succeeded");
  assert(done.status === "succeeded", "disinfo succeeded");
  assert(done.result?.ok === true, "result ok");
  const after = await getPreferencePct("golia", "defense");
  assert(after > before, `pref rose ${before} → ${after}`);

  const modAfter = await getLiveNationMod("golia", "defense", true);
  assert(modAfter >= modBefore, "nationMod reacts immediately");

  // Nation-only validation
  let blocked = false;
  try {
    await startHack(accountId, {
      hackType: "disinfo",
      targetId: "npc-parking-meter",
      targetKind: "npc",
      sectorId: "software",
      direction: "down",
    });
  } catch (err) {
    blocked = true;
    assert(
      err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "DISINFO_NATION_ONLY",
      "nation-only code",
    );
  }
  assert(blocked, "npc disinfo blocked");

  console.log("SMOKE OK: disinfo");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
