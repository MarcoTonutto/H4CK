/**
 * Syndicate group attacks: company slots 3, snapshot on fill, cancel on
 * missing data, blocked types, scam debit, steal qty into shared inventory, leader-only sell,
 * no Parallel Threads occupancy, reject counter_hack / person targets.
 */
import "dotenv/config";
import {
  computeScamTake,
  scamPacketsConsumed,
  splitGroupAttackMoney,
  syndicateGroupAttackHackTypesForTarget,
  worldCompanyAvailableMoney,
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
  setSyndicateVaultLootShare,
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

  // Free members, then a scam without shared data on a second company
  await cancelSyndicateGroupAttack(leader, filled.id);

  const { rows: companies2 } = await pool.query<{ id: string }>(
    `SELECT id FROM world_targets WHERE kind = 'company' AND id <> $1 LIMIT 1`,
    [companyId],
  );
  assert(companies2[0], "second company");
  const sab2 = await createSyndicateGroupAttack(leader, {
    targetKind: "company",
    targetId: companies2[0]!.id,
    hackType: "scam",
  });

  await joinSyndicateGroupAttack(leader, sab2.id);
  await joinSyndicateGroupAttack(a, sab2.id);
  const sabFilled = await joinSyndicateGroupAttack(b, sab2.id);
  assert(sabFilled.status === "preparing", "scam without data preparing");

  // Jump prep end and tick → should cancel for insufficient data
  await pool.query(
    `UPDATE syndicate_group_attacks
     SET prep_ends_at = now() - interval '1 second'
     WHERE id = $1`,
    [sab2.id],
  );
  const tick = await tickSyndicateGroupAttacks();
  assert(tick.cancelled >= 1, "cancelled for missing data");
  const { rows: sabStatus } = await pool.query<{ status: string; cancel_reason: string | null }>(
    `SELECT status, cancel_reason FROM syndicate_group_attacks WHERE id = $1`,
    [sab2.id],
  );
  assert(sabStatus[0]!.status === "cancelled", "scam without data cancelled");
  assert(
    sabStatus[0]!.cancel_reason === "insufficient_data",
    "cancel reason missing data",
  );
  const listedAfterCancel = await listSyndicateGroupAttacks(leader);
  assert(
    listedAfterCancel.every((row) => row.status !== "cancelled"),
    "cancelled attacks omitted from list",
  );
  assert(
    listedAfterCancel.every((row) => row.id !== sab2.id),
    "cancelled scam id not listed",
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

  const { rows: companyMoney } = await pool.query<{
    money: string;
    sec_rating: number;
  }>(`SELECT money::text, sec_rating FROM world_targets WHERE id = $1`, [
    companyId,
  ]);
  const available = worldCompanyAvailableMoney(companyMoney[0]!.sec_rating);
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

  const num = async (sql: string, params: unknown[]): Promise<number> => {
    const { rows } = await pool.query<{ v: string | null }>(sql, params);
    return Number(rows[0]?.v ?? 0);
  };
  const worldMoney = (id: string) =>
    num(`SELECT money::text AS v FROM world_targets WHERE id = $1`, [id]);
  const companyCash = (id: string) =>
    num(`SELECT cash::text AS v FROM player_companies WHERE id = $1`, [id]);
  const wallet = (id: string) =>
    num(`SELECT money::text AS v FROM player_state WHERE account_id = $1`, [
      id,
    ]);
  const vault = () =>
    num(`SELECT vault_money::text AS v FROM syndicates WHERE id = $1`, [
      syndicateId,
    ]);
  const held = (kind: string, id: string) =>
    num(
      `SELECT qty::text AS v FROM syndicate_data_inventory
       WHERE syndicate_id = $1 AND subject_kind = $2 AND subject_id = $3`,
      [syndicateId, kind, id],
    );
  const seed = (kind: string, id: string, qty: number) =>
    pool.query(
      `INSERT INTO syndicate_data_inventory
         (syndicate_id, subject_kind, subject_id, subject_label, qty)
       VALUES ($1, $2, $3, 'Seeded', $4)
       ON CONFLICT (syndicate_id, subject_kind, subject_id)
       DO UPDATE SET qty = EXCLUDED.qty`,
      [syndicateId, kind, id, qty],
    );
  const codeOf = async (run: () => Promise<unknown>): Promise<string> => {
    try {
      await run();
    } catch (err) {
      return String((err as { code?: string }).code);
    }
    return "accepted";
  };
  const attackRow = async (id: string) =>
    (
      await pool.query<{
        status: string;
        cancel_reason: string | null;
        money_take: string | null;
      }>(
        `SELECT status, cancel_reason, money_take::text AS money_take
         FROM syndicate_group_attacks WHERE id = $1`,
        [id],
      )
    ).rows[0]!;

  assert(
    (await worldMoney(companyId)) === Number(companyMoney[0]!.money),
    "world company balance stays unchanged",
  );

  const { rows: nations } = await pool.query<{ id: string }>(
    `SELECT id FROM world_targets WHERE kind = 'state' ORDER BY id LIMIT 1`,
  );
  const nationId = nations[0]!.id;
  const nationBefore = await worldMoney(nationId);

  // Blocked types: refused even with enough vault money and shared data.
  await pool.query(
    `UPDATE player_state SET money = money + 1000000 WHERE account_id = $1`,
    [leader],
  );
  await depositToSyndicateVault(leader, 1_000_000);
  await seed("state", nationId, 500);
  const vaultBeforeBlocked = await vault();
  const companyHeld = await held("company", companyId);
  for (const [kind, id] of [
    ["company", companyId],
    ["state", nationId],
  ] as const) {
    assert(
      syndicateGroupAttackHackTypesForTarget(kind).join() ===
        "steal_data,scam",
      `only steal and scam offered on ${kind}`,
    );
    for (const hackType of [
      "hidden_port",
      "sabotage",
      "block_services",
      "electoral_interference",
      "disinfo",
    ]) {
      const code = await codeOf(() =>
        createSyndicateGroupAttack(leader, {
          targetKind: kind,
          targetId: id,
          hackType,
        }),
      );
      assert(code === "GROUP_ATTACK_TYPE_UNAVAILABLE", `${hackType} refused`);
    }
  }

  // Attacks opened before the block stop without any charge.
  const legacy = async (status: string): Promise<string> =>
    (
      await pool.query<{ id: string }>(
        `INSERT INTO syndicate_group_attacks (
           syndicate_id, created_by_account_id, target_kind, target_id,
           target_label, hack_type, status, slot_capacity, prep_ends_at,
           settled_at
         ) VALUES ($1, $2, 'company', $3, 'Legacy', 'sabotage', $4, 3,
           now() - interval '1 second',
           CASE WHEN $4 = 'succeeded' THEN now() END)
         RETURNING id`,
        [syndicateId, leader, companyId, status],
      )
    ).rows[0]!.id;
  const legacyRecruiting = await legacy("recruiting");
  const legacyPreparing = await legacy("preparing");
  const legacyDone = await legacy("succeeded");
  assert(
    (await codeOf(() => joinSyndicateGroupAttack(a, legacyRecruiting))) ===
      "GROUP_ATTACK_TYPE_UNAVAILABLE",
    "cannot join a blocked attack",
  );
  await tickSyndicateGroupAttacks();
  for (const id of [legacyRecruiting, legacyPreparing]) {
    const row = await attackRow(id);
    assert(
      row.status === "cancelled" &&
        row.cancel_reason === "hack_type_unavailable",
      "blocked attack cancelled before start",
    );
  }
  assert((await vault()) === vaultBeforeBlocked, "no vault charge");
  assert((await held("company", companyId)) === companyHeld, "no data used");
  assert(
    (await listSyndicateGroupAttacks(leader)).every(
      (row) => row.id !== legacyDone,
    ),
    "finished blocked attack hidden",
  );

  // Group scam debits player companies and nations.
  const c = await makeAccount("C");
  const d = await makeAccount("D");
  for (const id of [c, d]) {
    const nick = (
      await pool.query<{ nick: string }>(
        `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
        [id],
      )
    ).rows[0]!.nick;
    await inviteToSyndicate(leader, nick);
    await acceptSyndicateInvite(
      id,
      (await getSyndicateStatus(id)).pendingInvite!.id,
    );
  }
  await setSyndicateVaultLootShare(leader, 25);

  const startScam = async (
    kind: "company" | "state",
    id: string,
    crew: string[],
  ): Promise<string> => {
    const opened = await createSyndicateGroupAttack(leader, {
      targetKind: kind,
      targetId: id,
      hackType: "scam",
    });
    for (const member of crew) await joinSyndicateGroupAttack(member, opened.id);
    await pool.query(
      `UPDATE syndicate_group_attacks
       SET prep_ends_at = now() - interval '1 second' WHERE id = $1`,
      [opened.id],
    );
    await tickSyndicateGroupAttacks();
    assert((await attackRow(opened.id)).status === "running", "scam started");
    return opened.id;
  };
  const markDue = (id: string, chance: number) =>
    pool.query(
      `UPDATE syndicate_group_attacks
       SET ends_at = now() - interval '1 second', snapshot_success_chance = $2
       WHERE id = $1`,
      [id, chance],
    );
  const runScam = async (
    kind: "company" | "state",
    id: string,
    crew: string[],
    chance: number,
  ) => {
    const attackId = await startScam(kind, id, crew);
    await markDue(attackId, chance);
    await tickSyndicateGroupAttacks();
    return attackRow(attackId);
  };

  const owner = await makeAccount("O");
  const makeCompany = async (ownerId: string, cash: number) =>
    (
      await pool.query<{ id: string }>(
        `INSERT INTO player_companies (
           owner_account_id, name, hq_nation_id, sector_id, cash
         ) VALUES ($1, $2, 'golia', 'software', $3) RETURNING id`,
        [ownerId, `SgaCo${stamp}${cash}`, cash],
      )
    ).rows[0]!.id;
  const crew3 = [leader, a, b];
  const crew5 = [leader, a, b, c, d];
  const balance = 10_000_000;
  const target = await makeCompany(owner, balance);
  await seed("company", target, 1000);

  const failed = await runScam("company", target, crew3, 0);
  assert(failed.status === "failed", "failed scam");
  assert((await companyCash(target)) === balance, "failure takes nothing");
  assert((await held("company", target)) === 1000, "failure returns data");

  const expectSplit = async (
    kind: "company" | "state",
    id: string,
    crew: string[],
    take: number,
  ) => {
    const vaultBefore = await vault();
    const walletBefore = await wallet(a);
    const row = await runScam(kind, id, crew, 1);
    assert(Number(row.money_take) === take, `${kind} take matches formula`);
    const split = splitGroupAttackMoney(take, 25, crew.length);
    assert((await vault()) === vaultBefore + split.vault, "vault share");
    assert((await wallet(a)) === walletBefore + split.each, "member share");
    assert((await held(kind, id)) === 0, "data burned");
  };

  const take1000 = computeScamTake(balance, 1000);
  assert(take1000 === 2_500_000, "1000 data take 25 percent");
  await expectSplit("company", target, crew3, take1000);
  assert(
    (await companyCash(target)) === balance - take1000,
    "player company cash reduced",
  );
  assert(
    (await num(
      `SELECT (-SUM(amount))::text AS v FROM company_cash_ledger
       WHERE company_id = $1 AND kind = 'scam_loss'`,
      [target],
    )) === take1000,
    "company ledger records the loss",
  );

  await pool.query(`UPDATE world_targets SET money = $2 WHERE id = $1`, [
    nationId,
    balance,
  ]);
  await seed("state", nationId, 1000);
  await expectSplit("state", nationId, crew5, take1000);
  assert(
    (await worldMoney(nationId)) === balance - take1000,
    "nation balance reduced",
  );

  // Two scams settling in one tick each read the reduced balance.
  await pool.query(`UPDATE player_companies SET cash = $2 WHERE id = $1`, [
    target,
    balance,
  ]);
  await seed("company", target, 200_000);
  const first = await startScam("company", target, [leader, a, b]);
  const e = await makeAccount("E");
  await inviteToSyndicate(
    leader,
    (
      await pool.query<{ nick: string }>(
        `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
        [e],
      )
    ).rows[0]!.nick,
  );
  await acceptSyndicateInvite(
    e,
    (await getSyndicateStatus(e)).pendingInvite!.id,
  );
  const second = await startScam("company", target, [c, d, e]);
  await markDue(first, 1);
  await markDue(second, 1);
  await tickSyndicateGroupAttacks();
  assert(
    (await companyCash(target)) === balance / 4,
    "capped scams in one tick compound on the reduced cash",
  );

  await pool.query(`UPDATE player_companies SET cash = -500 WHERE id = $1`, [
    target,
  ]);
  await seed("company", target, 100);
  const broke = await runScam("company", target, crew3, 1);
  assert(Number(broke.money_take) === 0, "no take from debt");
  assert((await companyCash(target)) === -500, "debt unchanged");

  await seed("company", target, 100);
  const orphan = await startScam("company", target, crew3);
  await pool.query(`DELETE FROM player_companies WHERE id = $1`, [target]);
  await markDue(orphan, 1);
  await tickSyndicateGroupAttacks();
  const orphanRow = await attackRow(orphan);
  assert(
    orphanRow.status === "succeeded" && Number(orphanRow.money_take) === 0,
    "vanished company does not block settlement",
  );
  assert((await held("company", target)) === 100, "data returned");

  await pool.query(`UPDATE world_targets SET money = $2 WHERE id = $1`, [
    nationId,
    nationBefore,
  ]);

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
