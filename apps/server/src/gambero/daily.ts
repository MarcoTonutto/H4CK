import {
  GAMBERO_DAILY_TEMPLATES,
  gamberoDailyObjectiveLabel,
  type GamberoDailyJobView,
  type GamberoDailyObjective,
  type HackJobView,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { addGameDays } from "../economy/salary.js";
import { deliverGamberoBody } from "./chat.js";
import {
  gamberoDailyDoneMessage,
  gamberoDailyOfferMessage,
} from "./copy.js";

interface DailyRow {
  id: string;
  account_id: string;
  game_day: Date;
  template_id: string;
  target_id: string;
  target_label: string;
  objective: GamberoDailyObjective;
  reward_money: number;
  status: "offered" | "completed";
  steal_done_at: Date | null;
  scam_done_at: Date | null;
  completed_at: Date | null;
  reward_paid: boolean;
  offered_at: Date;
}

function formatGameDay(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toView(row: DailyRow): GamberoDailyJobView {
  return {
    id: row.id,
    gameDay: formatGameDay(row.game_day),
    templateId: row.template_id,
    targetId: row.target_id,
    targetLabel: row.target_label,
    objective: row.objective,
    objectiveLabel: gamberoDailyObjectiveLabel(row.objective),
    rewardMoney: row.reward_money,
    status: row.status,
    stealDone: Boolean(row.steal_done_at),
    scamDone: Boolean(row.scam_done_at),
    offeredAt: row.offered_at.toISOString(),
    completedAt: row.completed_at ? row.completed_at.toISOString() : null,
  };
}

async function getOnboardingDoneAt(
  accountId: string,
): Promise<Date | null> {
  const { rows } = await pool.query<{
    step: string;
    completed_at: Date | null;
  }>(
    `SELECT step, completed_at FROM gambero_onboarding WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row || row.step !== "done" || !row.completed_at) return null;
  return row.completed_at;
}

async function getJobForDay(
  accountId: string,
  gameDay: string,
): Promise<DailyRow | null> {
  const { rows } = await pool.query<DailyRow>(
    `SELECT id, account_id, game_day, template_id, target_id, target_label,
            objective, reward_money, status, steal_done_at, scam_done_at,
            completed_at, reward_paid, offered_at
     FROM gambero_daily_jobs
     WHERE account_id = $1 AND game_day = $2::date`,
    [accountId, gameDay],
  );
  return rows[0] ?? null;
}

async function pickTemplate(accountId: string) {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM gambero_daily_jobs WHERE account_id = $1`,
    [accountId],
  );
  const index = (rows[0]?.n ?? 0) % GAMBERO_DAILY_TEMPLATES.length;
  return GAMBERO_DAILY_TEMPLATES[index]!;
}

/**
 * Offer today's NPC daily after onboarding is done.
 * First whisper is the game day *after* onboarding completion (copy: tomorrow).
 * Exactly one row per (account, game_day). No peer matching. No fame.
 */
export async function ensureDailyJob(
  accountId: string,
  now: Date = new Date(),
): Promise<GamberoDailyJobView | null> {
  const completedAt = await getOnboardingDoneAt(accountId);
  if (!completedAt) return null;

  const clock = getGlobalClock(now);
  const today = clock.gameDayUtc;
  const completedDay = formatGameDay(completedAt);
  // police.02: "I'll whisper tomorrow's job"
  if (today <= completedDay) return null;

  const existing = await getJobForDay(accountId, today);
  if (existing) return toView(existing);

  const template = await pickTemplate(accountId);
  const { rows } = await pool.query<DailyRow>(
    `INSERT INTO gambero_daily_jobs (
       account_id, game_day, template_id, target_id, target_label,
       objective, reward_money
     ) VALUES ($1, $2::date, $3, $4, $5, $6, $7)
     ON CONFLICT (account_id, game_day) DO NOTHING
     RETURNING id, account_id, game_day, template_id, target_id, target_label,
               objective, reward_money, status, steal_done_at, scam_done_at,
               completed_at, reward_paid, offered_at`,
    [
      accountId,
      today,
      template.id,
      template.targetId,
      template.targetLabel,
      template.objective,
      template.rewardMoney,
    ],
  );

  let row = rows[0] ?? (await getJobForDay(accountId, today));
  if (!row) return null;

  // Only the inserter should whisper (race-safe: check no prior offer msg by counting
  // is hard; re-read offered_at ≈ now means we inserted).
  if (rows[0]) {
    await deliverGamberoBody(
      accountId,
      gamberoDailyOfferMessage({
        objective: row.objective,
        targetLabel: row.target_label,
      }),
    );
  }

  return toView(row);
}

export async function getActiveDailyJob(
  accountId: string,
  now: Date = new Date(),
): Promise<GamberoDailyJobView | null> {
  const today = getGlobalClock(now).gameDayUtc;
  const row = await getJobForDay(accountId, today);
  if (!row || row.status !== "offered") return null;
  return toView(row);
}

export async function getActiveDailyTargetId(
  accountId: string,
): Promise<string | null> {
  const job = await getActiveDailyJob(accountId);
  return job?.targetId ?? null;
}

const dailyAdvanceLocks = new Set<string>();

/**
 * Progress / pay any open offered daily matching a successful hack.
 * Pays money only (never fame). Idempotent.
 */
export async function onDailyHackFinished(
  accountId: string,
  job: HackJobView,
): Promise<GamberoDailyJobView | null> {
  if (job.status !== "succeeded") return null;

  if (dailyAdvanceLocks.has(accountId)) {
    // Another completion is in flight; wait briefly then re-read.
    await new Promise((r) => setTimeout(r, 50));
  }
  if (dailyAdvanceLocks.has(accountId)) return null;
  dailyAdvanceLocks.add(accountId);

  try {
    // Ensure today's offer exists when eligible (does nothing if same-day finish).
    await ensureDailyJob(accountId);

    const { rows: open } = await pool.query<DailyRow>(
      `SELECT id, account_id, game_day, template_id, target_id, target_label,
              objective, reward_money, status, steal_done_at, scam_done_at,
              completed_at, reward_paid, offered_at
       FROM gambero_daily_jobs
       WHERE account_id = $1
         AND status = 'offered'
         AND target_id = $2
       ORDER BY game_day ASC`,
      [accountId, job.targetId],
    );
    if (open.length === 0) return null;

    let latest: GamberoDailyJobView | null = null;

    for (const daily of open) {
      // Any success on the assigned NPC target while status=offered counts.
      // (Do not compare ends_at: force-complete moves it into the past.)
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const { rows: locked } = await client.query<DailyRow>(
          `SELECT id, account_id, game_day, template_id, target_id, target_label,
                  objective, reward_money, status, steal_done_at, scam_done_at,
                  completed_at, reward_paid, offered_at
           FROM gambero_daily_jobs
           WHERE id = $1
           FOR UPDATE`,
          [daily.id],
        );
        const row = locked[0];
        if (!row || row.status === "completed" || row.reward_paid) {
          await client.query("COMMIT");
          latest = row ? toView(row) : latest;
          continue;
        }

        if (job.hackType === "steal_data" && !row.steal_done_at) {
          row.steal_done_at = new Date();
        }
        if (job.hackType === "scam" && !row.scam_done_at) {
          row.scam_done_at = new Date();
        }

        const stealOk =
          Boolean(row.steal_done_at) || job.hackType === "steal_data";
        const scamOk =
          row.objective === "steal" ||
          Boolean(row.scam_done_at) ||
          job.hackType === "scam";

        if (!stealOk || !scamOk) {
          await client.query(
            `UPDATE gambero_daily_jobs
             SET steal_done_at = COALESCE(steal_done_at, $2::timestamptz),
                 scam_done_at = COALESCE(scam_done_at, $3::timestamptz)
             WHERE id = $1`,
            [
              row.id,
              job.hackType === "steal_data" ? new Date().toISOString() : null,
              job.hackType === "scam" ? new Date().toISOString() : null,
            ],
          );
          await client.query("COMMIT");
          const refreshed = await getJobForDay(
            accountId,
            formatGameDay(row.game_day),
          );
          latest = refreshed ? toView(refreshed) : latest;
          continue;
        }

        await applyMoneyDelta(
          client,
          accountId,
          row.reward_money,
          "gambero_daily",
          row.template_id,
        );
        // Fame intentionally not touched.

        const { rows: done } = await client.query<DailyRow>(
          `UPDATE gambero_daily_jobs
           SET status = 'completed',
               reward_paid = true,
               completed_at = now(),
               steal_done_at = COALESCE(steal_done_at, now()),
               scam_done_at = CASE
                 WHEN objective = 'steal_then_scam'
                   THEN COALESCE(scam_done_at, now())
                 ELSE scam_done_at
               END
           WHERE id = $1
           RETURNING id, account_id, game_day, template_id, target_id, target_label,
                     objective, reward_money, status, steal_done_at, scam_done_at,
                     completed_at, reward_paid, offered_at`,
          [daily.id],
        );
        await client.query("COMMIT");
        const finished = done[0]!;
        latest = toView(finished);
        await deliverGamberoBody(
          accountId,
          gamberoDailyDoneMessage(finished.reward_money),
        );
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    }

    return latest;
  } finally {
    dailyAdvanceLocks.delete(accountId);
  }
}

/** Test helper: earliest eligible game day for a daily after onboarding. */
export function firstDailyGameDay(completedAt: Date): string {
  return addGameDays(formatGameDay(completedAt), 1);
}
