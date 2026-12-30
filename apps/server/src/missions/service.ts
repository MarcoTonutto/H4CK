/**
 * Missions lifecycle: unlock after Gambero tutorial, rotate daily/weekly,
 * spawn secret jobs, track progress, pay rewards.
 */
import {
  MISSIONS_SECRET_DATA_QTY_MAX,
  MISSIONS_SECRET_DATA_QTY_MIN,
  MISSIONS_SECRET_WAIT_DAYS_MAX,
  MISSIONS_SECRET_WAIT_DAYS_MIN,
  MISSIONS_WEEKLY_MULTI_COUNT,
  isMissionTradeKind,
  missionTargetHackType,
  missionsDailyRewardMoney,
  missionsHackTypeLabel,
  missionsTradeBrief,
  missionsTradeMinQty,
  missionsWeekStartUtc,
  missionsWeeklyRewardMoney,
  cheapestServerHubUpgradePrice,
  secretPackForDifficulty,
  type HackJobView,
  type HackType,
  type MissionKind,
  type MissionStatus,
  type MissionTargetRef,
  type MissionTradeKind,
  type MissionView,
  type MissionsStatusResponse,
  type SecretMissionDifficulty,
  type SecretMissionStep,
  type SecretPackKind,
  type ServerAxesLevels,
  type WeeklyMissionMode,
} from "@h4ck/shared";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { grantMissionPack } from "../economy/amarket.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { insertMissionPacket } from "../h4ck/packets.js";
import { isAppInstalled } from "../economy/store.js";
import {
  pickDailyMission,
  pickSecretDataSource,
  pickWeeklyTargets,
  listSocialPlayers,
  replaceFakeNewserJobsWithoutApp,
} from "./targets.js";
import { listFeasibleTradeMissions } from "./trades.js";

interface MissionRow {
  id: string;
  account_id: string;
  kind: MissionKind;
  period_key: string;
  status: MissionStatus;
  title: string;
  brief: string;
  reward_money: number;
  reward_pack: SecretPackKind | null;
  reward_data_qty: number | null;
  weekly_mode: WeeklyMissionMode | null;
  secret_difficulty: number | null;
  targets: unknown;
  steps: unknown;
  offered_at: Date;
  completed_at: Date | null;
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

function jobLine(target: MissionTargetRef): string {
  return `${missionsHackTypeLabel(missionTargetHackType(target))} on ${target.label}`;
}

function asSteps(raw: unknown): SecretMissionStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (row): row is SecretMissionStep =>
      Boolean(row) &&
      typeof row === "object" &&
      typeof (row as SecretMissionStep).kind === "string",
  );
}

function toView(row: MissionRow): MissionView {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    title: row.title,
    brief: row.brief,
    periodKey: row.period_key,
    rewardMoney: Number(row.reward_money),
    rewardPack: row.reward_pack,
    rewardDataQty: row.reward_data_qty,
    weeklyMode: row.weekly_mode,
    secretDifficulty:
      row.secret_difficulty === 1 ||
      row.secret_difficulty === 2 ||
      row.secret_difficulty === 3
        ? row.secret_difficulty
        : null,
    targets: asTargets(row.targets),
    steps: asSteps(row.steps),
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

function addUtcDays(gameDay: string, days: number): string {
  const d = new Date(`${gameDay}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function randomWaitDays(): number {
  return randomInt(
    MISSIONS_SECRET_WAIT_DAYS_MIN,
    MISSIONS_SECRET_WAIT_DAYS_MAX + 1,
  );
}

function randomDataQty(): number {
  return randomInt(
    MISSIONS_SECRET_DATA_QTY_MIN,
    MISSIONS_SECRET_DATA_QTY_MAX + 1,
  );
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
  const clock = getGlobalClock();
  await pool.query(
    `INSERT INTO player_mission_state (account_id, unlocked_at, next_secret_on)
     VALUES ($1, now(), $2::date)
     ON CONFLICT (account_id) DO UPDATE
       SET unlocked_at = COALESCE(player_mission_state.unlocked_at, now()),
           next_secret_on = COALESCE(
             player_mission_state.next_secret_on,
             EXCLUDED.next_secret_on
           ),
           updated_at = now()`,
    [accountId, addUtcDays(clock.gameDayUtc, randomWaitDays())],
  );
  return true;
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

async function rewriteOfferedFakeNewserJobs(
  accountId: string,
  row: MissionRow | null,
): Promise<MissionRow | null> {
  if (!row || row.status !== "offered") return row;
  const next = await replaceFakeNewserJobsWithoutApp(
    accountId,
    asTargets(row.targets),
  );
  if (!next) return row;
  const brief =
    row.kind === "weekly" && row.weekly_mode === "multiple"
      ? `Finish these jobs: ${next.map((target) => jobLine(target)).join("; ")}. If you skip it, next week brings a new job.`
      : row.kind === "weekly"
        ? `${jobLine(next[0]!)}. This one sits well above your server. If you skip it, next week brings a new job.`
        : `${jobLine(next[0]!)}. If you skip it, tomorrow brings a new job.`;
  const { rows } = await pool.query<MissionRow>(
    `UPDATE player_missions
     SET targets = $2::jsonb, brief = $3
     WHERE id = $1 AND status = 'offered'
     RETURNING *`,
    [row.id, JSON.stringify(next), brief],
  );
  return rows[0] ?? row;
}

async function loadMission(
  accountId: string,
  kind: MissionKind,
  periodKey: string,
): Promise<MissionRow | null> {
  const { rows } = await pool.query<MissionRow>(
    `SELECT * FROM player_missions
     WHERE account_id = $1 AND kind = $2 AND period_key = $3`,
    [accountId, kind, periodKey],
  );
  return rows[0] ?? null;
}

async function insertMission(
  accountId: string,
  row: {
    kind: MissionKind;
    periodKey: string;
    title: string;
    brief: string;
    rewardMoney: number;
    rewardPack: SecretPackKind | null;
    rewardDataQty: number | null;
    weeklyMode: WeeklyMissionMode | null;
    secretDifficulty: SecretMissionDifficulty | null;
    targets: MissionTargetRef[];
    steps: SecretMissionStep[];
  },
): Promise<MissionRow> {
  const { rows } = await pool.query<MissionRow>(
    `INSERT INTO player_missions (
       account_id, kind, period_key, title, brief, reward_money,
       reward_pack, reward_data_qty, weekly_mode, secret_difficulty,
       targets, steps
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb)
     ON CONFLICT (account_id, kind, period_key) DO UPDATE
       SET title = player_missions.title
     RETURNING *`,
    [
      accountId,
      row.kind,
      row.periodKey,
      row.title,
      row.brief,
      row.rewardMoney,
      row.rewardPack,
      row.rewardDataQty,
      row.weeklyMode,
      row.secretDifficulty,
      JSON.stringify(row.targets),
      JSON.stringify(row.steps),
    ],
  );
  return rows[0]!;
}

async function ensureDaily(accountId: string): Promise<MissionRow | null> {
  const clock = getGlobalClock();
  await expireStale(accountId, "daily", clock.gameDayUtc);
  const existing = await loadMission(accountId, "daily", clock.gameDayUtc);
  if (existing) return existing;
  const pick = await pickDailyMission(
    accountId,
    await listFeasibleTradeMissions(accountId),
  );
  if (!pick) return null;
  const price = cheapestServerHubUpgradePrice(await loadLevels(accountId));
  const reward = missionsDailyRewardMoney(price);
  const steps: SecretMissionStep[] = [];
  let line: string;
  if (pick.trade) {
    const qty = missionsTradeMinQty(pick.trade);
    steps.push({ kind: pick.trade, done: false, qty });
    line = missionsTradeBrief(pick.trade, qty);
  } else {
    line = `${jobLine(pick.targets[0]!)}.`;
  }
  return insertMission(accountId, {
    kind: "daily",
    periodKey: clock.gameDayUtc,
    title: "Daily mission",
    brief: `${line} If you skip it, tomorrow brings a new job.`,
    rewardMoney: Math.max(0, reward),
    rewardPack: null,
    rewardDataQty: null,
    weeklyMode: null,
    secretDifficulty: null,
    targets: pick.targets,
    steps,
  });
}

async function ensureWeekly(accountId: string): Promise<MissionRow | null> {
  const clock = getGlobalClock();
  const week = missionsWeekStartUtc(clock.gameDayUtc);
  await expireStale(accountId, "weekly", week);
  const existing = await loadMission(accountId, "weekly", week);
  if (existing) return existing;
  const mode: WeeklyMissionMode = Math.random() < 0.5 ? "strong" : "multiple";
  const targets = await pickWeeklyTargets(
    accountId,
    mode,
    MISSIONS_WEEKLY_MULTI_COUNT,
  );
  if (targets.length === 0) return null;
  const price = cheapestServerHubUpgradePrice(await loadLevels(accountId));
  const reward = missionsWeeklyRewardMoney(price);
  const brief =
    mode === "strong"
      ? `${jobLine(targets[0]!)}. This one sits well above your server.`
      : `Finish these jobs: ${targets.map((t) => jobLine(t)).join("; ")}.`;
  return insertMission(accountId, {
    kind: "weekly",
    periodKey: week,
    title: "Weekly mission",
    brief: `${brief} If you skip it, next week brings a new job.`,
    rewardMoney: Math.max(0, reward),
    rewardPack: null,
    rewardDataQty: null,
    weeklyMode: mode,
    secretDifficulty: null,
    targets,
    steps: [],
  });
}

function pickOne<T>(rows: T[]): T | null {
  if (rows.length === 0) return null;
  return rows[Math.floor(Math.random() * rows.length)]!;
}

async function buildSecret(
  accountId: string,
): Promise<{
  title: string;
  brief: string;
  difficulty: SecretMissionDifficulty;
  steps: SecretMissionStep[];
} | null> {
  const people = await listSocialPlayers(accountId);
  if (people.length === 0) return null;
  const attackable = people.filter((p) => !p.shielded);
  const roll = randomInt(0, 5);
  if (roll === 0) {
    const a = pickOne(people)!;
    return {
      title: "Secret: say hello",
      brief: `Write a message to ${a.label} on UserFaces.`,
      difficulty: 1,
      steps: [
        {
          kind: "write",
          done: false,
          playerId: a.id,
          playerLabel: a.label,
        },
      ],
    };
  }
  if (roll === 1 && people.length >= 2) {
    const shuffled = [...people].sort(() => Math.random() - 0.5);
    const a = shuffled[0]!;
    const b = shuffled[1]!;
    return {
      title: "Secret: two hellos",
      brief: `Write to ${a.label} and to ${b.label}.`,
      difficulty: 1,
      steps: [
        {
          kind: "write_two",
          done: false,
          playerId: a.id,
          playerLabel: a.label,
          playerIdB: b.id,
          playerLabelB: b.label,
        },
      ],
    };
  }
  if (roll === 2) {
    const a = pickOne(people)!;
    return {
      title: "Secret: add a friend",
      brief: `Add ${a.label} as a friend on UserFaces.`,
      difficulty: 1,
      steps: [
        {
          kind: "friend",
          done: false,
          playerId: a.id,
          playerLabel: a.label,
        },
      ],
    };
  }
  if (roll === 3 && attackable.length > 0) {
    const a = pickOne(attackable)!;
    return {
      title: "Secret: write, then steal",
      brief: `Write to ${a.label}, then Steal data from them in H4CK.`,
      difficulty: 2,
      steps: [
        {
          kind: "write",
          done: false,
          playerId: a.id,
          playerLabel: a.label,
        },
        {
          kind: "steal",
          done: false,
          playerId: a.id,
          playerLabel: a.label,
        },
      ],
    };
  }
  if (attackable.length > 0) {
    const a = pickOne(attackable)!;
    return {
      title: "Secret: write, steal, apologize",
      brief: `Write to ${a.label}, Steal data from them, then write again to apologize.`,
      difficulty: 3,
      steps: [
        {
          kind: "write",
          done: false,
          playerId: a.id,
          playerLabel: a.label,
        },
        {
          kind: "steal",
          done: false,
          playerId: a.id,
          playerLabel: a.label,
        },
        {
          kind: "apologize",
          done: false,
          playerId: a.id,
          playerLabel: a.label,
        },
      ],
    };
  }
  const a = pickOne(people)!;
  return {
    title: "Secret: say hello",
    brief: `Write a message to ${a.label} on UserFaces.`,
    difficulty: 1,
    steps: [
      {
        kind: "write",
        done: false,
        playerId: a.id,
        playerLabel: a.label,
      },
    ],
  };
}

async function ensureSecret(accountId: string): Promise<MissionRow | null> {
  const clock = getGlobalClock();
  const { rows: open } = await pool.query<MissionRow>(
    `SELECT * FROM player_missions
     WHERE account_id = $1 AND kind = 'secret' AND status = 'offered'
     ORDER BY offered_at DESC LIMIT 1`,
    [accountId],
  );
  if (open[0]) return open[0];

  const { rows: stateRows } = await pool.query<{
    next_secret_on: string | Date | null;
    secret_seq: number;
  }>(
    `SELECT next_secret_on::text, secret_seq
     FROM player_mission_state WHERE account_id = $1`,
    [accountId],
  );
  const nextOn = stateRows[0]?.next_secret_on
    ? String(stateRows[0].next_secret_on).slice(0, 10)
    : null;
  if (nextOn && clock.gameDayUtc < nextOn) return null;

  const built = await buildSecret(accountId);
  if (!built) {
    await pool.query(
      `UPDATE player_mission_state
       SET next_secret_on = $2::date, updated_at = now()
       WHERE account_id = $1`,
      [accountId, addUtcDays(clock.gameDayUtc, 1)],
    );
    return null;
  }
  const seq = Number(stateRows[0]?.secret_seq ?? 0) + 1;
  const pack = secretPackForDifficulty(built.difficulty);
  const qty = randomDataQty();
  const inserted = await insertMission(accountId, {
    kind: "secret",
    periodKey: `secret-${seq}`,
    title: built.title,
    brief: built.brief,
    rewardMoney: 0,
    rewardPack: pack,
    rewardDataQty: qty,
    weeklyMode: null,
    secretDifficulty: built.difficulty,
    targets: [],
    steps: built.steps,
  });
  await pool.query(
    `UPDATE player_mission_state
     SET secret_seq = $2, next_secret_on = NULL, updated_at = now()
     WHERE account_id = $1`,
    [accountId, seq],
  );
  return inserted;
}

async function payCompletion(
  client: PoolClient,
  accountId: string,
  row: MissionRow,
): Promise<void> {
  if (row.reward_money > 0) {
    await applyMoneyDelta(
      client,
      accountId,
      row.reward_money,
      "mission_reward",
      `Missions ${row.kind} reward`,
    );
  }
  if (row.reward_pack) {
    await grantMissionPack(client, accountId, row.reward_pack);
  }
  if (row.reward_data_qty && row.reward_data_qty > 0) {
    const source = await pickSecretDataSource(
      (row.secret_difficulty as SecretMissionDifficulty) || 1,
    );
    if (source) {
      const { rows: mem } = await client.query<{
        memory_cap: number;
        memory_used: number;
      }>(
        `SELECT memory_cap, memory_used FROM player_state
         WHERE account_id = $1 FOR UPDATE`,
        [accountId],
      );
      const free = Math.max(
        0,
        Number(mem[0]?.memory_cap ?? 0) - Number(mem[0]?.memory_used ?? 0),
      );
      const qty = Math.min(row.reward_data_qty, free);
      if (qty > 0) {
        await insertMissionPacket(client, {
          ownerAccountId: accountId,
          subjectKind: source.kind,
          subjectId: source.id,
          subjectLabel: source.label,
          qty,
          missionId: row.id,
        });
        await client.query(
          `UPDATE player_state
           SET memory_used = memory_used + $2, updated_at = now()
           WHERE account_id = $1`,
          [accountId, qty],
        );
      }
    }
  }
}

async function completeIfReady(accountId: string, row: MissionRow): Promise<void> {
  if (row.status !== "offered") return;
  const targets = asTargets(row.targets);
  const steps = asSteps(row.steps);
  const targetsDone =
    targets.length === 0 || targets.every((t) => t.done);
  const stepsDone = steps.length === 0 || steps.every((s) => s.done);
  if (!targetsDone || !stepsDone) return;
  if (targets.length === 0 && steps.length === 0) return;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<MissionRow>(
      `SELECT * FROM player_missions WHERE id = $1 FOR UPDATE`,
      [row.id],
    );
    const locked = rows[0];
    if (!locked || locked.status !== "offered") {
      await client.query("ROLLBACK");
      return;
    }
    await payCompletion(client, accountId, locked);
    await client.query(
      `UPDATE player_missions
       SET status = 'completed', completed_at = now()
       WHERE id = $1`,
      [row.id],
    );
    if (locked.kind === "secret") {
      const clock = getGlobalClock();
      await client.query(
        `UPDATE player_mission_state
         SET next_secret_on = $2::date, updated_at = now()
         WHERE account_id = $1`,
        [accountId, addUtcDays(clock.gameDayUtc, randomWaitDays())],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function saveProgress(
  row: MissionRow,
  targets: MissionTargetRef[],
  steps: SecretMissionStep[],
): Promise<MissionRow> {
  const { rows } = await pool.query<MissionRow>(
    `UPDATE player_missions
     SET targets = $2::jsonb, steps = $3::jsonb
     WHERE id = $1 AND status = 'offered'
     RETURNING *`,
    [row.id, JSON.stringify(targets), JSON.stringify(steps)],
  );
  if (rows[0]) return rows[0];
  // A trade job may have completed meanwhile; keep its progress.
  const { rows: current } = await pool.query<MissionRow>(
    `SELECT * FROM player_missions WHERE id = $1`,
    [row.id],
  );
  return current[0] ?? row;
}

export interface MissionTrade {
  kind: MissionTradeKind;
  qty: number;
}

function qualifyingTrades(trades: MissionTrade[]): MissionTrade[] {
  return trades.filter((t) => t.qty >= missionsTradeMinQty(t.kind));
}

/**
 * Offer today's job before a Mail or purchase moves items and money,
 * so the offer is judged on what the player had when acting.
 */
export async function prepareMissionTrade(
  accountId: string,
  trades: MissionTrade[],
): Promise<void> {
  if (qualifyingTrades(trades).length === 0) return;
  try {
    const today = getGlobalClock().gameDayUtc;
    if (await loadMission(accountId, "daily", today)) return;
    if (!(await ensureMissionsUnlocked(accountId))) return;
    await ensureDaily(accountId);
  } catch (err) {
    console.warn(`[missions] trade prepare failed for ${accountId}`, err);
  }
}

/**
 * Complete today's trade job after a committed Mail or purchase.
 * Returns the reward paid. Never throws: the action itself already happened.
 */
export async function onMissionTrade(
  accountId: string,
  trades: MissionTrade[],
): Promise<number> {
  const done = qualifyingTrades(trades);
  if (done.length === 0) return 0;
  try {
    const today = getGlobalClock().gameDayUtc;
    const row = await loadMission(accountId, "daily", today);
    if (!row || row.status !== "offered") return 0;
    const fits = (step: SecretMissionStep) => {
      if (step.done || !isMissionTradeKind(step.kind)) return false;
      const need = step.qty ?? missionsTradeMinQty(step.kind);
      return done.some((t) => t.kind === step.kind && t.qty >= need);
    };
    if (!asSteps(row.steps).some(fits)) return 0;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<MissionRow>(
        `SELECT * FROM player_missions WHERE id = $1 FOR UPDATE`,
        [row.id],
      );
      const locked = rows[0];
      if (!locked || locked.status !== "offered") {
        await client.query("ROLLBACK");
        return 0;
      }
      const steps = asSteps(locked.steps).map((step) =>
        fits(step) ? { ...step, done: true } : step,
      );
      await payCompletion(client, accountId, locked);
      await client.query(
        `UPDATE player_missions
         SET steps = $2::jsonb, status = 'completed', completed_at = now()
         WHERE id = $1`,
        [row.id, JSON.stringify(steps)],
      );
      await client.query("COMMIT");
      return Math.max(0, Number(locked.reward_money));
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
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

  const { rows } = await pool.query<MissionRow>(
    `SELECT * FROM player_missions
     WHERE account_id = $1 AND status = 'offered'`,
    [accountId],
  );
  for (const row of rows) {
    const targets = asTargets(row.targets).map((t) =>
      t.id === job.targetId &&
      t.kind === job.targetKind &&
      missionTargetHackType(t) === job.hackType
        ? { ...t, done: true }
        : t,
    );
    const steps = asSteps(row.steps).map((step) => {
      if (job.hackType !== "steal_data") return step;
      if (step.kind !== "steal" || step.done) return step;
      const priorWrite = asSteps(row.steps).find((s) => s.kind === "write");
      if (priorWrite && !priorWrite.done) return step;
      if (step.playerId && step.playerId === job.targetId) {
        return { ...step, done: true };
      }
      return step;
    });
    const saved = await saveProgress(row, targets, steps);
    await completeIfReady(accountId, saved);
  }
}

export async function onMissionChat(
  accountId: string,
  peerId: string,
): Promise<void> {
  if (!(await ensureMissionsUnlocked(accountId))) return;
  await refreshMissions(accountId);
  const { rows } = await pool.query<MissionRow>(
    `SELECT * FROM player_missions
     WHERE account_id = $1 AND kind = 'secret' AND status = 'offered'`,
    [accountId],
  );
  const row = rows[0];
  if (!row) return;
  const steps = asSteps(row.steps);
  let wrote = false;
  const next = steps.map((step) => {
    if (step.done) return step;
    if (step.kind === "write" && step.playerId === peerId) {
      wrote = true;
      return { ...step, done: true };
    }
    if (step.kind === "write_two") {
      const hitA = step.playerId === peerId;
      const hitB = step.playerIdB === peerId;
      if (!hitA && !hitB) return step;
      const doneA = hitA || Boolean((step as SecretMissionStep & { doneA?: boolean }).doneA);
      const doneB = hitB || Boolean((step as SecretMissionStep & { doneB?: boolean }).doneB);
      wrote = true;
      return {
        ...step,
        done: doneA && doneB,
        doneA,
        doneB,
      } as SecretMissionStep;
    }
    if (step.kind === "apologize" && step.playerId === peerId) {
      const steal = steps.find((s) => s.kind === "steal");
      if (steal && !steal.done) return step;
      wrote = true;
      return { ...step, done: true };
    }
    return step;
  });
  if (!wrote) return;
  const saved = await saveProgress(row, asTargets(row.targets), next);
  await completeIfReady(accountId, saved);
}

export async function onMissionFriend(
  accountId: string,
  friendAccountId: string,
): Promise<void> {
  if (!(await ensureMissionsUnlocked(accountId))) return;
  await refreshMissions(accountId);
  const { rows } = await pool.query<MissionRow>(
    `SELECT * FROM player_missions
     WHERE account_id = $1 AND kind = 'secret' AND status = 'offered'`,
    [accountId],
  );
  const row = rows[0];
  if (!row) return;
  const steps = asSteps(row.steps).map((step) =>
    step.kind === "friend" && step.playerId === friendAccountId
      ? { ...step, done: true }
      : step,
  );
  const saved = await saveProgress(row, asTargets(row.targets), steps);
  await completeIfReady(accountId, saved);
}

export async function refreshMissions(accountId: string): Promise<void> {
  if (!(await ensureMissionsUnlocked(accountId))) return;
  await ensureDaily(accountId);
  await ensureWeekly(accountId);
  await ensureSecret(accountId);
}

export async function getMissionsStatus(
  accountId: string,
): Promise<MissionsStatusResponse> {
  const unlocked = await ensureMissionsUnlocked(accountId);
  const price = cheapestServerHubUpgradePrice(await loadLevels(accountId));
  if (!unlocked) {
    return {
      unlocked: false,
      daily: null,
      weekly: null,
      secret: null,
      nextSecretOn: null,
      cheapestUpgradePrice: price,
    };
  }
  await refreshMissions(accountId);
  const clock = getGlobalClock();
  const week = missionsWeekStartUtc(clock.gameDayUtc);
  let daily = await loadMission(accountId, "daily", clock.gameDayUtc);
  let weekly = await loadMission(accountId, "weekly", week);
  daily = await rewriteOfferedFakeNewserJobs(accountId, daily);
  weekly = await rewriteOfferedFakeNewserJobs(accountId, weekly);
  const { rows: secretRows } = await pool.query<MissionRow>(
    `SELECT * FROM player_missions
     WHERE account_id = $1 AND kind = 'secret' AND status IN ('offered', 'completed')
     ORDER BY offered_at DESC LIMIT 1`,
    [accountId],
  );
  const secret = secretRows[0] ?? null;
  const { rows: stateRows } = await pool.query<{ next_secret_on: string | null }>(
    `SELECT next_secret_on::text FROM player_mission_state WHERE account_id = $1`,
    [accountId],
  );
  const installed = await isAppInstalled(accountId, "missions");
  return {
    unlocked: installed || unlocked,
    daily: daily ? toView(daily) : null,
    weekly: weekly ? toView(weekly) : null,
    secret:
      secret && secret.status === "offered"
        ? toView(secret)
        : secret && secret.status === "completed"
          ? toView(secret)
          : null,
    nextSecretOn: stateRows[0]?.next_secret_on
      ? String(stateRows[0].next_secret_on).slice(0, 10)
      : null,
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
