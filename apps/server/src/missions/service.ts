/**
 * Missions lifecycle: unlock after Gambero tutorial, rotate daily and weekly
 * jobs, track progress, pay rewards and the pack for finishing a period.
 */
import {
  MISSIONS_WEEKLY_MULTI_COUNT,
  isMissionTradeKind,
  missionTargetHackType,
  missionsBonusPack,
  missionsCount,
  missionsDailyRewardMoney,
  missionsPackCards,
  missionsTradeBrief,
  missionsTradeMinQty,
  missionsWeekStartUtc,
  missionsWeeklyRewardMoney,
  cheapestServerHubUpgradePrice,
  type AmarketPackKind,
  type HackJobView,
  type HackType,
  type MissionBonusView,
  type MissionKind,
  type MissionStatus,
  type MissionTargetRef,
  type MissionTradeKind,
  type MissionTradeStep,
  type MissionView,
  type MissionsStatusResponse,
  type ServerAxesLevels,
  type WeeklyMissionMode,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { grantMissionPack } from "../economy/amarket.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import {
  pickDailyMissions,
  pickWeeklyMissions,
  replaceFakeNewserJobsWithoutApp,
} from "./targets.js";
import { listFeasibleTradeMissions } from "./trades.js";

interface MissionRow {
  id: string;
  account_id: string;
  kind: MissionKind;
  period_key: string;
  slot: number;
  status: MissionStatus;
  title: string;
  brief: string;
  reward_money: number;
  weekly_mode: WeeklyMissionMode | null;
  targets: unknown;
  steps: unknown;
  offered_at: Date;
  completed_at: Date | null;
}

interface MissionProgress {
  targets: MissionTargetRef[];
  steps: MissionTradeStep[];
}

interface NewMission extends MissionProgress {
  brief: string;
  weeklyMode: WeeklyMissionMode | null;
}

function asHackType(raw: unknown): HackType | undefined {
  if (typeof raw !== "string") return undefined;
  if (
    raw === "steal_data" ||
    raw === "scam" ||
    raw === "disinfo" ||
    raw === "spy" ||
    raw === "hidden_port" ||
    raw === "sabotage" ||
    raw === "block_services" ||
    raw === "electoral_interference" ||
    raw === "counter_hack"
  ) {
    return raw;
  }
  return undefined;
}

function asTargets(raw: unknown): MissionTargetRef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is MissionTargetRef =>
        Boolean(row) &&
        typeof row === "object" &&
        typeof (row as MissionTargetRef).id === "string",
    )
    .map((row) => ({
      kind: row.kind,
      id: row.id,
      label: row.label,
      done: Boolean(row.done),
      hackType: asHackType(row.hackType) ?? "steal_data",
    }));
}

/** Only what the list of targets on the card does not already say. */
function missionBrief(count: number): string {
  return count > 1 ? `Finish all ${count} jobs.` : "";
}

function missionTitle(kind: MissionKind, slot: number): string {
  return `${kind === "daily" ? "Daily" : "Weekly"} mission ${slot}`;
}

function asSteps(raw: unknown): MissionTradeStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (row): row is MissionTradeStep =>
      Boolean(row) &&
      typeof row === "object" &&
      isMissionTradeKind((row as MissionTradeStep).kind),
  );
}

function progressOf(row: MissionRow): MissionProgress {
  return { targets: asTargets(row.targets), steps: asSteps(row.steps) };
}

function toView(row: MissionRow): MissionView {
  const progress = progressOf(row);
  return {
    id: row.id,
    kind: row.kind,
    slot: row.slot,
    status: row.status,
    // Rebuilt so jobs offered before several per period read the same way.
    title: missionTitle(row.kind, row.slot),
    brief:
      progress.targets.length > 0
        ? missionBrief(progress.targets.length)
        : row.brief.replace(
            / If you skip it, tomorrow brings a new job\.$/,
            "",
          ),
    periodKey: row.period_key,
    rewardMoney: Number(row.reward_money),
    weeklyMode: row.weekly_mode,
    ...progress,
    offeredAt: row.offered_at.toISOString(),
    completedAt: row.completed_at ? row.completed_at.toISOString() : null,
  };
}

async function tutorialDone(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ step: string }>(
    `SELECT step FROM gambero_onboarding WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.step === "done";
}

async function loadLevels(accountId: string): Promise<ServerAxesLevels> {
  const { rows } = await pool.query<{
    memory_level: number;
    power_level: number;
    speed_level: number;
    security_level: number;
    loot_level: number;
  }>(
    `SELECT memory_level, power_level, speed_level, security_level, loot_level
     FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  return {
    memoryLevel: Number(row?.memory_level ?? 0),
    powerLevel: Number(row?.power_level ?? 0),
    speedLevel: Number(row?.speed_level ?? 0),
    securityLevel: Number(row?.security_level ?? 0),
    lootLevel: Number(row?.loot_level ?? 0),
  };
}

async function inTransaction<T>(
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function installMissionsApp(accountId: string): Promise<void> {
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'missions', 0)
     ON CONFLICT DO NOTHING`,
    [accountId],
  );
}

export async function ensureMissionsUnlocked(
  accountId: string,
): Promise<boolean> {
  if (!(await tutorialDone(accountId))) return false;
  await installMissionsApp(accountId);
  await pool.query(
    `INSERT INTO player_mission_state (account_id, unlocked_at)
     VALUES ($1, now())
     ON CONFLICT (account_id) DO UPDATE
       SET unlocked_at = COALESCE(player_mission_state.unlocked_at, now()),
           updated_at = now()`,
    [accountId],
  );
  return true;
}

function currentPeriod(kind: MissionKind): string {
  const today = getGlobalClock().gameDayUtc;
  return kind === "daily" ? today : missionsWeekStartUtc(today);
}

async function expireStale(
  accountId: string,
  kind: MissionKind,
  currentKey: string,
): Promise<void> {
  await pool.query(
    `UPDATE player_missions
     SET status = 'expired'
     WHERE account_id = $1
       AND kind = $2
       AND status = 'offered'
       AND period_key <> $3`,
    [accountId, kind, currentKey],
  );
}

async function loadMissions(
  accountId: string,
  kind: MissionKind,
  periodKey: string,
): Promise<MissionRow[]> {
  const { rows } = await pool.query<MissionRow>(
    `SELECT * FROM player_missions
     WHERE account_id = $1 AND kind = $2 AND period_key = $3
     ORDER BY slot`,
    [accountId, kind, periodKey],
  );
  return rows;
}

/**
 * Every change to a period locks all its jobs in the same order, so two jobs
 * finishing together cannot both miss the pack for finishing the period.
 */
async function lockPeriod(
  client: PoolClient,
  accountId: string,
  kind: MissionKind,
  periodKey: string,
): Promise<MissionRow[]> {
  const { rows } = await client.query<MissionRow>(
    `SELECT * FROM player_missions
     WHERE account_id = $1 AND kind = $2 AND period_key = $3
     ORDER BY slot
     FOR UPDATE`,
    [accountId, kind, periodKey],
  );
  return rows;
}

async function rewriteOfferedFakeNewserJobs(
  accountId: string,
  rows: MissionRow[],
): Promise<MissionRow[]> {
  const out: MissionRow[] = [];
  for (const [index, row] of rows.entries()) {
    if (row.status !== "offered") {
      out.push(row);
      continue;
    }
    const before = asTargets(row.targets);
    const avoid =
      row.kind === "daily"
        ? [...out, ...rows.slice(index + 1)].flatMap((other) =>
            asTargets(other.targets).map(missionTargetHackType),
          )
        : [];
    const next = await replaceFakeNewserJobsWithoutApp(
      accountId,
      before,
      avoid,
    );
    if (!next) {
      out.push(row);
      continue;
    }
    const saved = await inTransaction(async (client) => {
      const locked = (
        await lockPeriod(client, accountId, row.kind, row.period_key)
      ).find((r) => r.id === row.id);
      if (!locked || locked.status !== "offered") return locked ?? row;
      // Keep any progress saved while the replacement was chosen.
      const targets = asTargets(locked.targets).map((target, i) =>
        target.done ? target : { ...target, hackType: next[i]?.hackType },
      );
      const { rows: updated } = await client.query<MissionRow>(
        `UPDATE player_missions
         SET targets = $2::jsonb, brief = $3
         WHERE id = $1
         RETURNING *`,
        [row.id, JSON.stringify(targets), missionBrief(targets.length)],
      );
      return updated[0] ?? locked;
    });
    out.push(saved);
  }
  return out;
}

async function buildMissions(
  accountId: string,
  kind: MissionKind,
  existing: MissionRow[],
): Promise<NewMission[]> {
  const missing = missionsCount(kind) - existing.length;
  const targets = existing.flatMap((row) => asTargets(row.targets));
  if (kind === "weekly") {
    const picks = await pickWeeklyMissions(
      accountId,
      missing,
      MISSIONS_WEEKLY_MULTI_COUNT,
      targets,
    );
    return picks.map((pick) => ({
      brief: missionBrief(pick.targets.length),
      weeklyMode: pick.mode,
      targets: pick.targets,
      steps: [],
    }));
  }
  const picks = await pickDailyMissions(
    accountId,
    await listFeasibleTradeMissions(accountId),
    missing,
    {
      targets,
      trades: existing.flatMap((row) => asSteps(row.steps).map((s) => s.kind)),
    },
  );
  return picks.map((pick): NewMission => {
    if (pick.trade) {
      const qty = missionsTradeMinQty(pick.trade);
      return {
        brief: missionsTradeBrief(pick.trade, qty),
        weeklyMode: null,
        targets: [],
        steps: [{ kind: pick.trade, done: false, qty }],
      };
    }
    return {
      brief: missionBrief(pick.targets.length),
      weeklyMode: null,
      targets: pick.targets,
      steps: [],
    };
  });
}

/** Fill the current period up to its number of jobs. */
async function ensureMissions(
  accountId: string,
  kind: MissionKind,
): Promise<void> {
  const periodKey = currentPeriod(kind);
  await expireStale(accountId, kind, periodKey);
  const existing = await loadMissions(accountId, kind, periodKey);
  if (existing.length >= missionsCount(kind)) return;
  const built = await buildMissions(accountId, kind, existing);
  if (built.length === 0) return;
  const price = cheapestServerHubUpgradePrice(await loadLevels(accountId));
  const reward = Math.max(
    0,
    kind === "daily"
      ? missionsDailyRewardMoney(price)
      : missionsWeeklyRewardMoney(price),
  );

  await inTransaction(async (client) => {
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtext('missions_offer'), hashtext($1))`,
      [`${accountId}:${kind}:${periodKey}`],
    );
    const { rows } = await client.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM player_missions
       WHERE account_id = $1 AND kind = $2 AND period_key = $3`,
      [accountId, kind, periodKey],
    );
    // A concurrent request already filled this period.
    if (rows[0]!.n !== existing.length) return;
    const used = new Set(existing.map((row) => row.slot));
    let slot = 1;
    for (const mission of built) {
      while (used.has(slot)) slot += 1;
      used.add(slot);
      await client.query(
        `INSERT INTO player_missions (
           account_id, kind, period_key, slot, title, brief, reward_money,
           weekly_mode, targets, steps
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb)`,
        [
          accountId,
          kind,
          periodKey,
          slot,
          missionTitle(kind, slot),
          mission.brief,
          reward,
          mission.weeklyMode,
          JSON.stringify(mission.targets),
          JSON.stringify(mission.steps),
        ],
      );
    }
  });
}

async function grantBonusIfEarned(
  client: PoolClient,
  accountId: string,
  kind: MissionKind,
  periodKey: string,
  completed: number,
): Promise<void> {
  if (completed < missionsCount(kind)) return;
  const pack = missionsBonusPack(kind);
  const { rowCount } = await client.query(
    `INSERT INTO player_mission_bonuses (account_id, kind, period_key, pack)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING`,
    [accountId, kind, periodKey, pack],
  );
  if (rowCount) await grantMissionPack(client, accountId, pack);
}

/**
 * Apply one action to the open jobs of a period, pay the jobs it finishes
 * and grant the pack when the whole period is done. Returns the money paid.
 */
async function advancePeriod(
  accountId: string,
  kind: MissionKind,
  periodKey: string,
  advance: (progress: MissionProgress) => MissionProgress | null,
): Promise<number> {
  return inTransaction(async (client) => {
    const rows = await lockPeriod(client, accountId, kind, periodKey);
    let completed = rows.filter((row) => row.status === "completed").length;
    let finishedNow = false;
    let paid = 0;
    for (const row of rows) {
      if (row.status !== "offered") continue;
      const next = advance(progressOf(row));
      if (!next) continue;
      const all = [...next.targets, ...next.steps];
      const done = all.length > 0 && all.every((item) => item.done);
      if (done) {
        const reward = Math.max(0, Number(row.reward_money));
        if (reward > 0) {
          await applyMoneyDelta(
            client,
            accountId,
            reward,
            "mission_reward",
            `Missions ${row.kind} reward`,
          );
          paid += reward;
        }
        completed += 1;
        finishedNow = true;
      }
      await client.query(
        `UPDATE player_missions
         SET targets = $2::jsonb, steps = $3::jsonb,
             status = CASE WHEN $4 THEN 'completed' ELSE status END,
             completed_at = CASE WHEN $4 THEN now() ELSE completed_at END
         WHERE id = $1`,
        [
          row.id,
          JSON.stringify(next.targets),
          JSON.stringify(next.steps),
          done,
        ],
      );
    }
    if (finishedNow) {
      await grantBonusIfEarned(client, accountId, kind, periodKey, completed);
    }
    return paid;
  });
}

export interface MissionTrade {
  kind: MissionTradeKind;
  qty: number;
}

function qualifyingTrades(trades: MissionTrade[]): MissionTrade[] {
  return trades.filter((t) => t.qty >= missionsTradeMinQty(t.kind));
}

/**
 * Offer today's jobs before a Mail or purchase moves items and money,
 * so the offer is judged on what the player had when acting.
 */
export async function prepareMissionTrade(
  accountId: string,
  trades: MissionTrade[],
): Promise<void> {
  if (qualifyingTrades(trades).length === 0) return;
  try {
    const today = currentPeriod("daily");
    const rows = await loadMissions(accountId, "daily", today);
    if (rows.length >= missionsCount("daily")) return;
    if (!(await ensureMissionsUnlocked(accountId))) return;
    await ensureMissions(accountId, "daily");
  } catch (err) {
    console.warn(`[missions] trade prepare failed for ${accountId}`, err);
  }
}

/**
 * Complete today's trade jobs after a committed Mail or purchase.
 * Returns the reward paid. Never throws: the action itself already happened.
 */
export async function onMissionTrade(
  accountId: string,
  trades: MissionTrade[],
): Promise<number> {
  const done = qualifyingTrades(trades);
  if (done.length === 0) return 0;
  const advance = (progress: MissionProgress): MissionProgress | null => {
    const fits = (step: MissionTradeStep) => {
      if (step.done) return false;
      const need = step.qty ?? missionsTradeMinQty(step.kind);
      return done.some((t) => t.kind === step.kind && t.qty >= need);
    };
    if (!progress.steps.some(fits)) return null;
    return {
      ...progress,
      steps: progress.steps.map((step) =>
        fits(step) ? { ...step, done: true } : step,
      ),
    };
  };
  try {
    const today = currentPeriod("daily");
    const rows = await loadMissions(accountId, "daily", today);
    if (!rows.some((r) => r.status === "offered" && advance(progressOf(r)))) {
      return 0;
    }
    return await advancePeriod(accountId, "daily", today, advance);
  } catch (err) {
    console.warn(`[missions] trade failed for ${accountId}`, err);
    return 0;
  }
}

export async function onMissionHackFinished(
  accountId: string,
  job: HackJobView,
): Promise<void> {
  if (job.status !== "succeeded") return;
  if (job.agentId) return;
  if (!(await ensureMissionsUnlocked(accountId))) return;
  await refreshMissions(accountId);

  const advance = (progress: MissionProgress): MissionProgress | null => {
    const fits = (t: MissionTargetRef) =>
      !t.done &&
      t.id === job.targetId &&
      t.kind === job.targetKind &&
      missionTargetHackType(t) === job.hackType;
    if (!progress.targets.some(fits)) return null;
    return {
      ...progress,
      targets: progress.targets.map((t) =>
        fits(t) ? { ...t, done: true } : t,
      ),
    };
  };

  for (const kind of ["daily", "weekly"] as const) {
    const periodKey = currentPeriod(kind);
    const rows = await loadMissions(accountId, kind, periodKey);
    if (rows.some((r) => r.status === "offered" && advance(progressOf(r)))) {
      await advancePeriod(accountId, kind, periodKey, advance);
    }
  }
}

export async function refreshMissions(accountId: string): Promise<void> {
  if (!(await ensureMissionsUnlocked(accountId))) return;
  await ensureMissions(accountId, "daily");
  await ensureMissions(accountId, "weekly");
}

async function loadPeriod(
  accountId: string,
  kind: MissionKind,
): Promise<{ missions: MissionView[]; bonus: MissionBonusView }> {
  const periodKey = currentPeriod(kind);
  const rows = await rewriteOfferedFakeNewserJobs(
    accountId,
    await loadMissions(accountId, kind, periodKey),
  );
  const { rows: granted } = await pool.query<{ pack: AmarketPackKind }>(
    `SELECT pack FROM player_mission_bonuses
     WHERE account_id = $1 AND kind = $2 AND period_key = $3`,
    [accountId, kind, periodKey],
  );
  const pack = granted[0]?.pack ?? missionsBonusPack(kind);
  return {
    missions: rows.map(toView),
    bonus: {
      pack,
      cards: missionsPackCards(pack),
      completed: rows.filter((row) => row.status === "completed").length,
      required: missionsCount(kind),
      granted: granted.length > 0,
    },
  };
}

export async function getMissionsStatus(
  accountId: string,
): Promise<MissionsStatusResponse> {
  const unlocked = await ensureMissionsUnlocked(accountId);
  const price = cheapestServerHubUpgradePrice(await loadLevels(accountId));
  if (!unlocked) {
    return {
      unlocked: false,
      dailyMissions: [],
      weeklyMissions: [],
      dailyBonus: null,
      weeklyBonus: null,
      cheapestUpgradePrice: price,
    };
  }
  await refreshMissions(accountId);
  const daily = await loadPeriod(accountId, "daily");
  const weekly = await loadPeriod(accountId, "weekly");
  return {
    unlocked: true,
    dailyMissions: daily.missions,
    weeklyMissions: weekly.missions,
    dailyBonus: daily.bonus,
    weeklyBonus: weekly.bonus,
    cheapestUpgradePrice: price,
  };
}

export function hookMissionsSafe(
  label: string,
  accountId: string,
  run: () => Promise<void>,
): void {
  void (async () => {
    try {
      await run();
    } catch (err) {
      console.warn(`[missions] ${label} failed for ${accountId}`, err);
    }
  })();
}
