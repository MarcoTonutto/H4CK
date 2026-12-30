/**
 * Local smoke for AI Agents: unlock, free 1st + ×10 ladder, prepaid run, parallel job.
 */
import "dotenv/config";
import {
  AI_AGENT_HEAT_SCALE,
  AI_AGENT_MAX_OWNED,
  AI_AGENTS_PRICE,
  BIG_BLACK_MARKET_PRICE,
  CRAWLER_DATA_YIELD_START_LEVEL,
  ENTREPENIOUR_PRICE,
  aiAgentNextPurchaseCost,
  aiAgentPurchaseCost,
  aiAgentRunCost,
  crawlerDataYieldUpgradeCost,
  crawlerStealQtyMaxForLevel,
  crawlerStealQtyMinForLevel,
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
  upgradeAiAgentDataYield,
} from "../economy/aiAgents.js";
import {
  collectAiAgentTargetPool,
  pickWorldTarget,
} from "../economy/aiAgentsTargets.js";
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
    bought.agent.dataYieldLevel === CRAWLER_DATA_YIELD_START_LEVEL,
    "new crawler starts at Data Yield level 1",
  );
  assert(
    bought.agent.stealQtyMin === crawlerStealQtyMinForLevel(1) &&
      bought.agent.stealQtyMax === crawlerStealQtyMaxForLevel(1),
    "level 1 steal qty is 14 to 27",
  );
  assert(
    bought.agent.notificationsEnabled === false,
    "agent notifications off by default",
  );

  // Upgrade does not need a server. Half of Data Yield 1 to 2 list price, then round.
  await pool.query(
    `UPDATE player_state SET has_server = FALSE, loot_level = 0 WHERE account_id = $1`,
    [accountId],
  );
  status = await getAiAgentsStatus(accountId);
  assert(status.hasServer === false, "status reports no server");
  const upgradeCost = crawlerDataYieldUpgradeCost(1);
  assert(upgradeCost === 9_000, `crawler 1 to 2 costs ${upgradeCost}`);
  await fund(accountId, upgradeCost! + 5_000);
  let blockedNoServer = false;
  try {
    await activateAiAgent(accountId, {
      agentId: bought.agent.id,
      durationDays: 1,
    });
  } catch (err) {
    blockedNoServer =
      err instanceof Error &&
      err.message.includes("Buy a server in ServerHub");
  }
  assert(blockedNoServer, "crawler run refused without a server");
  const afterBlocked = await getAiAgentsStatus(accountId);
  assert(
    afterBlocked.agents[0]?.status === "idle",
    "crawler stays idle when activate is refused",
  );
  assert(
    afterBlocked.money === upgradeCost! + 5_000,
    "refused activate without a server does not charge the run",
  );
  const easyWithoutServer = await pickWorldTarget(
    accountId,
    "easy",
    "steal_data",
  );
  assert(
    easyWithoutServer == null,
    "easy crawler pick without a server does not fall back to a harder target",
  );
  const upgraded = await upgradeAiAgentDataYield(accountId, bought.agent.id);
  assert(upgraded.paid === 9_000, `upgrade paid ${upgraded.paid}`);
  assert(upgraded.agent.dataYieldLevel === 2, "crawler upgraded to level 2");
  await pool.query(
    `UPDATE ai_agents SET data_yield_level = 1 WHERE id = $1`,
    [bought.agent.id],
  );

  // Accountant applies to crawler Data Yield like ServerHub Data Yield.
  await pool.query(
    `UPDATE player_state SET active_job_id = 'accountant' WHERE account_id = $1`,
    [accountId],
  );
  const accountantPrice = Math.floor(9_000 * 0.97);
  await fund(accountId, accountantPrice);
  const accountantUpgrade = await upgradeAiAgentDataYield(
    accountId,
    bought.agent.id,
  );
  assert(
    accountantUpgrade.paid === accountantPrice,
    `Accountant upgrade paid ${accountantUpgrade.paid}`,
  );
  await pool.query(
    `UPDATE player_state SET active_job_id = NULL WHERE account_id = $1`,
    [accountId],
  );
  await pool.query(
    `UPDATE ai_agents SET data_yield_level = 1 WHERE id = $1`,
    [bought.agent.id],
  );

  status = await getAiAgentsStatus(accountId);
  assert(status.ownedCount === 1, "owned 1");
  assert(status.nextAgentCost === 100_000, "next 100k");

  // Manual hack + crawler hack in parallel. Easy Steal needs a server so
  // some targets sit at or above 80% success.
  await pool.query(
    `UPDATE player_state
     SET has_server = TRUE, memory_level = 1, memory_cap = 1000
     WHERE account_id = $1`,
    [accountId],
  );
  status = await getAiAgentsStatus(accountId);
  assert(status.hasServer === true, "status reports server");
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
  assert(
    (agent.activeJob?.successChance ?? 0) >= 0.8,
    "crawler steal is on the easy band",
  );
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

  // Crawlers always steal on the easy band, even if the client sends Scam.
  const stealAgent = status.agents[1]!;
  await pool.query(`DELETE FROM data_packets WHERE owner_account_id = $1`, [
    accountId,
  ]);
  await pool.query(
    `UPDATE player_state SET memory_used = 0, memory_cap = 1000, has_server = TRUE,
            loot_level = 20
     WHERE account_id = $1`,
    [accountId],
  );
  await fund(accountId, 100_000);
  const forcedSteal = await activateAiAgent(accountId, {
    agentId: stealAgent.id,
    action: "scam",
    riskBand: "hard",
    durationDays: 1,
  });
  assert(forcedSteal.agent.status === "active", "forced steal run active");
  assert(forcedSteal.agent.action === "steal", "crawler run action is steal");
  assert(forcedSteal.agent.riskBand === "easy", "crawler run band is easy");
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const runningSteal = status.agents.find((a) => a.id === stealAgent.id)!;
  assert(
    runningSteal.activeJob?.hackType === "steal_data",
    "crawler starts Steal even when Scam was requested",
  );
  const stealJobId = runningSteal.activeJob!.id;
  await pool.query(
    `UPDATE hack_jobs
     SET ends_at = now() - interval '1 second', success_chance = 1
     WHERE id = $1`,
    [stealJobId],
  );
  await completeDueJobsForAttacker(accountId);
  const { rows: lootRows } = await pool.query<{ qty: number }>(
    `SELECT COALESCE((result_json->>'qty')::int, 0) AS qty
     FROM hack_jobs WHERE id = $1`,
    [stealJobId],
  );
  const stolenQty = Number(lootRows[0]?.qty ?? 0);
  assert(
    stolenQty >= crawlerStealQtyMinForLevel(1) &&
      stolenQty <= crawlerStealQtyMaxForLevel(1),
    `crawler loot ${stolenQty} uses crawler level 1, not server Data Yield 20`,
  );
  await stopAiAgent(accountId, stealAgent.id);

  // In-progress Scam finishes as Scam; the next job is easy Steal.
  await pool.query(`DELETE FROM data_packets WHERE owner_account_id = $1`, [
    accountId,
  ]);
  await pool.query(
    `UPDATE player_state SET memory_used = 0, memory_cap = 1000 WHERE account_id = $1`,
    [accountId],
  );
  await fund(accountId, 100_000);
  await activateAiAgent(accountId, {
    agentId: stealAgent.id,
    durationDays: 1,
  });
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const beforeLegacy = status.agents.find((a) => a.id === stealAgent.id)!;
  assert(beforeLegacy.activeJob != null, "legacy run has a job to finish");
  await pool.query(
    `UPDATE hack_jobs
     SET hack_type = 'scam',
         ends_at = now() + interval '1 hour'
     WHERE id = $1`,
    [beforeLegacy.activeJob!.id],
  );
  await pool.query(
    `UPDATE ai_agents
     SET action = 'scam', risk_band = 'hard'
     WHERE id = $1`,
    [stealAgent.id],
  );
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const stillScam = status.agents.find((a) => a.id === stealAgent.id)!;
  assert(
    stillScam.activeJob?.hackType === "scam",
    "in-progress Scam is left to finish",
  );
  await pool.query(
    `UPDATE hack_jobs
     SET ends_at = now() - interval '1 second', success_chance = 0
     WHERE id = $1`,
    [stillScam.activeJob!.id],
  );
  await completeDueJobsForAttacker(accountId);
  await tickAiAgents();
  status = await getAiAgentsStatus(accountId);
  const afterLegacy = status.agents.find((a) => a.id === stealAgent.id)!;
  assert(afterLegacy.action === "steal", "after the old job the run is Steal");
  assert(afterLegacy.riskBand === "easy", "after the old job the band is easy");
  assert(
    afterLegacy.activeJob?.hackType === "steal_data",
    "next job after in-progress Scam is Steal",
  );
  await stopAiAgent(accountId, stealAgent.id);

  // Player + player-company targeting (flat uniform pool; newbie skipped; no self).
  const stamp = `${Date.now()}`.slice(-6);
  const softVictim = await makeAccount(`soft-${stamp}`);
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [softVictim, `AiSoft${stamp}`],
  );
  // Exit newbie via a ServerHub level (same as manual shield exit).
  await pool.query(
    `UPDATE player_state
     SET has_server = FALSE, power_level = 5, security_level = 0, memory_used = 0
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
  const disinfoIgnored = await activateAiAgent(accountId, {
    agentId: endAgent.id,
    action: "disinfo",
    durationDays: 1,
  });
  assert(
    disinfoIgnored.agent.action === "steal" &&
      disinfoIgnored.agent.riskBand === "easy",
    "Disinformation request still starts easy Steal",
  );
  await stopAiAgent(accountId, endAgent.id);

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
