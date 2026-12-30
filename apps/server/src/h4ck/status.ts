/** Read H4CK status for an account (tracking decay, active job, targets, constants). */
import {
  GAMBERO_STEAL_TARGET_ID,
  GAMBERO_STEAL_TARGET_LABEL,
  NEWBIE_DATA_THRESHOLD,
  NEWBIE_POWER_LEVEL_EXIT,
  NEWBIE_PROTECTION_DAYS,
  NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION,
  NEW_PLAYER_SCAM_LIMIT_DAYS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  POLICE_LOCK_BASE_MS,
  POLICE_LOCK_CAP_MS,
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  INTERCEPTION_FAIL_COMPANY_MAX,
  INTERCEPTION_FAIL_COMPANY_MIN,
  INTERCEPTION_FAIL_NATION_MAX,
  INTERCEPTION_FAIL_NATION_MIN,
  INTERCEPTION_FAIL_PERSON_MAX,
  INTERCEPTION_FAIL_PERSON_MIN,
  TRACKING_DECAY_MS,
  approxHackHours,
  gamberoTutorialInProgress,
  parallelThreadsManualSlotCap,
  parallelThreadsNextCost,
  serverAxesStats,
  type H4ckStatusResponse,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { config } from "../config.js";
import { pool, query } from "../db/pool.js";
import { memoryStatusFromRow } from "../economy/memory.js";
import { applyTrackingDecay } from "../economy/police.js";
import {
  getActiveMissionTargetId,
  getOnboardingStepForStore,
} from "../gambero/service.js";
import { playDaysSince } from "./newbie.js";
import { listPackets } from "./packets.js";
import { requireH4ckInstalled } from "./guards.js";
import { completeDueJobsForAttacker } from "./jobs.js";
import { listTargetsFor } from "./targets.js";
import { loadVirusHackMods } from "../economy/virusEffects.js";
import type { HackJobRow, PlayerHackRow } from "./types.js";
import { jobToView } from "./types.js";

export async function getH4ckStatus(
  accountId: string,
): Promise<H4ckStatusResponse> {
  await requireH4ckInstalled(accountId);

  // Complete due jobs before returning status
  await completeDueJobsForAttacker(accountId);

  const clock = getGlobalClock();
  const nowMs = new Date(clock.nowUtc).getTime();

  const decayClient = await pool.connect();
  let tracking = 0;
  let policeLockUntil: Date | null = null;
  let row: PlayerHackRow;
  try {
    await decayClient.query("BEGIN");
    tracking = await applyTrackingDecay(decayClient, accountId, nowMs);
    const { rows } = await decayClient.query<PlayerHackRow>(
      `SELECT ps.money::text, ps.memory_cap, ps.memory_used, ps.has_server,
              ps.memory_level, ps.power_level, ps.speed_level, ps.security_level,
              ps.loot_level, ps.tracking, ps.tracking_updated_at, ps.active_job_id,
              ps.parallel_threads_level, ps.police_lock_until, a.created_at
       FROM player_state ps
       JOIN accounts a ON a.id = ps.account_id
       WHERE ps.account_id = $1`,
      [accountId],
    );
    const found = rows[0];
    if (!found) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }
    row = found;
    policeLockUntil = row.police_lock_until;
    await decayClient.query("COMMIT");
  } catch (err) {
    await decayClient.query("ROLLBACK");
    throw err;
  } finally {
    decayClient.release();
  }

  const { rows: running } = await query<HackJobRow>(
    `SELECT * FROM hack_jobs
     WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL AND helper_id IS NULL
     ORDER BY started_at ASC`,
    [accountId],
  );
  const activeJobs = running.map(jobToView);
  const parallelThreadsLevel = row.parallel_threads_level ?? 0;
  const manualHackSlotCap = parallelThreadsManualSlotCap(parallelThreadsLevel);

  const playDays = playDaysSince(row.created_at, new Date(clock.nowUtc));
  const levels = {
    memoryLevel: row.memory_level,
    powerLevel: row.power_level,
    speedLevel: row.speed_level,
    securityLevel: row.security_level,
    lootLevel: row.loot_level ?? 0,
  };
  const stats = serverAxesStats(row.has_server, levels);

  return {
    installed: true,
    money: Number(row.money),
    memory: memoryStatusFromRow(row),
    tracking,
    policeLockUntil: policeLockUntil
      ? policeLockUntil.toISOString()
      : null,
    hasServer: row.has_server,
    levels,
    stats,
    approxEasyHackHours: approxHackHours({
      hasServer: row.has_server,
      speedLevel: levels.speedLevel,
      securityLevel: levels.securityLevel,
    }),
    activeJob: activeJobs[0] ?? null,
    activeJobs,
    parallelThreadsLevel,
    manualHackSlotCap,
    manualHackSlotsUsed: activeJobs.length,
    nextParallelThreadsCost: parallelThreadsNextCost(parallelThreadsLevel),
    packets: await listPackets(accountId),
    targets: await listTargetsFor(accountId, {
      accountId,
      power: stats.power,
      speed: stats.speed,
      activeJobId: row.active_job_id,
      hasServer: row.has_server,
      tutorialInProgress: gamberoTutorialInProgress(
        await getOnboardingStepForStore(accountId),
      ),
      virusMods: await loadVirusHackMods(accountId),
    }),
    constants: {
      npcSalePerUnit: NPC_DATA_SALE_PRICE_PER_UNIT,
      /** Always 0 — scam v2 has no floor (wire field for old clients). */
      scamMinTake: 0,
      /** Always 0 — softcap removed (wire field for old clients). */
      scamSoftcap: 0,
      /** @deprecated Prefer scamPctMin */
      scamPct: SCAM_PCT_MIN,
      /** Same as scamPctMin (legacy linear alias). */
      scamPctPerPacket: SCAM_PCT_MIN,
      scamPctMin: SCAM_PCT_MIN,
      scamPctCap: SCAM_PCT_CAP,
      scamPacketsForCap: SCAM_PACKETS_FOR_CAP,
      newbieDataThreshold: NEWBIE_DATA_THRESHOLD,
      newbieProtectionDays: NEWBIE_PROTECTION_DAYS,
      newbiePowerLevelExit: NEWBIE_POWER_LEVEL_EXIT,
      newPlayerScamLimitDays: NEW_PLAYER_SCAM_LIMIT_DAYS,
      newPlayerScamDailyLimitFraction: NEW_PLAYER_SCAM_DAILY_LIMIT_FRACTION,
      interceptionFailPersonMin: INTERCEPTION_FAIL_PERSON_MIN,
      interceptionFailPersonMax: INTERCEPTION_FAIL_PERSON_MAX,
      interceptionFailCompanyMin: INTERCEPTION_FAIL_COMPANY_MIN,
      interceptionFailCompanyMax: INTERCEPTION_FAIL_COMPANY_MAX,
      interceptionFailNationMin: INTERCEPTION_FAIL_NATION_MIN,
      interceptionFailNationMax: INTERCEPTION_FAIL_NATION_MAX,
      /** @deprecated Prefer interceptionFailPersonMin */
      interceptionFailPerson: INTERCEPTION_FAIL_PERSON_MIN,
      /** @deprecated Prefer interceptionFailCompanyMin */
      interceptionFailCompany: INTERCEPTION_FAIL_COMPANY_MIN,
      /** @deprecated Prefer interceptionFailNationMin */
      interceptionFailNation: INTERCEPTION_FAIL_NATION_MIN,
      /** @deprecated Prefer interceptionFailPersonMin */
      trackingFailBump: INTERCEPTION_FAIL_PERSON_MIN,
      trackingDecayMs: TRACKING_DECAY_MS,
      policeLockBaseMs: POLICE_LOCK_BASE_MS,
      policeLockCapMs: POLICE_LOCK_CAP_MS,
    },
    ...(await (async () => {
      const missionId = await getActiveMissionTargetId(accountId);
      return {
        gamberoMissionTargetId: missionId,
        gamberoMissionTargetLabel:
          missionId === GAMBERO_STEAL_TARGET_ID
            ? GAMBERO_STEAL_TARGET_LABEL
            : null,
      };
    })()),
    gamberoDailyTargetId: null,
    gamberoDailyTargetLabel: null,
    gamberoDailyObjectiveLabel: null,
    gameDayUtc: clock.gameDayUtc,
    playDays,
    ...(config.devCheats ? { devCheats: true as const } : {}),
  };
}
