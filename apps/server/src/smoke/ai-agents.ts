/**
 * Local smoke for AI Agents: unlock, free 1st + ×10 ladder, prepaid run, parallel job.
 */
import "dotenv/config";
import {
  AI_AGENT_HEAT_SCALE,
  AI_AGENT_MAX_OWNED,
  AI_AGENTS_PRICE,
  BIG_BLACK_MARKET_PRICE,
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
  stopAiAgent,
  tickAiAgents,
} from "../economy/aiAgents.js";
import { installStoreApp } from "../economy/store.js";
import { forceCompleteJob, getH4ckStatus, startHack } from "../h4ck/service.js";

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
  return accountId;
}

async function main() {
  assert(AI_AGENTS_PRICE === 15_000, "AI Agents unlock 15k");
  assert(BIG_BLACK_MARKET_PRICE === 100_000, "BigBlackMarket unlock 100k");
  assert(AI_AGENT_MAX_OWNED === 10, "roster max 10");
  assert(aiAgentPurchaseCost(1) === 0, "1st agent free");
  assert(aiAgentPurchaseCost(2) === 100_000, "2nd agent 100k");
  assert(aiAgentPurchaseCost(3) === 1_000_000, "3rd agent 1M");
  assert(aiAgentPurchaseCost(4) === 10_000_000, "4th agent 10M");
  assert(aiAgentPurchaseCost(5) === 100_000_000, "5th agent 100M");
  assert(
    aiAgentPurchaseCost(AI_AGENT_MAX_OWNED) ===
      100_000 * 10 ** (AI_AGENT_MAX_OWNED - 2),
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
  assert(status.constants.costRadix === 10, "cost radix 10");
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

  // Buy agents 2..5 (100k, 1M, 10M, 100M)
  await fund(accountId, 200_000_000);
  for (let i = 2; i <= 5; i += 1) {
    const b = await buyAiAgent(accountId);
    assert(b.agent.slotIndex === i, `slot ${i}`);
    assert(b.paid === aiAgentPurchaseCost(i), `cost slot ${i}`);
  }
  status = await getAiAgentsStatus(accountId);
  assert(status.ownedCount === 5, "owned 5");
  assert(status.nextAgentCost === 1_000_000_000, "next 1B (6th)");
  assert(status.maxAgents === AI_AGENT_MAX_OWNED, "cap still 10 after 5");

  // 6th still allowed under the hard cap of 10
  await fund(accountId, 1_000_000_000);
  const sixth = await buyAiAgent(accountId);
  assert(sixth.agent.slotIndex === 6, "slot 6 ok");
  assert(sixth.paid === 1_000_000_000, "6th = 1B");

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

  // Scam-without-data path: activate scam → steal same risk target, then scam
  const scamAgent = status.agents[1]!;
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
        costRadix: 10,
      },
      null,
      2,
    ),
  );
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
