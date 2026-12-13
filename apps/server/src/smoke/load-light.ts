/**
 * Light local load: ~100 fake players, concurrent typical reads.
 * Not part of test:smoke (too heavy for every run).
 */
import "dotenv/config";
import { performance } from "node:perf_hooks";
import { pool } from "../db/pool.js";
import { connectRedis, redis } from "../redis.js";
import { searchPublicProfiles } from "../social/profileView.js";
import { assertActionRateLimit } from "../security/actionRateLimit.js";

const USER_COUNT = 100;
const ROUNDS = 2;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx]!;
}

async function main() {
  const stamp = `${Date.now()}`.slice(-8);
  const passwordHash = "load-light-unusable-hash";
  const ids: string[] = [];

  try {
    await connectRedis();
  } catch {
    console.warn("Redis not ready; rate-limit steps use memory fallback");
  }

  const insertStarted = performance.now();
  for (let i = 0; i < USER_COUNT; i++) {
    const email = `load-light-${stamp}-${i}@example.com`;
    const nick = `Ld${stamp}${i}`.slice(0, 24);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO accounts (email, password_hash)
       VALUES ($1, $2)
       RETURNING id`,
      [email, passwordHash],
    );
    const id = rows[0]!.id;
    ids.push(id);
    await pool.query(
      `INSERT INTO player_state (account_id, money) VALUES ($1, 0)`,
      [id],
    );
    await pool.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'userfaces', 0)`,
      [id],
    );
    await pool.query(
      `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
       VALUES ($1, $2, lower($2), '')`,
      [id, nick],
    );
  }
  const insertMs = performance.now() - insertStarted;

  const samples: number[] = [];
  let errors = 0;
  const searchStarted = performance.now();
  for (let round = 0; round < ROUNDS; round++) {
    const results = await Promise.allSettled(
      ids.map(async (id, index) => {
        const t0 = performance.now();
        await assertActionRateLimit("userfacesSearch", id);
        const q = index % 3 === 0 ? "Ld" : `Ld${stamp}${index % 10}`;
        await searchPublicProfiles(q);
        await pool.query(`SELECT money FROM player_state WHERE account_id = $1`, [
          id,
        ]);
        samples.push(performance.now() - t0);
      }),
    );
    for (const result of results) {
      if (result.status === "rejected") errors += 1;
    }
  }
  const searchMs = performance.now() - searchStarted;
  samples.sort((a, b) => a - b);

  const healthUrl = process.env.LOAD_HEALTH_URL ?? "http://127.0.0.1:3001/health";
  let health = "skipped";
  try {
    const res = await fetch(healthUrl, { signal: AbortSignal.timeout(2000) });
    health = `${res.status} ${await res.text()}`;
  } catch {
    health = "unreachable";
  }

  console.log(
    JSON.stringify(
      {
        users: USER_COUNT,
        rounds: ROUNDS,
        insertMs: Math.round(insertMs),
        concurrentSearchMs: Math.round(searchMs),
        perOpMs: {
          p50: Math.round(percentile(samples, 50)),
          p95: Math.round(percentile(samples, 95)),
          p99: Math.round(percentile(samples, 99)),
          max: Math.round(samples[samples.length - 1] ?? 0),
        },
        errors,
        health,
        poolTotal: pool.totalCount,
        poolIdle: pool.idleCount,
        poolWaiting: pool.waitingCount,
      },
      null,
      2,
    ),
  );

  if (ids.length > 0) {
    await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [ids]);
  }

  try {
    redis.disconnect();
  } catch {
    /* ignore */
  }
  await pool.end();

  if (errors > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
