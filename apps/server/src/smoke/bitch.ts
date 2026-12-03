/**
 * Local smoke for B.I.T.C.H.: unlock, scan holders, continuous delete, change-all.
 */
import "dotenv/config";
import {
  BITCH_CHANGE_ALL_COST,
  BITCH_CONTINUOUS_DELETE_FEE,
  BITCH_PRICE,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  bitchChangeAll,
  countForeignHolders,
  getBitchStatus,
  setBitchContinuousDelete,
  setBitchScanEnabled,
  tickBitch,
} from "../economy/bitch.js";
import { installStoreApp } from "../economy/store.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-bitch-${tag}-${stamp}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );
  return accountId;
}

async function plantForeignCopy(
  ownerId: string,
  subjectId: string,
  qty = 3,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory, backed_up
     ) VALUES ($1, 'player', $2, 'smoke-victim', $3, 'steal', TRUE, TRUE, TRUE)
     RETURNING id`,
    [ownerId, subjectId, qty],
  );
  await pool.query(
    `UPDATE player_state
     SET memory_used = memory_used + $2
     WHERE account_id = $1`,
    [ownerId, qty],
  );
  return rows[0]!.id;
}

async function main() {
  assert(BITCH_PRICE === 50_000, "unlock 50k");
  assert(BITCH_CONTINUOUS_DELETE_FEE === 1_000, "continuous fee 1k");
  assert(BITCH_CHANGE_ALL_COST === 100_000_000, "change-all 100M");

  const victim = await makeAccount("victim");
  const thiefA = await makeAccount("thief-a");
  const thiefB = await makeAccount("thief-b");

  await plantForeignCopy(thiefA, victim, 4);
  await plantForeignCopy(thiefB, victim, 2);
  // Victim's own pack of someone else must NOT count / be wiped
  await plantForeignCopy(victim, thiefA, 5);

  let holders = await countForeignHolders(victim);
  assert(holders.people === 2, `people holders ${holders.people}`);
  assert(holders.companies === 0 && holders.nations === 0, "alpha zeros");

  await fund(victim, BITCH_PRICE);
  const unlock = await installStoreApp(victim, "bitch");
  assert(unlock.paid === BITCH_PRICE, `unlock paid ${unlock.paid}`);

  let status = await getBitchStatus(victim);
  assert(status.installed, "installed");
  assert(status.scanEnabled === true, "scan on by default");
  assert(status.holders.people === 2, "status holders 2");
  assert(status.history.length >= 1, "snapshot written");

  status = await setBitchScanEnabled(victim, false);
  assert(status.scanEnabled === false, "scan off");
  status = await setBitchScanEnabled(victim, true);
  assert(status.scanEnabled === true, "scan on again");

  await fund(victim, 50_000);
  status = await setBitchContinuousDelete(victim, true);
  assert(status.continuousDeleteEnabled, "delete on");
  assert(status.money === 49_000, `money after fee ${status.money}`);

  // Force hourly delete window
  await pool.query(
    `UPDATE bitch_settings
     SET last_delete_tick_at = now() - interval '2 hours'
     WHERE account_id = $1`,
    [victim],
  );
  const tick = await tickBitch();
  assert(tick.deleted >= 1 && tick.deleted <= 10, `deleted ${tick.deleted}`);

  holders = await countForeignHolders(victim);
  assert(holders.people <= 2, "holders not increased");

  // Victim's pack of thiefA still present
  const { rows: ownPacks } = await pool.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM data_packets
     WHERE owner_account_id = $1
       AND subject_id = $2
       AND still_occupies_memory = TRUE`,
    [victim, thiefA],
  );
  assert(Number(ownPacks[0]!.n) === 1, "own inventory intact after delete tick");

  status = await setBitchContinuousDelete(victim, false);
  assert(!status.continuousDeleteEnabled, "delete off");

  // Replant and change-all
  await plantForeignCopy(thiefA, victim, 3);
  await fund(victim, BITCH_CHANGE_ALL_COST);
  const changed = await bitchChangeAll(victim);
  assert(changed.invalidated >= 1, `invalidated ${changed.invalidated}`);
  const { rows: usable } = await pool.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM data_packets
     WHERE subject_kind = 'player'
       AND subject_id = $1
       AND owner_account_id <> $1::uuid
       AND usable_for_scam_sale = TRUE`,
    [victim],
  );
  assert(Number(usable[0]!.n) === 0, "no usable foreign copies left");

  // Own inventory of thief still usable
  const { rows: ownUsable } = await pool.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM data_packets
     WHERE owner_account_id = $1
       AND subject_id = $2
       AND usable_for_scam_sale = TRUE`,
    [victim, thiefA],
  );
  assert(Number(ownUsable[0]!.n) === 1, "own packs still usable");

  console.log("SMOKE OK: bitch");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await pool.end();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
