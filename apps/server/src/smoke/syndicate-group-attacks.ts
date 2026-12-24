/**
 * Syndicate group attacks: company slots 3, snapshot on fill, cancel on
 * insufficient vault, steal qty into shared inventory, leader-only sell,
 * no Parallel Threads occupancy, reject counter_hack / person targets.
 */
import "dotenv/config";
import {
  computeScamTake,
  scamPacketsConsumed,
  SYNDICATE_COORDINATOR_PRICE,
  SYNDICATE_CREATE_COST,
  SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY,
  SYNDICATE_GROUP_ATTACK_SLOTS_NATION,
  SYNDICATE_GROUP_STEAL_QTY_MAX,
  SYNDICATE_GROUP_STEAL_QTY_MIN,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { installStoreApp } from "../economy/store.js";
import {
  createSyndicate,
  depositToSyndicateVault,
  inviteToSyndicate,
  acceptSyndicateInvite,
  getSyndicateStatus,
} from "../economy/syndicate.js";
import {
  cancelSyndicateGroupAttack,
  createSyndicateGroupAttack,
  joinSyndicateGroupAttack,
  listSyndicateGroupAttacks,
  sellSyndicateInventory,
  tickSyndicateGroupAttacks,
} from "../economy/syndicateGroupAttacks.js";
import { upsertMyProfile } from "../social/profile.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-sga-${tag}-${stamp}@example.com`;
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
  await upsertMyProfile(id, `Sga${tag}${stamp}`.slice(0, 24));
  await pool.query(
    `UPDATE player_state
     SET has_server = TRUE, power_level = 5, speed_level = 5, money = $2
     WHERE account_id = $1`,
    [id, SYNDICATE_COORDINATOR_PRICE + SYNDICATE_CREATE_COST + 100_000],
  );
  await installStoreApp(id, "syndicatecoordinator");
  return id;
}

async function main() {
  assert(SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY === 3, "company slots 3");
  assert(SYNDICATE_GROUP_ATTACK_SLOTS_NATION === 5, "nation slots 5");

  const leader = await makeAccount("L");
  const a = await makeAccount("A");
  const b = await makeAccount("B");
  const stamp = `${Date.now()}`.slice(-6);
  await createSyndicate(leader, `Raid ${stamp}`);

  for (const id of [a, b]) {
    const nick = (
      await pool.query<{ nick: string }>(
        `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
        [id],
      )
    ).rows[0]!.nick;
    await inviteToSyndicate(leader, nick);
    const pending = (await getSyndicateStatus(id)).pendingInvite!;
    await acceptSyndicateInvite(id, pending.id);
  }

  let badType = false;
  try {
    await createSyndicateGroupAttack(leader, {
      targetKind: "company",
      targetId: "acme",
      hackType: "counter_hack",
    });
  } catch (err: unknown) {
    badType =
      err instanceof Error &&
      typeof err === "object" &&
      "code" in err &&
      ((err as { code: string }).code === "BAD_HACK_TYPE" ||
        (err as { code: string }).code === "HACK_TYPE_TARGET_MISMATCH");
  }
  assert(badType, "counter_hack rejected");

  const { rows: companies } = await pool.query<{ id: string; label: string }>(
    `SELECT id, label FROM world_targets WHERE kind = 'company' LIMIT 1`,
  );
  assert(companies[0], "need a company target");
  const companyId = companies[0]!.id;

  const attack = await createSyndicateGroupAttack(leader, {
    targetKind: "company",
    targetId: companyId,
    hackType: "steal_data",
  });
  assert(attack.slotCapacity === 3, "company capacity 3");
  assert(attack.status === "recruiting", "recruiting");

  const partial = await joinSyndicateGroupAttack(leader, attack.id);
  assert(partial.status === "recruiting", "still recruiting after first join");
  assert(
    partial.groupSuccessChance != null && partial.groupSuccessChance > 0,
    "live group success while recruiting",
  );
  assert(
    partial.groupDurationMin != null && partial.groupDurationMin >= 120,
    "live group duration while recruiting",
  );
  assert(
    partial.slots.every(
      (s) =>
        !("power" in s) &&
        !("speed" in s) &&
        typeof s.accountId === "string" &&
        typeof s.nick === "string",
    ),
    "slot view hides personal power and speed",
  );

  await joinSyndicateGroupAttack(a, attack.id);
  const filled = await joinSyndicateGroupAttack(b, attack.id);
  assert(filled.status === "preparing", "snapshot → preparing");
  assert(filled.snapshotPower != null && filled.snapshotPower > 0, "power snap");
  assert(
    filled.snapshotSuccessChance != null && filled.snapshotSuccessChance > 0,
    "chance snap",
  );
  assert(
    filled.snapshotDurationMin != null && filled.snapshotDurationMin >= 120,
    "duration floor kept",
  );
  assert(
    filled.groupSuccessChance === filled.snapshotSuccessChance,
    "group success matches snapshot after prep",
  );
  assert(
    filled.groupDurationMin === filled.snapshotDurationMin,
    "group duration matches snapshot after prep",
  );
  assert(
    filled.slots.every((s) => !("power" in s) && !("speed" in s)),
    "prep slots still hide personal axes",
  );

  // Parallel Threads unchanged for participants
  for (const id of [leader, a, b]) {
    const { rows } = await pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM hack_jobs
       WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL`,
      [id],
    );
    assert(Number(rows[0]!.n) === 0, "no manual hack slots used");
  }

  // Same target allowed while another group attack is open
  const secondOnSame = await createSyndicateGroupAttack(leader, {
    targetKind: "company",
    targetId: companyId,
    hackType: "scam",
  });
  assert(secondOnSame.status === "recruiting", "second open attack on same target");
  assert(secondOnSame.id !== filled.id, "distinct attack ids on same target");
  await cancelSyndicateGroupAttack(leader, secondOnSame.id);

  // Free members, then sabotage cancel-for-costs on a second company
  await cancelSyndicateGroupAttack(leader, filled.id);

  const { rows: companies2 } = await pool.query<{ id: string }>(
    `SELECT id FROM world_targets WHERE kind = 'company' AND id <> $1 LIMIT 1`,
    [companyId],
  );
  assert(companies2[0], "second company");
  const sab2 = await createSyndicateGroupAttack(leader, {
    targetKind: "company",
    targetId: companies2[0]!.id,
    hackType: "sabotage",
  });

  await joinSyndicateGroupAttack(leader, sab2.id);
  await joinSyndicateGroupAttack(a, sab2.id);
  const sabFilled = await joinSyndicateGroupAttack(b, sab2.id);
  assert(sabFilled.status === "preparing", "sabotage preparing");

  // Jump prep end and tick → should cancel for insufficient vault/data
  await pool.query(
    `UPDATE syndicate_group_attacks
     SET prep_ends_at = now() - interval '1 second'
     WHERE id = $1`,
    [sab2.id],
  );
  const tick = await tickSyndicateGroupAttacks();
  assert(tick.cancelled >= 1, "cancelled for costs");
  const { rows: sabStatus } = await pool.query<{ status: string; cancel_reason: string | null }>(
    `SELECT status, cancel_reason FROM syndicate_group_attacks WHERE id = $1`,
    [sab2.id],
  );
  assert(sabStatus[0]!.status === "cancelled", "sabotage cancelled");
  assert(
    sabStatus[0]!.cancel_reason === "insufficient_vault" ||
      sabStatus[0]!.cancel_reason === "insufficient_data",
    "cancel reason costs",
  );
  const listedAfterCancel = await listSyndicateGroupAttacks(leader);
  assert(
    listedAfterCancel.every((row) => row.status !== "cancelled"),
    "cancelled attacks omitted from list",
  );
  assert(
    listedAfterCancel.every((row) => row.id !== sab2.id),
    "cancelled sabotage id not listed",
  );

  // Steal success path with forced settle: fill, skip prep, force running end
  const steal = await createSyndicateGroupAttack(leader, {
    targetKind: "company",
    targetId: companyId,
    hackType: "steal_data",
  });
  await joinSyndicateGroupAttack(leader, steal.id);
  await joinSyndicateGroupAttack(a, steal.id);
  const stealFilled = await joinSyndicateGroupAttack(b, steal.id);
  assert(stealFilled.status === "preparing", "steal preparing");

  await pool.query(
    `UPDATE syndicate_group_attacks
     SET prep_ends_at = now() - interval '1 second'
     WHERE id = $1`,
    [steal.id],
  );
  await depositToSyndicateVault(leader, 1); // vault non-issue for steal
  await tickSyndicateGroupAttacks();
  const { rows: running } = await pool.query<{ status: string }>(
    `SELECT status FROM syndicate_group_attacks WHERE id = $1`,
    [steal.id],
  );
  assert(running[0]!.status === "running", "steal running");

  // Force success
  await pool.query(
    `UPDATE syndicate_group_attacks
     SET ends_at = now() - interval '1 second',
         snapshot_success_chance = 1
     WHERE id = $1`,
    [steal.id],
  );
  await tickSyndicateGroupAttacks();
  const { rows: done } = await pool.query<{
    status: string;
    data_qty: number | null;
  }>(
    `SELECT status, data_qty FROM syndicate_group_attacks WHERE id = $1`,
    [steal.id],
  );
  assert(done[0]!.status === "succeeded", "steal succeeded");
  assert(
    done[0]!.data_qty != null &&
      done[0]!.data_qty >= SYNDICATE_GROUP_STEAL_QTY_MIN &&
      done[0]!.data_qty <= SYNDICATE_GROUP_STEAL_QTY_MAX,
    "group steal qty in range",
  );
  const listedDone = await listSyndicateGroupAttacks(leader);
  const stealView = listedDone.find((row) => row.id === steal.id);
  assert(stealView?.status === "succeeded", "succeeded steal listed");
  assert(
    stealView?.dataQty === done[0]!.data_qty,
    "listed total data loot matches settle",
  );

  const status = await getSyndicateStatus(leader);
  const stack = status.syndicate!.dataInventory.find(
    (d) => d.subjectId === companyId,
  );
  assert(stack && stack.qty === done[0]!.data_qty, "inventory got loot");

  // Member cannot sell
  let memberSell = false;
  try {
    await sellSyndicateInventory(a, {
      subjectKind: "company",
      subjectId: companyId,
      qty: 1,
    });
  } catch (err: unknown) {
    memberSell =
      err instanceof Error &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "SYNDICATE_FORBIDDEN";
  }
  assert(memberSell, "only leader sells");

  await markGamberoTutorialDone(leader);
  await installStoreApp(leader, "bigblackmarket");
  const sold = await sellSyndicateInventory(leader, {
    subjectKind: "company",
    subjectId: companyId,
    qty: 1,
  });
  assert(sold.net > 0, "sale net > 0");
  assert(sold.vaultMoney > 0, "vault credited");

  // Seed more than the cap: scam uses min(held, 100000) and burns them.
  const seededQty = 100_200;
  const usedQty = scamPacketsConsumed(seededQty);
  assert(usedQty === 100_000, "scam cap is 100000 packets");
  const syndicateId = (await getSyndicateStatus(leader)).syndicate!.id;
  await pool.query(
    `INSERT INTO syndicate_data_inventory
       (syndicate_id, subject_kind, subject_id, subject_label, qty)
     VALUES ($1, 'company', $2, $3, $4)
     ON CONFLICT (syndicate_id, subject_kind, subject_id)
     DO UPDATE SET qty = EXCLUDED.qty, updated_at = now()`,
    [syndicateId, companyId, companies[0]!.label, seededQty],
  );

  const { rows: companyMoney } = await pool.query<{ money: string }>(
    `SELECT money::text FROM world_targets WHERE id = $1`,
    [companyId],
  );
  const available = Number(companyMoney[0]!.money);
  const expectedTake = computeScamTake(available, usedQty);
  assert(expectedTake > 0, "company available money yields a scam take");

  const scam = await createSyndicateGroupAttack(leader, {
    targetKind: "company",
    targetId: companyId,
    hackType: "scam",
  });
  await joinSyndicateGroupAttack(leader, scam.id);
  await joinSyndicateGroupAttack(a, scam.id);
  const scamFilled = await joinSyndicateGroupAttack(b, scam.id);
  assert(scamFilled.status === "preparing", "scam preparing");

  await pool.query(
    `UPDATE syndicate_group_attacks
     SET prep_ends_at = now() - interval '1 second'
     WHERE id = $1`,
    [scam.id],
  );
  await tickSyndicateGroupAttacks();
  const { rows: scamRunning } = await pool.query<{
    status: string;
    data_qty: number | null;
  }>(
    `SELECT status, data_qty FROM syndicate_group_attacks WHERE id = $1`,
    [scam.id],
  );
  assert(scamRunning[0]!.status === "running", "scam running");
  assert(scamRunning[0]!.data_qty === usedQty, "scam reserved 100000 packets");
  const { rows: reservedInv } = await pool.query<{ qty: number }>(
    `SELECT qty FROM syndicate_data_inventory
     WHERE syndicate_id = $1 AND subject_kind = 'company' AND subject_id = $2`,
    [syndicateId, companyId],
  );
  assert(
    reservedInv[0]!.qty === seededQty - usedQty,
    "reserved scam packets leave inventory",
  );

  await pool.query(
    `UPDATE syndicate_group_attacks
     SET ends_at = now() - interval '1 second',
         snapshot_success_chance = 1
     WHERE id = $1`,
    [scam.id],
  );
  await tickSyndicateGroupAttacks();
  const { rows: scamDone } = await pool.query<{
    status: string;
    money_take: string | null;
    data_qty: number | null;
  }>(
    `SELECT status, money_take::text AS money_take, data_qty
     FROM syndicate_group_attacks WHERE id = $1`,
    [scam.id],
  );
  assert(scamDone[0]!.status === "succeeded", "scam succeeded");
  assert(
    Number(scamDone[0]!.money_take) === expectedTake,
    "group scam take matches packet formula",
  );
  assert(scamDone[0]!.data_qty === usedQty, "settled scam records packets used");
  const listedScam = await listSyndicateGroupAttacks(leader);
  const scamView = listedScam.find((row) => row.id === scam.id);
  assert(scamView?.moneyTake === expectedTake, "listed scam loot matches settle");
  const { rows: afterScamInv } = await pool.query<{ qty: number }>(
    `SELECT qty FROM syndicate_data_inventory
     WHERE syndicate_id = $1 AND subject_kind = 'company' AND subject_id = $2`,
    [syndicateId, companyId],
  );
  assert(
    afterScamInv[0]!.qty === seededQty - usedQty,
    "successful scam burns reserved packets",
  );

  console.log("SMOKE OK: syndicate-group-attacks");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
