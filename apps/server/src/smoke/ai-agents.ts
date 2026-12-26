/**
 * Local smoke for AI Agents: unlock, free 1st + ×10 ladder, prepaid run, parallel job.
 */
import "dotenv/config";
import {
  AI_AGENT_HEAT_SCALE,
  AI_AGENT_MAX_OWNED,
  AI_AGENTS_PRICE,
  BIG_BLACK_MARKET_PRICE,
  ENTREPENIOUR_PRICE,
  aiAgentNextPurchaseCost,
  aiAgentPurchaseCost,
  aiAgentRunCost,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  activateAiAgent,
  buyAiAgent,
  getAiAgentsStatus,
  setAiAgentNotifications,
  stopAiAgent,
  tickAiAgents,
} from "../economy/aiAgents.js";
import {
  collectAiAgentTargetPool,
  pickWorldTarget,
} from "../economy/aiAgentsTargets.js";
import { sumUsableScamQtyOnSubject } from "../h4ck/packets.js";
import { foundCompany } from "../economy/entrepeniour.js";
import { installStoreApp } from "../economy/store.js";
import {
  completeDueJobsForAttacker,
  forceCompleteJob,
  getH4ckStatus,
  startHack,
} from "../h4ck/service.js";
import { listNotifications } from "../notifications/service.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function finishRunningAgentJob(
  accountId: string,
  agentId: string,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id::text AS id FROM hack_jobs
     WHERE attacker_id = $1 AND agent_id = $2 AND status = 'running'`,
    [accountId, agentId],
  );
  const jobId = rows[0]?.id;
  assert(jobId, "agent has a running job to finish");
  await pool.query(
    `UPDATE hack_jobs SET ends_at = now() - interval '1 second' WHERE id = $1`,
    [jobId],
  );
  await completeDueJobsForAttacker(accountId);
  return jobId;
}

async function hackCompleteLogged(
  accountId: string,
  jobId: string,
): Promise<boolean> {
  const listed = await listNotifications(accountId, 40, "alerts");
  return listed.notifications.some(
    (n) => n.kind === "hack_complete" && n.meta?.jobId === jobId,
  );
}

async function ensureAgentRunning(
  accountId: string,
  agentId: string,
): Promise<void> {
  const status = await getAiAgentsStatus(accountId);
  const agent = status.agents.find((a) => a.id === agentId);
  assert(agent, "agent still owned");
  if (agent.status !== "active") {
    await fund(accountId, 10_000);
    await activateAiAgent(accountId, {
      agentId,
      action: "steal",
      riskBand: "easy",
      durationDays: 1,
    });
  }
  await tickAiAgents();
  const after = await getAiAgentsStatus(accountId);
  const running = after.agents.find((a) => a.id === agentId);
  assert(running?.activeJob != null, "agent running after settle");
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-ai-${tag}-${stamp}@example.com`;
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

async function main() {
  assert(AI_AGENTS_PRICE === 10_000, "AI Agents unlock 10k");
  assert(BIG_BLACK_MARKET_PRICE === 800, "BigBlackMarket unlock 800");
  assert(AI_AGENT_MAX_OWNED === 10, "roster max 10");
  assert(aiAgentPurchaseCost(1) === 0, "1st agent free");
  assert(aiAgentPurchaseCost(2) === 100_000, "2nd agent 100k");
  assert(aiAgentPurchaseCost(3) === 300_000, "3rd agent 300k");
  assert(aiAgentPurchaseCost(4) === 900_000, "4th agent 900k");
  assert(aiAgentPurchaseCost(5) === 2_700_000, "5th agent 2.7M");
  assert(
    aiAgentPurchaseCost(AI_AGENT_MAX_OWNED) === 656_000_000,
    "max-slot cost",
  );
  let capped = false;
  try {
    aiAgentPurchaseCost(AI_AGENT_MAX_OWNED + 1);
  } catch {
    capped = true;
  }
  assert(capped, "slot past max throws");
  assert(aiAgentNextPurchaseCost(0) === 0, "next from 0 = free");
  assert(aiAgentNextPurchaseCost(1) === 100_000, "next from 1 = 100k");
  assert(
    aiAgentNextPurchaseCost(AI_AGENT_MAX_OWNED) === null,
    "next past max = null",
  );
  assert(aiAgentRunCost(1) === 1_000, "run day1 = 1k");
  assert(aiAgentRunCost(30) === 30_000, "run day30 = 30k");
  assert(AI_AGENT_HEAT_SCALE === 1, "agent heat same as manual");

  const accountId = await makeAccount("main");
  await fund(accountId, 1000);
  await installStoreApp(accountId, "h4ck");
  await installStoreApp(accountId, "moneybank");

  // Unlock AI Agents
  await fund(accountId, AI_AGENTS_PRICE);
  const unlock = await installStoreApp(accountId, "aiagents");
  assert(unlock.paid === AI_AGENTS_PRICE, `unlock paid ${unlock.paid}`);

  let status = await getAiAgentsStatus(accountId);
  assert(status.installed === true, "installed");
  assert(status.ownedCount === 0, "no agents yet");
  assert(status.nextAgentCost === 0, "next cost free");
  assert(status.maxAgents === AI_AGENT_MAX_OWNED, "hard roster cap 10");
  assert(
    !("yieldDecay" in status.constants),
    "yield decay removed — every agent full steal qty",
  );
  assert(status.constants.costRadix === 3, "cost radix 3");
  assert(status.constants.runCostDay1 === 1_000, "API runCostDay1 1k");
  assert(status.constants.purchaseCosts[0] === 0, "preview slot1 free");
  assert(status.constants.purchaseCosts[1] === 100_000, "preview slot2 100k");
  assert(
    status.constants.purchaseCosts.length === AI_AGENT_MAX_OWNED,
    "preview costs length = max",
  );

  // First agent free (no funds needed beyond unlock)
  await fund(accountId, 0);
  const bought = await buyAiAgent(accountId);
  assert(bought.paid === 0, `buy paid ${bought.paid}`);
  assert(bought.agent.slotIndex === 1, "slot 1");
  assert(bought.agent.status === "idle", "idle after buy");
  assert(
    bought.agent.notificationsEnabled === false,
    "agent notifications off by default",
  );

  status = await getAiAgentsStatus(accountId);
  assert(status.ownedCount === 1, "owned 1");
  assert(status.nextAgentCost === 100_000, "next 100k");

  // Manual hack + agent hack in parallel
  await fund(accountId, 100_000);
  const activated = await activateAiAgent(accountId, {
    agentId: bought.agent.id,
    action: "steal",
    riskBand: "easy",
    durationDays: 1,
  });
  assert(activated.paid === 1_000, `prepaid ${activated.paid}`);
  assert(activated.agent.status === "active", "active after activate");

  // Ensure agent has a job (activate dispatches; tick as backup)
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const agent = status.agents[0]!;
  assert(agent.status === "active", "still active");
  assert(agent.activeJob != null, "agent has running job");
  assert(agent.runLootEvents === 0, "no loot yet at run start");

  // Manual job should still be allowed
  const manual = await startHack(accountId, {
    hackType: "steal_data",
    targetId: "npc-parking-meter",
    targetKind: "npc",
  });
  assert(manual.agentId == null || manual.agentId === undefined, "manual job");

  const h4ck = await getH4ckStatus(accountId);
  assert(h4ck.activeJob?.id === manual.id, "H4CK shows manual job only");

  // Force-complete manual only (agent job still running)
  await forceCompleteJob(accountId, "succeeded");
  const afterManual = await listNotifications(accountId, 40, "alerts");
  assert(
    afterManual.notifications.some(
      (n) => n.kind === "hack_complete" && n.meta?.jobId === manual.id,
    ),
    "manual hack still notifies",
  );

  const silentJobId = await finishRunningAgentJob(accountId, bought.agent.id);
  assert(
    !(await hackCompleteLogged(accountId, silentJobId)),
    "agent hack silent by default",
  );

  const enabled = await setAiAgentNotifications(
    accountId,
    bought.agent.id,
    true,
  );
  assert(enabled.agent.notificationsEnabled === true, "toggle on");
  await ensureAgentRunning(accountId, bought.agent.id);
  const notifiedJobId = await finishRunningAgentJob(accountId, bought.agent.id);
  assert(
    await hackCompleteLogged(accountId, notifiedJobId),
    "agent hack notifies when enabled",
  );

  const disabled = await setAiAgentNotifications(
    accountId,
    bought.agent.id,
    false,
  );
  assert(disabled.agent.notificationsEnabled === false, "toggle off");
  await ensureAgentRunning(accountId, bought.agent.id);
  const silentAgainId = await finishRunningAgentJob(
    accountId,
    bought.agent.id,
  );
  assert(
    !(await hackCompleteLogged(accountId, silentAgainId)),
    "agent hack silent after toggle off",
  );
  await ensureAgentRunning(accountId, bought.agent.id);

  // Synthetic succeeded loot row → runLootEvents drives per-agent viz density.
  // completed_at must be >= run_started_at (use now(), not now()-N).
  await pool.query(
    `INSERT INTO hack_jobs (
       attacker_id, hack_type, target_kind, target_id, target_label,
       status, started_at, ends_at, completed_at, success_chance,
       result_json, agent_id, heat_scale
     ) VALUES (
       $1, 'steal_data', 'npc', 'npc-parking-meter', 'Parking Meter',
       'succeeded', now() - interval '2 seconds', now() - interval '1 second',
       now(), 0.9,
       '{"ok":true,"packetId":"smoke","qty":12}'::jsonb, $2, 0.5
     )`,
    [accountId, bought.agent.id],
  );
  status = await getAiAgentsStatus(accountId);
  assert(status.agents[0]!.runLootEvents >= 1, "runLootEvents counts steal loot");
  assert(
    status.agents[0]!.history.some((h) => h.ok && h.action === "steal"),
    "history includes steal success",
  );

  // Failed objective also lands in history (red path); newest after steal success
  await pool.query(
    `INSERT INTO hack_jobs (
       attacker_id, hack_type, target_kind, target_id, target_label,
       status, started_at, ends_at, completed_at, success_chance,
       result_json, agent_id, heat_scale
     ) VALUES (
       $1, 'scam', 'npc', 'npc-parking-meter', 'Parking Meter',
       'failed', now() - interval '1 second', now(),
       now() + interval '1 second', 0.4,
       '{"ok":false,"heatBump":1}'::jsonb, $2, 0.5
     )`,
    [accountId, bought.agent.id],
  );
  status = await getAiAgentsStatus(accountId);
  const hist = status.agents[0]!.history;
  assert(hist.length >= 2, "history has success + fail");
  assert(hist[0]!.ok === false && hist[0]!.action === "scam", "newest is fail scam");
  assert(hist.every((h) => h.outcome != null), "outcomes present");

  await stopAiAgent(accountId, bought.agent.id);
  status = await getAiAgentsStatus(accountId);
  assert(status.agents[0]!.status === "idle", "stopped to idle");
  assert(status.agents[0]!.runLootEvents === 0, "loot resets when idle");
  assert(
    status.agents[0]!.history.length >= 2,
    "history persists after stop",
  );

  // Buy agents 2..5 (100k × 3^(n-2))
  await fund(accountId, 200_000_000);
  for (let i = 2; i <= 5; i += 1) {
    const b = await buyAiAgent(accountId);
    assert(b.agent.slotIndex === i, `slot ${i}`);
    assert(b.paid === aiAgentPurchaseCost(i), `cost slot ${i}`);
  }
  status = await getAiAgentsStatus(accountId);
  assert(status.ownedCount === 5, "owned 5");
  await setAiAgentNotifications(accountId, status.agents[0]!.id, true);
  status = await getAiAgentsStatus(accountId);
  assert(
    status.agents[0]!.notificationsEnabled === true,
    "first agent notifications on",
  );
  assert(
    status.agents[1]!.notificationsEnabled === false,
    "second agent stays off",
  );
  await setAiAgentNotifications(accountId, status.agents[0]!.id, false);
  assert(
    status.nextAgentCost === aiAgentPurchaseCost(6),
    "next cost matches slot 6",
  );
  assert(status.maxAgents === AI_AGENT_MAX_OWNED, "cap still 10 after 5");

  // 6th still allowed under the hard cap of 10
  await fund(accountId, aiAgentPurchaseCost(6));
  const sixth = await buyAiAgent(accountId);
  assert(sixth.agent.slotIndex === 6, "slot 6 ok");
  assert(sixth.paid === aiAgentPurchaseCost(6), "6th matches shared cost");

  // Slots 7..10 fill the roster at documented prices.
  for (let i = 7; i <= AI_AGENT_MAX_OWNED; i += 1) {
    const cost = aiAgentPurchaseCost(i);
    assert(Number.isSafeInteger(cost), `slot ${i} cost safe integer`);
    await fund(accountId, cost);
    const b = await buyAiAgent(accountId);
    assert(b.agent.slotIndex === i, `slot ${i}`);
    assert(b.paid === cost, `cost slot ${i}`);
  }
  status = await getAiAgentsStatus(accountId);
  assert(
    status.ownedCount === AI_AGENT_MAX_OWNED,
    `owned ${AI_AGENT_MAX_OWNED}`,
  );
  assert(status.nextAgentCost === null, "next past max = null");
  assert(status.maxAgents === AI_AGENT_MAX_OWNED, "hard roster cap at 10");

  // 11th agent must be refused with AGENT_CAP
  let eleventhRejected = false;
  let eleventhCode: string | undefined;
  try {
    await buyAiAgent(accountId);
  } catch (err) {
    eleventhRejected = true;
    eleventhCode = (err as { code?: string }).code;
  }
  assert(eleventhRejected, "11th agent rejected");
  assert(eleventhCode === "AGENT_CAP", "11th reject code AGENT_CAP");

  // Scam with free usable data: start Scam on that subject, do not Steal.
  const scamAgent = status.agents[1]!;
  await pool.query(`DELETE FROM data_packets WHERE owner_account_id = $1`, [
    accountId,
  ]);
  await pool.query(
    `UPDATE player_state SET memory_used = 0, memory_cap = 1000, has_server = TRUE
     WHERE account_id = $1`,
    [accountId],
  );
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 12, 'steal', TRUE, TRUE)`,
    [accountId],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = 12 WHERE account_id = $1`,
    [accountId],
  );
  await fund(accountId, 100_000);
  const scamWithData = await activateAiAgent(accountId, {
    agentId: scamAgent.id,
    action: "scam",
    riskBand: "easy",
    durationDays: 1,
  });
  assert(scamWithData.agent.status === "active", "scam with data run active");
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const runningWithData = status.agents.find((a) => a.id === scamAgent.id)!;
  assert(
    runningWithData.activeJob?.hackType === "scam",
    "scam with free data starts Scam, not Steal",
  );
  assert(
    runningWithData.activeJob?.targetId === "npc-duna-the-dog",
    "scam with free data uses the subject that holds that data",
  );
  const scamJobId = runningWithData.activeJob!.id;
  await pool.query(
    `UPDATE hack_jobs
     SET ends_at = now() - interval '1 second', success_chance = 1
     WHERE id = $1`,
    [scamJobId],
  );
  await completeDueJobsForAttacker(accountId);
  assert(
    (await sumUsableScamQtyOnSubject(accountId, "npc", "npc-duna-the-dog")) ===
      0,
    "successful agent Scam consumes the reserved free data",
  );
  await stopAiAgent(accountId, scamAgent.id);

  // Listed data is not free: Scam must not start on that subject.
  await pool.query(`DELETE FROM data_packets WHERE owner_account_id = $1`, [
    accountId,
  ]);
  const { rows: listedRows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 8, 'steal', TRUE, TRUE)
     RETURNING id::text AS id`,
    [accountId],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = 8 WHERE account_id = $1`,
    [accountId],
  );
  await pool.query(
    `INSERT INTO market_listings (
       seller_account_id, packet_id, subject_kind, subject_id, subject_label,
       data_qty, price, status, expires_at
     ) VALUES (
       $1, $2, 'npc', 'npc-duna-the-dog', 'DunaTheDog',
       8, 800, 'active', now() + interval '7 days'
     )`,
    [accountId, listedRows[0]!.id],
  );
  await fund(accountId, 100_000);
  await activateAiAgent(accountId, {
    agentId: scamAgent.id,
    action: "scam",
    riskBand: "easy",
    durationDays: 1,
  });
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const listedRun = status.agents.find((a) => a.id === scamAgent.id)!;
  assert(
    listedRun.activeJob?.hackType === "steal_data",
    "listed-only data does not start Scam",
  );
  await stopAiAgent(accountId, scamAgent.id);
  await pool.query(`DELETE FROM market_listings WHERE seller_account_id = $1`, [
    accountId,
  ]);

  // Locked data is not free: Scam must not start on that subject.
  await pool.query(`DELETE FROM data_packets WHERE owner_account_id = $1`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 8, 'steal', TRUE, TRUE)`,
    [accountId],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = 8 WHERE account_id = $1`,
    [accountId],
  );
  await pool.query(
    `INSERT INTO inventory_item_locks (account_id, item_kind, item_key)
     VALUES ($1, 'data', 'npc:npc-duna-the-dog')
     ON CONFLICT DO NOTHING`,
    [accountId],
  );
  await fund(accountId, 100_000);
  await activateAiAgent(accountId, {
    agentId: scamAgent.id,
    action: "scam",
    riskBand: "easy",
    durationDays: 1,
  });
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const lockedRun = status.agents.find((a) => a.id === scamAgent.id)!;
  assert(
    lockedRun.activeJob?.hackType === "steal_data",
    "locked data does not start Scam",
  );
  await stopAiAgent(accountId, scamAgent.id);
  await pool.query(
    `DELETE FROM inventory_item_locks
     WHERE account_id = $1 AND item_kind = 'data' AND item_key = 'npc:npc-duna-the-dog'`,
    [accountId],
  );
  assert(
    (await sumUsableScamQtyOnSubject(accountId, "npc", "npc-duna-the-dog")) ===
      8,
    "unlocked data is free again for scam",
  );
  await fund(accountId, 100_000);
  await activateAiAgent(accountId, {
    agentId: scamAgent.id,
    action: "scam",
    riskBand: "easy",
    durationDays: 1,
  });
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const unlockedRun = status.agents.find((a) => a.id === scamAgent.id)!;
  assert(
    unlockedRun.activeJob?.hackType === "scam",
    "after unlock the agent starts Scam on the free data",
  );
  assert(
    unlockedRun.activeJob?.targetId === "npc-duna-the-dog",
    "after unlock Scam uses the previously locked subject",
  );
  await stopAiAgent(accountId, scamAgent.id);

  // Scam-without-data path: activate scam → steal same risk target, then scam
  // Wipe packets so scam has no intel
  await pool.query(`DELETE FROM data_packets WHERE owner_account_id = $1`, [
    accountId,
  ]);
  await pool.query(
    `UPDATE player_state SET memory_used = 0, memory_cap = 1000, has_server = TRUE
     WHERE account_id = $1`,
    [accountId],
  );
  await fund(accountId, 100_000);
  const scamRun = await activateAiAgent(accountId, {
    agentId: scamAgent.id,
    action: "scam",
    riskBand: "mid",
    durationDays: 1,
  });
  assert(scamRun.agent.status === "active", "scam run active");
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const runningScam = status.agents.find((a) => a.id === scamAgent.id)!;
  assert(
    runningScam.activeJob?.hackType === "steal_data" ||
      runningScam.pendingScamTargetLabel != null,
    "scam without data steals same risk target first",
  );

  // Player + player-company targeting (flat uniform pool; newbie skipped; no self).
  const stamp = `${Date.now()}`.slice(-6);
  const softVictim = await makeAccount(`soft-${stamp}`);
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [softVictim, `AiSoft${stamp}`],
  );
  // Exit newbie via CPU level (same as manual shield exit).
  await pool.query(
    `UPDATE player_state
     SET has_server = FALSE, power_level = 2, security_level = 0, memory_used = 0
     WHERE account_id = $1`,
    [softVictim],
  );

  const newbieVictim = await makeAccount(`newb-${stamp}`);
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [newbieVictim, `AiNewb${stamp}`],
  );
  await pool.query(
    `UPDATE player_state
     SET has_server = FALSE, power_level = 0, security_level = 0, memory_used = 0
     WHERE account_id = $1`,
    [newbieVictim],
  );

  // Strong attacker so soft victim lands in easy band.
  await pool.query(
    `UPDATE player_state
     SET has_server = TRUE, power_level = 12, speed_level = 12, security_level = 5
     WHERE account_id = $1`,
    [accountId],
  );

  await fund(accountId, ENTREPENIOUR_PRICE + 50_000);
  await installStoreApp(accountId, "entrepeniour");
  const ownCompany = await foundCompany(accountId, {
    name: `AiOwnCo${stamp}`,
    nationId: "domo",
    sectorId: "software",
  });

  const otherOwner = await makeAccount(`co-owner-${stamp}`);
  await fund(otherOwner, ENTREPENIOUR_PRICE + 50_000);
  await installStoreApp(otherOwner, "entrepeniour");
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')
     ON CONFLICT (account_id) DO NOTHING`,
    [otherOwner, `AiCoOwn${stamp}`],
  );
  const otherCompany = await foundCompany(otherOwner, {
    name: `AiOtherCo${stamp}`,
    nationId: "domo",
    sectorId: "software",
  });

  const easyPool = await collectAiAgentTargetPool(
    accountId,
    "easy",
    "steal_data",
  );
  assert(
    easyPool.eligible.some((t) => t.kind === "player" && t.id === softVictim),
    "soft player is eligible in easy pool",
  );
  assert(
    !easyPool.eligible.some((t) => t.id === newbieVictim),
    "newbie player excluded from pool",
  );
  assert(
    !easyPool.eligible.some((t) => t.id === accountId),
    "agent owner excluded from pool",
  );
  assert(
    !easyPool.eligible.some((t) => t.id === ownCompany.id),
    "own company excluded from pool",
  );

  const companyInAnyBand = async (): Promise<boolean> => {
    for (const risk of ["easy", "mid", "hard"] as const) {
      const pool = await collectAiAgentTargetPool(
        accountId,
        risk,
        "steal_data",
        "company",
      );
      if (pool.eligible.some((t) => t.id === otherCompany.id)) return true;
    }
    return false;
  };
  assert(
    await companyInAnyBand(),
    "other player company eligible in some risk band",
  );

  const pickedPlayer = await pickWorldTarget(
    accountId,
    "easy",
    "steal_data",
    "player",
  );
  assert(pickedPlayer?.kind === "player", "preferKind player returns player");
  assert(pickedPlayer?.id !== newbieVictim, "pick never returns newbie");
  assert(pickedPlayer?.id !== accountId, "pick never returns self");

  console.log(
    JSON.stringify(
      {
        ok: true,
        unlock: AI_AGENTS_PRICE,
        bbm: BIG_BLACK_MARKET_PRICE,
        heatScale: AI_AGENT_HEAT_SCALE,
        owned: status.ownedCount,
        maxAgents: AI_AGENT_MAX_OWNED,
        firstFree: true,
        costRadix: 3,
        playerTargets: true,
        sampling: "flat-uniform-eligible",
      },
      null,
      2,
    ),
  );
  const endStatus = await getAiAgentsStatus(accountId);
  const endAgent = endStatus.agents[0];
  assert(endAgent, "agent owned at end");
  if (endAgent.status === "active") {
    await stopAiAgent(accountId, endAgent.id);
  }
  await fund(accountId, 10_000);
  let disinfoRefused = false;
  try {
    await activateAiAgent(accountId, {
      agentId: endAgent.id,
      action: "disinfo",
      durationDays: 1,
      nationId: "golia",
      sectorId: "defense",
      direction: "up",
    });
  } catch (err) {
    disinfoRefused =
      err instanceof Error &&
      err.message.includes("no longer start Disinformation");
  }
  assert(disinfoRefused, "AI Agents refuse Disinformation");

  console.log("SMOKE OK: ai-agents");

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
