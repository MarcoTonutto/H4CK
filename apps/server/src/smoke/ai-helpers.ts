/**
 * AIHelpers smoke: Store unlock, first helper free, fixed target, pause, skip.
 */
import "dotenv/config";
import {
  AI_HELPERS_PRICE,
  HELPER_PAUSE_START_MS,
  STORE_CATALOG,
  aiHelperPurchaseCost,
  helperPauseMs,
  helperPauseUpgradeCost,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  activateAiHelper,
  buyAiHelper,
  configureAiHelper,
  getAiHelpersStatus,
  noteHelperJobFinished,
  stopAiHelper,
  tickAiHelpers,
  upgradeAiHelperDataYield,
  upgradeAiHelperPause,
} from "../economy/aiHelpers.js";
import { getStoreStatus, installStoreApp } from "../economy/store.js";
import {
  completeDueJobsForAttacker,
  startHack,
} from "../h4ck/service.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";
import { syndicateDiscountFor } from "../economy/syndicateUpgrades.js";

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
  const email = `smoke-aihelpers-${tag}-${stamp}@example.com`;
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
  await markGamberoTutorialDone(accountId);
  return accountId;
}

const expectedPrices = [
  0, 1_000_000, 5_000_000, 25_000_000, 125_000_000, 625_000_000, 3_125_000_000,
  15_625_000_000, 78_125_000_000, 390_625_000_000,
];

async function testPurchasePrices() {
  const accountId = await makeAccount("prices");
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'aihelpers', $2)`,
    [accountId, AI_HELPERS_PRICE],
  );
  await pool.query(
    `UPDATE player_state SET active_job_id = 'accountant' WHERE account_id = $1`,
    [accountId],
  );
  const syndicate = await pool.query<{ id: string }>(
    `INSERT INTO syndicates (name, name_lower, leader_account_id)
     VALUES ($1, $1, $2) RETURNING id`,
    [`helpers-${accountId}`, accountId],
  );
  const syndicateId = syndicate.rows[0]!.id;
  await pool.query(
    `INSERT INTO syndicate_members (syndicate_id, account_id, role)
     VALUES ($1, $2, 'leader')`,
    [syndicateId, accountId],
  );
  await pool.query(
    `INSERT INTO syndicate_upgrades (syndicate_id, upgrade_id, level)
     VALUES ($1, 'hub_subsidy', 1)`,
    [syndicateId],
  );
  assert(
    (await syndicateDiscountFor(accountId, "hub_subsidy")) > 0,
    "Hub Subsidy is active for purchase test",
  );

  await fund(accountId, 0);
  const first = await buyAiHelper(accountId);
  assert(
    first.paid === 0 && first.balanceAfter === 0,
    "first helper free with no money",
  );

  // Existing helpers bought before the price change remain owned.
  const existing = await pool.query<{ id: string }>(
    `INSERT INTO ai_helpers (account_id, slot_index, status, data_yield_level)
     VALUES ($1, 2, 'idle', 2) RETURNING id`,
    [accountId],
  );
  await pool.query(
    `INSERT INTO money_ledger (account_id, amount, balance_after, kind, memo)
     VALUES ($1, -100000, 0, 'ai_helper_buy', 'Buy helper #2')`,
    [accountId],
  );
  const existingIds = [first.helper.id, existing.rows[0]!.id];
  const initial = await getAiHelpersStatus(accountId);
  assert(initial.money === 0, "reading existing helpers does not refund");
  assert(
    initial.nextHelperCost === 5_000_000,
    "next price follows owned helpers",
  );
  assert(
    JSON.stringify(initial.constants.purchaseCosts) ===
      JSON.stringify(expectedPrices),
    "server lists all helper purchase prices",
  );

  await fund(accountId, 4_999_999);
  let insufficient = false;
  try {
    await buyAiHelper(accountId);
  } catch (err) {
    insufficient =
      err instanceof Error &&
      (err.message === "Insufficient funds" ||
        (err as { code?: string }).code === "23514");
    if (!insufficient) throw err;
  }
  assert(insufficient, "purchase with insufficient funds fails");
  const failed = await getAiHelpersStatus(accountId);
  assert(
    failed.ownedCount === 2 && failed.money === 4_999_999,
    "failed purchase rolls back",
  );

  for (let owned = 2; owned < expectedPrices.length; owned++) {
    const price = expectedPrices[owned]!;
    await fund(accountId, price + 10);
    const before = await getAiHelpersStatus(accountId);
    assert(
      before.nextHelperCost === price,
      `displayed price for helper ${owned + 1}`,
    );
    const bought = await buyAiHelper(accountId);
    assert(bought.paid === price, `full price charged for helper ${owned + 1}`);
    assert(bought.balanceAfter === 10, `balance after helper ${owned + 1}`);
  }

  const final = await getAiHelpersStatus(accountId);
  assert(
    final.ownedCount === 10 && final.nextHelperCost === null,
    "ten helpers reach the cap",
  );
  assert(
    existingIds.every((id) => final.helpers.some((helper) => helper.id === id)),
    "existing helpers are preserved",
  );
  assert(
    final.helpers.find((helper) => helper.id === existingIds[1])
      ?.dataYieldLevel === 2,
    "existing helper upgrades are preserved",
  );
  let capped = false;
  try {
    await buyAiHelper(accountId);
  } catch (err) {
    capped = (err as { code?: string }).code === "HELPER_CAP";
  }
  assert(capped, "eleventh helper is refused");

  const ledger = await pool.query<{ amount: string }>(
    `SELECT amount::text FROM money_ledger
     WHERE account_id = $1 AND kind = 'ai_helper_buy'`,
    [accountId],
  );
  const amounts = ledger.rows
    .map((row) => Number(row.amount))
    .sort((a, b) => a - b);
  const expectedLedger = [
    -100_000,
    ...expectedPrices.slice(2).map((price) => -price),
  ].sort((a, b) => a - b);
  assert(
    JSON.stringify(amounts) === JSON.stringify(expectedLedger),
    "ledger records exact purchases without refunds",
  );
}

async function main() {
  assert(AI_HELPERS_PRICE === 1_000_000, "AIHelpers unlock 1000000");
  assert(STORE_CATALOG.aihelpers.price === 1_000_000, "Store catalog price");
  assert(STORE_CATALOG.aihelpers.free === false, "AIHelpers is paid");
  assert(aiHelperPurchaseCost(1) === 0, "first helper free");
  assert(helperPauseMs(0) === HELPER_PAUSE_START_MS, "pause starts at 4 hours");

  const accountId = await makeAccount("main");
  await fund(accountId, AI_HELPERS_PRICE + 8_000_000);

  const storeBefore = await getStoreStatus(accountId);
  const listing = storeBefore.catalog.find(
    (row) => row.listing.id === "aihelpers",
  );
  assert(listing, "AIHelpers listed in Store");
  assert(listing!.installed === false, "AIHelpers not preinstalled");
  assert(listing!.listing.price === 1_000_000, "Store listing price 1000000");

  let blocked = false;
  try {
    await buyAiHelper(accountId);
  } catch {
    blocked = true;
  }
  assert(blocked, "buy helper requires the app");

  await installStoreApp(accountId, "aihelpers");
  const bought = await buyAiHelper(accountId);
  assert(bought.paid === 0, "first helper is free");
  const helperId = bought.helper.id;
  assert(bought.helper.pauseLevel === 0, "pause starts at level 0");
  assert(bought.helper.pauseMs === HELPER_PAUSE_START_MS, "pause is 4 hours");
  assert(bought.helper.dataYieldLevel === 1, "Data Yield starts at 1");
  assert(
    bought.helper.nextPauseCost === 3_000_000,
    "first pause upgrade costs 3000000",
  );
  assert(
    helperPauseUpgradeCost(1) === 9_000_000,
    "second pause upgrade costs 9000000",
  );

  const second = await buyAiHelper(accountId);
  assert(second.paid === 1_000_000, "second helper costs 1000000");

  let hidden = false;
  try {
    await configureAiHelper(accountId, {
      helperId,
      hackType: "hidden_port" as never,
      targetKind: "npc",
      targetId: "duna-the-dog",
    });
  } catch {
    hidden = true;
  }
  assert(hidden, "Hidden Port is not an AIHelpers hack");

  const { rows: npcRows } = await pool.query<{ id: string }>(
    `SELECT id FROM world_targets WHERE kind = 'npc' ORDER BY id LIMIT 1`,
  );
  const npcId = npcRows[0]?.id;
  assert(npcId, "world person target exists");

  await configureAiHelper(accountId, {
    helperId,
    hackType: "steal_data",
    targetKind: "npc",
    targetId: npcId,
  });

  let noServer = false;
  try {
    await activateAiHelper(accountId, { helperId, durationDays: 1 });
  } catch (err) {
    noServer =
      err instanceof Error && err.message.toLowerCase().includes("server");
  }
  assert(noServer, "run needs a server");

  await pool.query(
    `UPDATE player_state
     SET has_server = TRUE, memory_level = 1, memory_cap = 1000,
         power_level = 8, speed_level = 8
     WHERE account_id = $1`,
    [accountId],
  );

  let noHackApp = false;
  try {
    await activateAiHelper(accountId, { helperId, durationDays: 1 });
  } catch {
    noHackApp = true;
  }
  assert(noHackApp, "steal run needs H4CK");

  await installStoreApp(accountId, "h4ck");
  const beforeRun = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const moneyBefore = Number(beforeRun.rows[0]?.money ?? 0);
  const started = await activateAiHelper(accountId, {
    helperId,
    durationDays: 1,
  });
  assert(started.paid === 100_000, "one day run costs 100000");
  assert(started.helper.status === "active", "helper is active");
  assert(
    moneyBefore - started.balanceAfter === 100_000,
    "prepaid run charged",
  );

  const status = await getAiHelpersStatus(accountId);
  const running = status.helpers.find((row) => row.id === helperId);
  assert(running?.activeJob, "first strike starts at once");
  assert(running!.activeJob!.helperId === helperId, "job belongs to helper");
  assert(running!.activeJob!.hackType === "steal_data", "helper steals");

  let upgradeBusy = false;
  try {
    await upgradeAiHelperDataYield(accountId, helperId);
  } catch {
    upgradeBusy = true;
  }
  assert(upgradeBusy, "upgrade only at rest");

  let retargetBusy = false;
  try {
    await configureAiHelper(accountId, {
      helperId,
      hackType: "spy",
      targetKind: "npc",
      targetId: npcId,
    });
  } catch {
    retargetBusy = true;
  }
  assert(retargetBusy, "target change only at rest");

  await pool.query(
    `UPDATE hack_jobs SET ends_at = now() - interval '1 second'
     WHERE helper_id = $1 AND status = 'running'`,
    [helperId],
  );
  await completeDueJobsForAttacker(accountId);
  await noteHelperJobFinished(helperId);
  const afterHit = await getAiHelpersStatus(accountId);
  const paused = afterHit.helpers.find((row) => row.id === helperId);
  assert(paused?.status === "active", "run continues after a strike");
  assert(paused?.activeJob == null, "helper waits after the attack ends");
  assert(paused?.nextAttackAt, "pause is scheduled");
  const waitMs =
    new Date(paused!.nextAttackAt!).getTime() - Date.now();
  assert(waitMs > 3.5 * 60 * 60 * 1000, "full 4 hour pause starts after the end");
  assert(waitMs <= HELPER_PAUSE_START_MS + 5_000, "pause is not longer than 4 hours");

  await pool.query(
    `UPDATE ai_helpers SET next_attack_at = now() - interval '1 second'
     WHERE id = $1`,
    [helperId],
  );
  await pool.query(
    `UPDATE ai_helpers SET target_id = 'missing-target' WHERE id = $1`,
    [helperId],
  );
  await tickAiHelpers();
  const skipped = await getAiHelpersStatus(accountId);
  const skipRow = skipped.helpers.find((row) => row.id === helperId);
  assert(skipRow?.activeJob == null, "unhittable target skips the strike");
  assert(skipRow?.lastSkipReason, "skip reason is stored");
  const skipWait =
    new Date(skipRow!.nextAttackAt!).getTime() - Date.now();
  assert(skipWait > 3.5 * 60 * 60 * 1000, "skip retries after the full pause");

  const moneyAfterSkip = Number(
    (
      await pool.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [accountId],
      )
    ).rows[0]?.money ?? 0,
  );
  await stopAiHelper(accountId, helperId);
  const stopped = await getAiHelpersStatus(accountId);
  const idle = stopped.helpers.find((row) => row.id === helperId);
  assert(idle?.status === "idle", "stop returns helper to idle");
  const moneyAfterStop = Number(
    (
      await pool.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [accountId],
      )
    ).rows[0]?.money ?? 0,
  );
  assert(moneyAfterStop === moneyAfterSkip, "stop does not refund");

  await upgradeAiHelperDataYield(accountId, helperId);
  const pauseUpgrade = await upgradeAiHelperPause(accountId, helperId);
  assert(pauseUpgrade.paid === 3_000_000, "first pause upgrade paid 3000000");
  const upgraded = await getAiHelpersStatus(accountId);
  const up = upgraded.helpers.find((row) => row.id === helperId);
  assert(up?.dataYieldLevel === 2, "Data Yield upgrade at rest");
  assert(up?.pauseLevel === 1, "pause upgrade at rest");
  assert(up?.pauseMs === helperPauseMs(1), "pause becomes 3.5 hours");
  assert(up?.nextPauseCost === 9_000_000, "next pause upgrade costs 9000000");

  let hiddenStart = false;
  try {
    await startHack(accountId, {
      hackType: "hidden_port",
      targetId: npcId,
      targetKind: "npc",
      helperId,
    });
  } catch {
    hiddenStart = true;
  }
  assert(hiddenStart, "startHack refuses Hidden Port for helpers");

  await testPurchasePrices();

  console.log("ai-helpers smoke ok");
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
