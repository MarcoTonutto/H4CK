import {
  JOBS,
  SALARY_ABSENCE_CAP_DAYS,
  SALARY_PARTIAL_RATE,
  type JobId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { notifySalary } from "../notifications/service.js";
import { applyMoneyDelta } from "./ledger.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { tickEmployeeProductivityOnLogin } from "./entrepeniour.js";

interface PendingSalaryNotice {
  accountId: string;
  amount: number;
  kind: "salary_full" | "salary_partial";
  memo: string;
}

async function flushSalaryNotices(
  notices: PendingSalaryNotice[],
): Promise<void> {
  for (const notice of notices) {
    try {
      await notifySalary(notice.accountId, notice);
    } catch {
      /* ignore */
    }
  }
}

const WORLD_KEY_LAST_SETTLED_DAY = "salary_last_settled_game_day";

export interface PlayerEconomyRow {
  account_id: string;
  money: string;
  active_job_id: string | null;
  last_salary_game_day: string | null;
  last_login_game_day: string | null;
  salary_absence_days: number;
  police_lock_until: Date | null;
}

function formatGameDay(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Add N calendar days to a YYYY-MM-DD UTC game day string. */
export function addGameDays(gameDay: string, days: number): string {
  const [ys, ms, ds] = gameDay.split("-");
  const dt = new Date(Date.UTC(Number(ys), Number(ms) - 1, Number(ds)));
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatGameDay(dt);
}

export function isJobId(value: string | null): value is JobId {
  return value !== null && value in JOBS;
}

function partialAmount(full: number): number {
  return Math.floor(full * SALARY_PARTIAL_RATE);
}

function isPoliceLocked(row: PlayerEconomyRow, now: Date): boolean {
  return Boolean(
    row.police_lock_until && row.police_lock_until.getTime() > now.getTime(),
  );
}

async function lockPlayer(
  client: PoolClient,
  accountId: string,
): Promise<PlayerEconomyRow | null> {
  const { rows } = await client.query<PlayerEconomyRow>(
    `SELECT account_id, money, active_job_id,
            last_salary_game_day::text,
            last_login_game_day::text,
            salary_absence_days, police_lock_until
     FROM player_state
     WHERE account_id = $1
     FOR UPDATE`,
    [accountId],
  );
  return rows[0] ?? null;
}

async function ensurePlayerState(
  client: PoolClient,
  accountId: string,
): Promise<PlayerEconomyRow> {
  await client.query(
    `INSERT INTO player_state (account_id) VALUES ($1)
     ON CONFLICT DO NOTHING`,
    [accountId],
  );
  const row = await lockPlayer(client, accountId);
  if (!row) {
    throw Object.assign(new Error("Failed to load player state"), {
      statusCode: 500,
    });
  }
  return row;
}

/**
 * Credit 30% for each unpaid game day strictly before `today`, up to the
 * absence cap. Safe because attendance always pays full the same day — any
 * unpaid past day was an absence (or capped skip).
 */
async function settleAbsenceArrears(
  client: PoolClient,
  row: PlayerEconomyRow,
  today: string,
  notices: PendingSalaryNotice[],
): Promise<PlayerEconomyRow> {
  if (!isJobId(row.active_job_id) || !row.last_salary_game_day) {
    return row;
  }

  const job = JOBS[row.active_job_id];
  let cursor = addGameDays(row.last_salary_game_day, 1);
  let absence = row.salary_absence_days;
  let lastSalary = row.last_salary_game_day;

  while (cursor < today) {
    if (absence < SALARY_ABSENCE_CAP_DAYS) {
      const amount = partialAmount(job.dailySalary);
      const memo = `Absence salary (${Math.round(SALARY_PARTIAL_RATE * 100)}%) - ${job.name} - ${cursor}`;
      await applyMoneyDelta(
        client,
        row.account_id,
        amount,
        "salary_partial",
        memo,
      );
      notices.push({
        accountId: row.account_id,
        amount,
        kind: "salary_partial",
        memo,
      });
      absence += 1;
    }
    lastSalary = cursor;
    cursor = addGameDays(cursor, 1);
  }

  if (lastSalary === row.last_salary_game_day && absence === row.salary_absence_days) {
    return row;
  }

  await client.query(
    `UPDATE player_state
     SET last_salary_game_day = $2::date,
         salary_absence_days = $3,
         updated_at = now()
     WHERE account_id = $1`,
    [row.account_id, lastSalary, absence],
  );

  return {
    ...row,
    last_salary_game_day: lastSalary,
    salary_absence_days: absence,
  };
}

async function payFullForToday(
  client: PoolClient,
  row: PlayerEconomyRow,
  today: string,
  notices: PendingSalaryNotice[],
): Promise<PlayerEconomyRow> {
  if (!isJobId(row.active_job_id)) return row;
  if (row.last_salary_game_day === today) return row;

  const job = JOBS[row.active_job_id];
  const memo = `Daily salary - ${job.name} - ${today}`;
  await applyMoneyDelta(
    client,
    row.account_id,
    job.dailySalary,
    "salary_full",
    memo,
  );
  notices.push({
    accountId: row.account_id,
    amount: job.dailySalary,
    kind: "salary_full",
    memo,
  });

  await client.query(
    `UPDATE player_state
     SET last_salary_game_day = $2::date,
         salary_absence_days = 0,
         updated_at = now()
     WHERE account_id = $1`,
    [row.account_id, today],
  );

  return {
    ...row,
    last_salary_game_day: today,
    salary_absence_days: 0,
  };
}

/**
 * Session/login attendance for the current game day: catch up absence
 * partials, then credit full salary. Police lock also counts as present.
 */
export async function markAttendanceAndPay(
  accountId: string,
  now: Date = new Date(),
): Promise<void> {
  const today = getGlobalClock(now).gameDayUtc;
  const client = await pool.connect();
  const notices: PendingSalaryNotice[] = [];
  try {
    await client.query("BEGIN");
    let row = await ensurePlayerState(client, accountId);

    if (isJobId(row.active_job_id)) {
      row = await settleAbsenceArrears(client, row, today, notices);
      // Attendance (login/session) always earns full daily salary.
      // Police lock without a session is handled at midnight settlement.
      row = await payFullForToday(client, row, today, notices);
    }

    await client.query(
      `UPDATE player_state
       SET last_login_game_day = $2::date,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, today],
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  await flushSalaryNotices(notices);
  try {
    await tickEmployeeProductivityOnLogin(accountId, now);
  } catch {
    /* company tables may be absent before migration 012 */
  }
}

/**
 * Midnight UTC settlement for the game day that just ended: 30% to employed
 * players who were absent (no login that day), capped at 30 days.
 */
export async function runMidnightSalarySettlement(
  now: Date = new Date(),
): Promise<{ settledDay: string | null; paid: number }> {
  const clock = getGlobalClock(now);
  const endedDay = addGameDays(clock.gameDayUtc, -1);

  const client = await pool.connect();
  const notices: PendingSalaryNotice[] = [];
  let paid = 0;
  let settledDay: string | null = endedDay;
  try {
    await client.query("BEGIN");

    const { rows: worldRows } = await client.query<{ value: string }>(
      `SELECT value FROM world_state WHERE key = $1 FOR UPDATE`,
      [WORLD_KEY_LAST_SETTLED_DAY],
    );
    const lastSettled = worldRows[0]?.value ?? null;
    if (lastSettled && lastSettled >= endedDay) {
      await client.query("COMMIT");
      settledDay = null;
    } else {
    let cursor = lastSettled ? addGameDays(lastSettled, 1) : endedDay;

    while (cursor <= endedDay) {
      const { rows: players } = await client.query<PlayerEconomyRow>(
        `SELECT account_id, money, active_job_id,
                last_salary_game_day::text,
                last_login_game_day::text,
                salary_absence_days, police_lock_until
         FROM player_state
         WHERE active_job_id IS NOT NULL
         FOR UPDATE`,
      );

      for (const player of players) {
        if (!isJobId(player.active_job_id)) continue;
        if (player.last_salary_game_day && player.last_salary_game_day >= cursor) {
          continue;
        }

        // Attended that day (login marked) — safety-net full pay if missing.
        // Police lock: treat as present when lock is still active at settlement
        // (alpha approximation until lock history exists).
        const attended =
          player.last_login_game_day === cursor || isPoliceLocked(player, now);

        if (attended) {
          const job = JOBS[player.active_job_id];
          const memo = `Daily salary - ${job.name} - ${cursor}`;
          await applyMoneyDelta(
            client,
            player.account_id,
            job.dailySalary,
            "salary_full",
            memo,
          );
          notices.push({
            accountId: player.account_id,
            amount: job.dailySalary,
            kind: "salary_full",
            memo,
          });
          await client.query(
            `UPDATE player_state
             SET last_salary_game_day = $2::date,
                 salary_absence_days = 0,
                 updated_at = now()
             WHERE account_id = $1`,
            [player.account_id, cursor],
          );
          paid += 1;
          continue;
        }

        // Never paid before and never logged in while employed → skip until
        // first attendance establishes the salary cursor via login/takeJob.
        if (!player.last_salary_game_day) {
          continue;
        }

        let absence = player.salary_absence_days;
        if (absence < SALARY_ABSENCE_CAP_DAYS) {
          const job = JOBS[player.active_job_id];
          const amount = partialAmount(job.dailySalary);
          const memo = `Absence salary (${Math.round(SALARY_PARTIAL_RATE * 100)}%) - ${job.name} - ${cursor}`;
          await applyMoneyDelta(
            client,
            player.account_id,
            amount,
            "salary_partial",
            memo,
          );
          notices.push({
            accountId: player.account_id,
            amount,
            kind: "salary_partial",
            memo,
          });
          absence += 1;
          paid += 1;
        }

        await client.query(
          `UPDATE player_state
           SET last_salary_game_day = $2::date,
               salary_absence_days = $3,
               updated_at = now()
           WHERE account_id = $1`,
          [player.account_id, cursor, absence],
        );
      }

      cursor = addGameDays(cursor, 1);
    }

    await client.query(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = now()`,
      [WORLD_KEY_LAST_SETTLED_DAY, endedDay],
    );

    await client.query("COMMIT");
    }
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  await flushSalaryNotices(notices);
  return { settledDay, paid };
}

export async function takeJob(
  accountId: string,
  jobId: JobId,
  now: Date = new Date(),
): Promise<void> {
  if (!(jobId in JOBS)) {
    throw Object.assign(new Error("Unknown job"), { statusCode: 400 });
  }

  await assertAccountNotPoliceLocked(accountId);

  const today = getGlobalClock(now).gameDayUtc;
  const client = await pool.connect();
  const notices: PendingSalaryNotice[] = [];
  try {
    await client.query("BEGIN");
    let row = await ensurePlayerState(client, accountId);

    const { rows: companyJob } = await client.query(
      `SELECT 1 FROM company_employees WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (companyJob.length > 0) {
      throw Object.assign(
        new Error(
          "Leave your player company before taking a public job",
        ),
        { statusCode: 409 },
      );
    }

    await client.query(
      `UPDATE player_state
       SET active_job_id = $2,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, jobId],
    );
    row = { ...row, active_job_id: jobId };

    // Switching jobs after today's pay: keep the credit already posted.
    row = await settleAbsenceArrears(client, row, today, notices);
    row = await payFullForToday(client, row, today, notices);

    await client.query(
      `UPDATE player_state
       SET last_login_game_day = $2::date,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, today],
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  await flushSalaryNotices(notices);
}

export async function quitJob(accountId: string): Promise<void> {
  await assertAccountNotPoliceLocked(accountId);
  await pool.query(
    `UPDATE player_state
     SET active_job_id = NULL,
         updated_at = now()
     WHERE account_id = $1`,
    [accountId],
  );
}

export async function getPlayerEconomy(
  accountId: string,
): Promise<PlayerEconomyRow> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = await ensurePlayerState(client, accountId);
    await client.query("COMMIT");
    return row;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
