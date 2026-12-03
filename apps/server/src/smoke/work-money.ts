/**
 * Local smoke for WorkWorkWork + MoneyBank (no HTTP server required).
 * Uses DATABASE_URL; applies salary rules with injectable dates.
 */
import "dotenv/config";
import {
  balanceSeriesFromLedger,
  DEV_MONEY_GRANT,
  JOBS,
  SALARY_ABSENCE_CAP_DAYS,
  SALARY_PARTIAL_RATE,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { computeDevCheatsEnabled } from "../config.js";
import { grantDevMoney } from "../economy/devCheats.js";
import {
  addGameDays,
  markAttendanceAndPay,
  quitJob,
  runMidnightSalarySettlement,
  takeJob,
} from "../economy/salary.js";
import { listLedger } from "../economy/ledger.js";
import { hashPassword } from "../auth/crypto.js";
import { getGlobalClock } from "../clock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function main() {
  const email = `smoke-work-${Date.now()}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");

  const { rows: accounts } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = accounts[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [
    accountId,
  ]);

  const today = getGlobalClock().gameDayUtc;
  const yesterday = addGameDays(today, -1);
  const twoDaysAgo = addGameDays(today, -2);

  const seSalary = JOBS.software_engineer.dailySalary;
  assert(seSalary === 500, "Software Engineer daily 500");
  assert(JOBS.influencer.dailySalary === 300, "Influencer daily 300");
  assert(JOBS.accountant.dailySalary === 750, "Accountant daily 750");
  assert(JOBS.crypto_lover.dailySalary === 1000, "Crypto Lover daily 1000");
  assert(JOBS.network_technician.dailySalary === 500, "Network Technician daily 500");

  // Take Software Engineer → full salary today
  await takeJob(accountId, "software_engineer");
  {
    const { rows } = await pool.query<{ money: string; active_job_id: string }>(
      `SELECT money::text, active_job_id FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    assert(
      Number(rows[0]!.money) === seSalary,
      `expected ${seSalary} after takeJob, got ${rows[0]!.money}`,
    );
    assert(rows[0]!.active_job_id === "software_engineer", "job not set");
  }

  // Idempotent attendance same day
  await markAttendanceAndPay(accountId);
  {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    assert(Number(rows[0]!.money) === seSalary, "double-pay on same day");
  }

  // Simulate absence: rewind salary/login cursors to two days ago paid,
  // then midnight-settle yesterday as absent → +30%
  await pool.query(
    `UPDATE player_state
     SET last_salary_game_day = $2::date,
         last_login_game_day = $2::date,
         salary_absence_days = 0
     WHERE account_id = $1`,
    [accountId, twoDaysAgo],
  );
  await pool.query(`DELETE FROM world_state WHERE key = 'salary_last_settled_game_day'`);

  const settlementNow = new Date(`${today}T00:05:00.000Z`);
  const result = await runMidnightSalarySettlement(settlementNow);
  assert(result.settledDay === yesterday, `settledDay expected ${yesterday}, got ${result.settledDay}`);

  let moneyAfterPartial = 0;
  {
    const { rows } = await pool.query<{
      money: string;
      salary_absence_days: number;
      last_salary_game_day: string;
    }>(
      `SELECT money::text, salary_absence_days, last_salary_game_day::text
       FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    const partial = Math.floor(seSalary * SALARY_PARTIAL_RATE);
    moneyAfterPartial = Number(rows[0]!.money);
    assert(
      moneyAfterPartial === seSalary + partial,
      `expected ${seSalary + partial} after absence partial, got ${rows[0]!.money}`,
    );
    assert(rows[0]!.salary_absence_days === 1, "absence streak should be 1");
    assert(rows[0]!.last_salary_game_day === yesterday, "salary day should advance");
  }

  // Cap: set absence to 30, rewind one unpaid day, settle → no more money
  await pool.query(
    `UPDATE player_state
     SET last_salary_game_day = $2::date,
         last_login_game_day = $2::date,
         salary_absence_days = $3
     WHERE account_id = $1`,
    [accountId, twoDaysAgo, SALARY_ABSENCE_CAP_DAYS],
  );
  await pool.query(`DELETE FROM world_state WHERE key = 'salary_last_settled_game_day'`);
  await runMidnightSalarySettlement(settlementNow);
  {
    const { rows } = await pool.query<{
      money: string;
      salary_absence_days: number;
    }>(
      `SELECT money::text, salary_absence_days FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    assert(Number(rows[0]!.money) === moneyAfterPartial, "cap 30 should block further partials");
    assert(
      rows[0]!.salary_absence_days === SALARY_ABSENCE_CAP_DAYS,
      "cap streak unchanged",
    );
  }

  // Switch to Crypto Lover after marking today already paid
  await pool.query(
    `UPDATE player_state
     SET last_salary_game_day = $2::date,
         last_login_game_day = $2::date,
         salary_absence_days = 0,
         money = 100
     WHERE account_id = $1`,
    [accountId, today],
  );
  await takeJob(accountId, "crypto_lover");
  {
    const { rows } = await pool.query<{ money: string; active_job_id: string | null }>(
      `SELECT money::text, active_job_id FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    assert(rows[0]!.active_job_id === "crypto_lover", "should switch job");
    assert(Number(rows[0]!.money) === 100, "no double pay when today already paid");
  }

  await quitJob(accountId);
  {
    const { rows } = await pool.query<{ active_job_id: string | null }>(
      `SELECT active_job_id FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    assert(rows[0]!.active_job_id === null, "quit should clear job");
  }

  const ledger = await listLedger(accountId, 20);
  assert(ledger.length >= 1, "ledger should have entries");
  assert(
    ledger.some((e) => e.kind === "salary_full"),
    "ledger missing salary_full",
  );
  assert(
    ledger.some((e) => e.kind === "salary_partial"),
    "ledger missing salary_partial",
  );

  const balanceSeries = balanceSeriesFromLedger(
    ledger.map((e) => ({
      balanceAfter: Number(e.balance_after),
      createdAt: e.created_at.toISOString(),
    })),
  );
  assert(balanceSeries.length >= 1, "balance chart series should not be empty");
  assert(
    balanceSeries.every((p) => Number.isFinite(p.balance)),
    "balance points must be finite",
  );
  assert(
    balanceSeries[balanceSeries.length - 1]!.balance ===
      Number(ledger[0]!.balance_after),
    "series end balance matches newest ledger row",
  );

  // DEV cheats gate (pure) — production hard-off even with DEV_CHEATS=1
  assert(
    computeDevCheatsEnabled({ NODE_ENV: "production", DEV_CHEATS: "1" }) ===
      false,
    "production must disable DEV cheats",
  );
  assert(
    computeDevCheatsEnabled({ NODE_ENV: "development" }) === true,
    "development enables DEV cheats",
  );
  assert(
    computeDevCheatsEnabled({ NODE_ENV: "test", DEV_CHEATS: "1" }) === true,
    "DEV_CHEATS=1 enables outside production",
  );

  // Explicit grant only when server config has cheats on (local .env = development)
  if (computeDevCheatsEnabled(process.env)) {
    await pool.query(
      `UPDATE player_state SET money = 42 WHERE account_id = $1`,
      [accountId],
    );
    const first = await grantDevMoney(accountId);
    assert(first.granted === DEV_MONEY_GRANT, "DEV grant amount");
    assert(
      first.money === 42 + DEV_MONEY_GRANT,
      "DEV grant should add fixed amount",
    );
    const second = await grantDevMoney(accountId);
    assert(
      second.money === 42 + DEV_MONEY_GRANT * 2,
      "DEV grant stacks per click",
    );
  }

  await pool.query(`DELETE FROM accounts WHERE id = $1`, [accountId]);

  console.log("SMOKE OK: work + money salary/ledger/balance chart rules");
  console.log(
    JSON.stringify(
      {
        partialRate: SALARY_PARTIAL_RATE,
        absenceCap: SALARY_ABSENCE_CAP_DAYS,
        gameDayUtc: today,
        balancePoints: balanceSeries.length,
        devMoneyGrant: DEV_MONEY_GRANT,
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
