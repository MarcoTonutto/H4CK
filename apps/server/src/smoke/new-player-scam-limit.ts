/** Local smoke for the daily Scam limit on new players. */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  HARDENED_RACK_NPC_ID,
  NEW_PLAYER_SCAM_LIMIT_CODE,
  computeScamTake,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { dispatchHelperJob } from "../economy/aiHelpers.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import {
  loadNewPlayerScamBudget,
  newPlayerScamFits,
} from "../h4ck/newPlayerScamLimit.js";
import { sumCleanScamQtyOnSubject } from "../h4ck/packets.js";
import { cancelHack, forceCompleteJob, startHack } from "../h4ck/service.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

const accounts: string[] = [];

async function makeAccount(daysOld: number, money: number): Promise<string> {
  const nick = `sl${randomUUID().replaceAll("-", "").slice(0, 14)}`;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash, created_at)
     VALUES ($1, 'x', now() - make_interval(days => $2)) RETURNING id`,
    [`${nick}@example.com`, daysOld],
  );
  const id = rows[0]!.id;
  accounts.push(id);
  await pool.query(
    `INSERT INTO player_state
       (account_id, money, memory_cap, has_server, newbie_shield_ended, parallel_threads_level)
     VALUES ($1, $2, 1000000, TRUE, TRUE, 2)`,
    [id, money],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0), ($1, 'h4ck', 0), ($1, 'aihelpers', 0)`,
    [id],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower)
     VALUES ($1, $2, lower($2))`,
    [id, nick],
  );
  await markGamberoTutorialDone(id);
  return id;
}

async function giveData(
  owner: string,
  subject: string,
  qty: number,
  kind = "player",
): Promise<void> {
  await pool.query(
    `INSERT INTO data_packets (owner_account_id, subject_kind, subject_id, subject_label, qty, source, usable_for_scam_sale, still_occupies_memory)
     VALUES ($1, $2, $3, 'Target', $4, 'steal', TRUE, TRUE)`,
    [owner, kind, subject, qty],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = memory_used + $2 WHERE account_id = $1`,
    [owner, qty],
  );
}

async function move(id: string, amount: number, kind: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await applyMoneyDelta(client, id, amount, kind, "smoke", { silent: true });
    await client.query("COMMIT");
  } finally {
    client.release();
  }
}

async function balance(id: string): Promise<number> {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [id],
  );
  return Number(rows[0]!.money);
}

function scam(attacker: string, victim: string, packetQty: number) {
  return startHack(attacker, {
    hackType: "scam",
    targetId: victim,
    targetKind: "player",
    packetQty,
  });
}

async function refused(attacker: string, victim: string, qty: number) {
  await assert.rejects(scam(attacker, victim, qty), {
    code: NEW_PLAYER_SCAM_LIMIT_CODE,
  });
}

async function main(): Promise<void> {
  const attacker = await makeAccount(30, 0);
  const other = await makeAccount(30, 0);

  // A new player without the shield: 25 percent of 100 000 is 25 000.
  const victim = await makeAccount(13, 100_000);
  await giveData(attacker, victim, 300_000);
  await giveData(other, victim, 10_000);

  await refused(attacker, victim, 100_000);
  assert.equal(
    await sumCleanScamQtyOnSubject(attacker, "player", victim),
    300_000,
  );

  const first = await scam(attacker, victim, 100);
  const landed = await forceCompleteJob(attacker, "succeeded", first.id);
  assert.equal(landed.status, "succeeded");
  assert.equal(landed.result?.amount, 10_000);

  // 10 000 taken plus 22 500 would pass 25 000, whoever attacks.
  await refused(attacker, victim, 1000);
  await refused(other, victim, 1000);
  assert.equal(await balance(victim), 90_000);

  // Money received today does not raise today's limit.
  await move(victim, 50_000, "mail_receive");
  const budget = await loadNewPlayerScamBudget(victim);
  assert.equal(budget?.midnightBalance, 100_000);
  assert.equal(budget?.limit, 25_000);
  assert.equal(budget?.taken, 10_000);

  // A running Scam holds its share until it is cancelled.
  const running = await scam(attacker, victim, 100);
  await refused(other, victim, 100);
  await cancelHack(attacker, running.id);
  assert.equal(await newPlayerScamFits(victim, 100), true);

  // Other attacks on the same player still start.
  const steal = await startHack(attacker, {
    hackType: "steal_data",
    targetId: victim,
    targetKind: "player",
  });
  await cancelHack(attacker, steal.id);

  // The balance grows during the job: soft fail, data back, no Interception.
  const growing = await scam(attacker, victim, 100);
  await move(victim, 60_000, "mail_receive");
  const stopped = await forceCompleteJob(attacker, "succeeded", growing.id);
  assert.equal(stopped.status, "failed");
  assert.equal(stopped.result?.newPlayerScamLimit, true);
  assert.equal(await balance(victim), 200_000);
  assert.equal(
    await sumCleanScamQtyOnSubject(attacker, "player", victim),
    299_900,
  );
  const { rows: heat } = await pool.query<{ tracking: number }>(
    `SELECT tracking FROM player_state WHERE account_id = $1`,
    [attacker],
  );
  assert.equal(Number(heat[0]!.tracking), 0);
  const { rows: notes } = await pool.query<{ body: string }>(
    `SELECT body FROM os_notifications
     WHERE account_id = $1 AND kind = 'hack_complete' AND body LIKE 'Stopped on%'`,
    [attacker],
  );
  assert.equal(notes.length, 1);

  // AIHelpers skips the strike and keeps running.
  const { rows: helpers } = await pool.query(
    `INSERT INTO ai_helpers (account_id, slot_index, status, hack_type, target_kind, target_id, target_label, packet_qty, duration_days, prepaid_cost, run_started_at, run_ends_at)
     VALUES ($1, 1, 'active', 'scam', 'player', $2, 'Target', 1000, 1, 100000, now(), now() + interval '1 day')
     RETURNING *`,
    [other, victim],
  );
  assert.equal(
    await dispatchHelperJob(
      other,
      helpers[0] as Parameters<typeof dispatchHelperJob>[1],
    ),
    null,
  );
  const { rows: after } = await pool.query<{
    status: string;
    last_skip_reason: string;
  }>(`SELECT status, last_skip_reason FROM ai_helpers WHERE account_id = $1`, [
    other,
  ]);
  assert.equal(after[0]!.status, "active");
  assert.match(after[0]!.last_skip_reason, /after midnight/);

  // Midnight: the count resets and the current balance is the reference.
  const young = await makeAccount(5, 100_000);
  await giveData(attacker, young, 10_000);
  const full = await scam(attacker, young, 1000);
  const exact = await forceCompleteJob(attacker, "succeeded", full.id);
  assert.equal(exact.result?.amount, 25_000);
  await refused(attacker, young, 100);

  const tomorrow = await loadNewPlayerScamBudget(
    young,
    undefined,
    new Date(Date.now() + 86_400_000),
  );
  assert.deepEqual(tomorrow, {
    balance: 75_000,
    midnightBalance: 75_000,
    limit: 18_750,
    taken: 0,
  });
  await pool.query(
    `UPDATE money_ledger SET created_at = created_at - interval '1 day' WHERE account_id = $1`,
    [young],
  );
  const nextDay = await scam(attacker, young, 1000);
  const again = await forceCompleteJob(attacker, "succeeded", nextDay.id);
  assert.equal(again.result?.amount, 18_750);

  // From day 14 on there is no limit.
  const veteran = await makeAccount(14, 100_000);
  await giveData(attacker, veteran, 200_000);
  assert.equal(await loadNewPlayerScamBudget(veteran), null);
  for (const before of [100_000, 50_000]) {
    const job = await scam(attacker, veteran, 100_000);
    const done = await forceCompleteJob(attacker, "succeeded", job.id);
    assert.equal(done.result?.amount, computeScamTake(before, 100_000));
  }

  // World characters are outside the limit.
  await giveData(attacker, HARDENED_RACK_NPC_ID, 100_000, "npc");
  const world = await startHack(attacker, {
    hackType: "scam",
    targetId: HARDENED_RACK_NPC_ID,
    targetKind: "npc",
    packetQty: 100_000,
  });
  await cancelHack(attacker, world.id);

  console.log("new player Scam limit smoke ok");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
      accounts,
    ]);
    await pool.end();
    process.exit(process.exitCode ?? 0);
  });
