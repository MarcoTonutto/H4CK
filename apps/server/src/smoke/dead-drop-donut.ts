/**
 * Dead Drop Donut: Store unlock, upgrade purchase (funds / max / idempotency),
 * persistence after uninstall, Burner Identity / Lay Low effects.
 */
import "dotenv/config";
import {
  DEAD_DROP_DONUT_LEVEL_COSTS,
  DEAD_DROP_DONUT_MAX_LEVEL,
  DEAD_DROP_DONUT_PRICE,
  TRACKING_AFTER_POLICE,
  TRACKING_DECAY_MS,
  trackingAfterPolice,
  trackingDecayWindowMs,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  buyDeadDropDonutUpgrade,
  getDeadDropDonutStatus,
} from "../economy/deadDropDonut.js";
import { applyPoliceRaid, applyTrackingDecay } from "../economy/police.js";
import { installStoreApp } from "../economy/store.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-ddd-${tag}-${stamp}@example.com`;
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

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function main() {
  assert(DEAD_DROP_DONUT_PRICE === 80_000, "Store unlock 80k");
  assert(DEAD_DROP_DONUT_LEVEL_COSTS[0] === 20_000, "first level 20k");
  assert(DEAD_DROP_DONUT_MAX_LEVEL === 5, "max 5");

  const accountId = await makeAccount("main");

  // Buying without app → 403
  let noApp = false;
  try {
    await buyDeadDropDonutUpgrade(accountId, "quiet_keys");
  } catch (err: unknown) {
    noApp =
      err instanceof Error &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "DEAD_DROP_NOT_INSTALLED";
  }
  assert(noApp, "upgrade requires installed app");

  await fund(accountId, DEAD_DROP_DONUT_PRICE + 5_000);
  const unlock = await installStoreApp(accountId, "deaddropdonut");
  assert(Number(unlock.paid) === DEAD_DROP_DONUT_PRICE, "paid unlock price");

  // Insufficient funds for Log Wipe (20k) after spending unlock
  await fund(accountId, 1_000);
  let poor = false;
  try {
    await buyDeadDropDonutUpgrade(accountId, "quiet_keys");
  } catch (err: unknown) {
    poor =
      err instanceof Error &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "INSUFFICIENT_FUNDS";
  }
  assert(poor, "insufficient funds");

  await fund(accountId, 20_000);
  const bought = await buyDeadDropDonutUpgrade(accountId, "quiet_keys");
  assert(bought.ok && bought.paid === 20_000, "first Log Wipe level");
  assert(bought.levels.quietKeys === 1, "level 1");
  assert(bought.money === 0, "wallet emptied");

  // Max level: set Burner Identity to 5, next buy fails
  await pool.query(
    `UPDATE player_state
     SET dead_drop_soft_restart_level = 5,
         money = 99_000_000
     WHERE account_id = $1`,
    [accountId],
  );
  let maxed = false;
  try {
    await buyDeadDropDonutUpgrade(accountId, "soft_restart");
  } catch (err: unknown) {
    maxed =
      err instanceof Error &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "DEAD_DROP_MAX_LEVEL";
  }
  assert(maxed, "max level rejected");

  // Idempotency: concurrent same-level buy — second sees advanced level or conflict
  await pool.query(
    `UPDATE player_state
     SET dead_drop_bot_blanket_level = 0,
         money = 40_000
     WHERE account_id = $1`,
    [accountId],
  );
  const [a, b] = await Promise.allSettled([
    buyDeadDropDonutUpgrade(accountId, "bot_blanket"),
    buyDeadDropDonutUpgrade(accountId, "bot_blanket"),
  ]);
  const okCount = [a, b].filter((r) => r.status === "fulfilled").length;
  assert(okCount >= 1, "at least one Zombie Proxies buy succeeds");
  const status = await getDeadDropDonutStatus(accountId);
  assert(
    status.levels.botBlanket === okCount || status.levels.botBlanket === 2,
    `Zombie Proxies level matches buys (level=${status.levels.botBlanket}, ok=${okCount})`,
  );
  // No double charge beyond levels bought
  const { rows: moneyRows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const spent = 40_000 - Number(moneyRows[0]!.money);
  assert(
    spent === status.levels.botBlanket * 20_000,
    `spent ${spent} for ${status.levels.botBlanket} levels`,
  );

  // Persistence after uninstall
  await pool.query(
    `DELETE FROM installed_apps
     WHERE account_id = $1 AND app_id = 'deaddropdonut'`,
    [accountId],
  );
  const afterUninstall = await getDeadDropDonutStatus(accountId);
  assert(afterUninstall.installed === false, "app uninstalled");
  assert(afterUninstall.levels.quietKeys === 1, "Log Wipe kept");
  assert(
    afterUninstall.levels.softRestart === 5,
    "Burner Identity kept at max",
  );

  // Burner Identity effect on raid
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE player_state
       SET tracking = 0.9,
           tracking_updated_at = now(),
           police_lock_until = NULL,
           dead_drop_soft_restart_level = 5
       WHERE account_id = $1`,
      [accountId],
    );
    const raid = await applyPoliceRaid(client, accountId);
    assert(
      Math.abs(raid.trackingAfter - trackingAfterPolice(5)) < 1e-9,
      "raid uses Burner Identity",
    );
    assert(
      Math.abs(raid.trackingAfter - TRACKING_AFTER_POLICE * 0.5) < 1e-9,
      "level 5 → 25% after raid",
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // Lay Low shortens decay window
  assert(
    trackingDecayWindowMs(5) === TRACKING_DECAY_MS * 0.5,
    "Lay Low level 5 halves window",
  );
  await pool.query(
    `UPDATE player_state
     SET dead_drop_quick_cool_level = 5,
         tracking = 1,
         tracking_updated_at = now() - ($2::bigint * interval '1 millisecond')
     WHERE account_id = $1`,
    [accountId, Math.floor(TRACKING_DECAY_MS * 0.5)],
  );
  const client2 = await pool.connect();
  try {
    await client2.query("BEGIN");
    const next = await applyTrackingDecay(client2, accountId);
    assert(next < 0.02, `half Lay Low window → near 0 (got ${next})`);
    await client2.query("COMMIT");
  } catch (err) {
    await client2.query("ROLLBACK");
    throw err;
  } finally {
    client2.release();
  }

  console.log("SMOKE OK: dead-drop-donut");
  console.log(
    JSON.stringify(
      {
        unlock: DEAD_DROP_DONUT_PRICE,
        quietKeys: afterUninstall.levels.quietKeys,
        softRestartAfterRaid: trackingAfterPolice(5),
        concurrentBuys: okCount,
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
