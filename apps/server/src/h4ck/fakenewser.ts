/** FakeNewser status: nation list and running nation-only jobs. */
import {
  isFakeNewserHackType,
  parallelThreadsManualSlotCap,
  type FakeNewserStatusResponse,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool, query } from "../db/pool.js";
import { applyTrackingDecay } from "../economy/police.js";
import { requireFakeNewserInstalled } from "./guards.js";
import { completeDueJobsForAttacker } from "./jobs.js";
import { searchTargetsFor } from "./targets.js";
import type { HackJobRow, PlayerHackRow } from "./types.js";
import { jobToView } from "./types.js";

export async function getFakeNewserStatus(
  accountId: string,
): Promise<FakeNewserStatusResponse> {
  await requireFakeNewserInstalled(accountId);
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
  const activeJobs = running
    .map(jobToView)
    .filter((job) => isFakeNewserHackType(job.hackType));
  const parallelThreadsLevel = row.parallel_threads_level ?? 0;
  const nations = await searchTargetsFor(accountId, {
    category: "nation",
    limit: 40,
    appGate: "fakenewser",
  });

  return {
    installed: true,
    money: Number(row.money),
    tracking,
    policeLockUntil: policeLockUntil ? policeLockUntil.toISOString() : null,
    activeJobs,
    manualHackSlotCap: parallelThreadsManualSlotCap(parallelThreadsLevel),
    manualHackSlotsUsed: running.length,
    nations: nations.results,
  };
}
