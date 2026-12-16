/**
 * One labeled-bot turn: same game rules as a human account.
 * Daily Steal and sale counts follow the 2026-12-16 product decision.
 */
import {
  AI_AGENT_RUN_DAYS_MIN,
  AI_AGENTS_PRICE,
  FIGA_MAX_FIGHT_TICKS,
  FIGA_MAX_LEVEL,
  FIGA_TIMING_MIN_RATIO,
  GAMBERO_STEAL_TARGET_ID,
  JOB_IDS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  PLAYER_BOT_SALES_PER_DAY_MAX,
  PLAYER_BOT_SALES_PER_DAY_MIN,
  PLAYER_BOT_STEALS_PER_DAY_MAX,
  PLAYER_BOT_STEALS_PER_DAY_MIN,
  STOCK_AND_TONIC_PRICE,
  STOCK_AND_TONIC_FEE_RATE,
  bigBlackMarketBuyerTotal,
  createFigaEnemyThinking,
  createFigaFight,
  figaExpectedDurationMs,
  figaMulberry32,
  replayFigaRun,
  stepFigaFight,
  type FigaInputEvent,
  type JobId,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import {
  ensureOnboardingStarted,
  getOnboardingStepForStore,
  onAppInstalled,
  onBackupCreated,
  onJobTaken,
  onServerPurchased,
} from "../gambero/service.js";
import { completeDueJobsForAttacker, startHack } from "../h4ck/jobs.js";
import { isNewbieProtected } from "../h4ck/newbie.js";
import { listPackets } from "../h4ck/packets.js";
import { sellPacketToNpc } from "../h4ck/sell.js";
import {
  activateAiAgent,
  buyAiAgent,
  getAiAgentsStatus,
} from "./aiAgentsOwned.js";
import { markAttendanceAndPay, takeJob } from "./salary.js";
import { buyFirstServer, createBackup } from "./serverhub.js";
import { buyShares } from "./stockAndTonicTrade.js";
import { getStockAndTonicStatus } from "./stockAndTonicStatus.js";
import { installStoreApp, isAppInstalled } from "./store.js";
import { getMemoryStatus } from "./memory.js";
import {
  buyMarketListing,
  createMarketListingFromSubject,
  getMarketStatus,
} from "./market.js";
import {
  markFigaTutorialSeen,
  startFigaRun,
  submitFigaRun,
} from "./figa.js";

interface BotRow {
  account_id: string;
  enabled: boolean;
  game_day: string | null;
  steal_quota: number;
  sell_quota: number;
  steal_done: number;
  sell_done: number;
  next_action_at: Date | null;
  figa_run_id: string | null;
  figa_run_token: string | null;
  figa_submit_after: Date | null;
  figa_fight_logs: FigaInputEvent[][] | null;
  figa_played_game_day: string | null;
  stock_bought_game_day: string | null;
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pickOne<T>(items: T[]): T | null {
  if (items.length === 0) return null;
  return items[Math.floor(Math.random() * items.length)] ?? null;
}

async function moneyOf(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Number(rows[0]?.money ?? 0);
}

async function hasServer(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ has_server: boolean }>(
    `SELECT has_server FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Boolean(rows[0]?.has_server);
}

async function activeJobId(accountId: string): Promise<string | null> {
  const { rows } = await pool.query<{ active_job_id: string | null }>(
    `SELECT active_job_id FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.active_job_id ?? null;
}

async function hasBackup(accountId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM data_backups WHERE account_id = $1 LIMIT 1`,
    [accountId],
  );
  return rows.length > 0;
}

async function runningManual(accountId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM hack_jobs
     WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL
     LIMIT 1`,
    [accountId],
  );
  return rows.length > 0;
}

async function installIfNeeded(
  accountId: string,
  appId: Parameters<typeof installStoreApp>[1],
): Promise<boolean> {
  if (await isAppInstalled(accountId, appId)) return true;
  try {
    await installStoreApp(accountId, appId);
    await onAppInstalled(accountId, appId);
    return true;
  } catch {
    return false;
  }
}

async function refreshDailyQuotas(bot: BotRow, gameDay: string): Promise<BotRow> {
  if (bot.game_day === gameDay) return bot;
  const stealQuota = randInt(
    PLAYER_BOT_STEALS_PER_DAY_MIN,
    PLAYER_BOT_STEALS_PER_DAY_MAX,
  );
  const sellQuota = randInt(
    PLAYER_BOT_SALES_PER_DAY_MIN,
    PLAYER_BOT_SALES_PER_DAY_MAX,
  );
  await pool.query(
    `UPDATE player_bots
     SET game_day = $2::date,
         steal_quota = $3,
         sell_quota = $4,
         steal_done = 0,
         sell_done = 0,
         next_action_at = now(),
         updated_at = now()
     WHERE account_id = $1`,
    [bot.account_id, gameDay, stealQuota, sellQuota],
  );
  return {
    ...bot,
    game_day: gameDay,
    steal_quota: stealQuota,
    sell_quota: sellQuota,
    steal_done: 0,
    sell_done: 0,
    next_action_at: new Date(),
  };
}

function scheduleNext(accountId: string): Promise<unknown> {
  const delayMs = 20 * 60 * 1000 + Math.floor(Math.random() * 50 * 60 * 1000);
  return pool.query(
    `UPDATE player_bots
     SET next_action_at = now() + ($2::int * interval '1 millisecond'),
         updated_at = now()
     WHERE account_id = $1`,
    [accountId, delayMs],
  );
}

function buildIdleFigaLogs(seed: number): FigaInputEvent[][] {
  const logs: FigaInputEvent[][] = [];
  for (let level = 1; level <= FIGA_MAX_LEVEL; level++) {
    const fightSeed = (seed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
    const rng = figaMulberry32(fightSeed);
    const state = createFigaFight(fightSeed, level);
    const thinking = createFigaEnemyThinking();
    const events: FigaInputEvent[] = [{ tick: 0, press: false }];
    while (!state.winner && state.tick < FIGA_MAX_FIGHT_TICKS) {
      stepFigaFight(state, { press: false }, rng, thinking);
    }
    logs.push(events);
    if (state.winner !== "player") break;
  }
  return logs;
}

async function advanceTutorial(accountId: string): Promise<boolean> {
  await ensureOnboardingStarted(accountId);
  const step = await getOnboardingStepForStore(accountId);
  if (!step || step === "done") return false;

  await markAttendanceAndPay(accountId);

  if (step === "work") {
    await installIfNeeded(accountId, "workworkwork");
    if (!(await activeJobId(accountId))) {
      const job = pickOne([...JOB_IDS]) as JobId;
      await takeJob(accountId, job);
      await onJobTaken(accountId);
    }
    return true;
  }

  if (step === "server") {
    await installIfNeeded(accountId, "serverhub");
    if (!(await hasServer(accountId))) {
      await buyFirstServer(accountId);
      await onServerPurchased(accountId);
    }
    return true;
  }

  if (step === "hack_app") {
    await installIfNeeded(accountId, "h4ck");
    return true;
  }

  if (step === "steal" || step === "final_mission") {
    if (await runningManual(accountId)) return true;
    const mem = await getMemoryStatus(accountId);
    if (mem.full) return true;
    await startHack(accountId, {
      hackType: "steal_data",
      targetId: GAMBERO_STEAL_TARGET_ID,
      targetKind: "npc",
    });
    return true;
  }

  if (step === "market") {
    await installIfNeeded(accountId, "bigblackmarket");
    return true;
  }

  if (step === "scam") {
    if (await runningManual(accountId)) return true;
    const packets = await listPackets(accountId);
    const held = packets.find(
      (p) =>
        p.subjectKind === "npc" &&
        p.subjectId === GAMBERO_STEAL_TARGET_ID &&
        p.usableForScamSale &&
        p.reservedByJobId == null &&
        p.qty >= 1,
    );
    if (!held) {
      await startHack(accountId, {
        hackType: "steal_data",
        targetId: GAMBERO_STEAL_TARGET_ID,
        targetKind: "npc",
      });
      return true;
    }
    await startHack(accountId, {
      hackType: "scam",
      targetId: GAMBERO_STEAL_TARGET_ID,
      targetKind: "npc",
    });
    return true;
  }

  if (step === "mission") {
    await ensureOnboardingStarted(accountId);
    return true;
  }

  if (step === "backup" || step === "police") {
    if (!(await hasBackup(accountId))) {
      await createBackup(accountId);
      await onBackupCreated(accountId);
    }
    return true;
  }

  return true;
}

async function pickStealTarget(
  accountId: string,
): Promise<{ targetId: string; targetKind: "npc" | "player" } | null> {
  const wantPlayer = Math.random() < 0.5;
  if (wantPlayer) {
    const { rows } = await pool.query<{
      id: string;
      memory_used: number;
      created_at: Date;
      power_level: number;
      newbie_shield_ended: boolean;
    }>(
      `SELECT a.id, ps.memory_used, a.created_at, ps.power_level,
              ps.newbie_shield_ended
       FROM accounts a
       JOIN userfaces_profiles p ON p.account_id = a.id
       JOIN player_state ps ON ps.account_id = a.id
       WHERE a.id <> $1
         AND a.is_npc = FALSE
         AND a.is_bot = FALSE
         AND a.anonymized_at IS NULL
         AND a.blocked_at IS NULL
       ORDER BY random()
       LIMIT 12`,
      [accountId],
    );
    const open = rows.filter((row) => {
      const shield = isNewbieProtected({
        totalData: row.memory_used,
        accountCreatedAt: row.created_at,
        powerLevel: row.power_level,
        shieldEnded: row.newbie_shield_ended,
      });
      return !shield.protected;
    });
    const player = pickOne(open);
    if (player) return { targetId: player.id, targetKind: "player" };
  }

  const { rows: npcs } = await pool.query<{ id: string }>(
    `SELECT id FROM world_targets WHERE kind = 'npc' ORDER BY random() LIMIT 8`,
  );
  const npc = pickOne(npcs);
  if (npc) return { targetId: npc.id, targetKind: "npc" };
  return null;
}

async function trySell(accountId: string, bot: BotRow): Promise<boolean> {
  if (bot.sell_done >= bot.sell_quota) return false;
  if (!(await isAppInstalled(accountId, "bigblackmarket"))) {
    await installIfNeeded(accountId, "bigblackmarket");
    if (!(await isAppInstalled(accountId, "bigblackmarket"))) return false;
  }
  const market = await getMarketStatus(accountId);
  const packet = pickOne(market.listablePackets.filter((row) => !row.listed));
  if (!packet) return false;
  const qty = Math.max(1, packet.qty);
  const listToPlayers = Math.random() < 0.5;
  if (listToPlayers) {
    await createMarketListingFromSubject(
      accountId,
      packet.subjectKind,
      packet.subjectId,
      qty,
      NPC_DATA_SALE_PRICE_PER_UNIT * qty,
    );
  } else {
    await sellPacketToNpc(accountId, packet.id, qty);
  }
  await pool.query(
    `UPDATE player_bots
     SET sell_done = sell_done + 1, updated_at = now()
     WHERE account_id = $1`,
    [accountId],
  );
  return true;
}

async function tryBuyListing(accountId: string): Promise<boolean> {
  if (!(await isAppInstalled(accountId, "bigblackmarket"))) return false;
  const market = await getMarketStatus(accountId);
  const affordable = market.listings.filter(
    (listing) =>
      listing.sellerAccountId !== accountId &&
      bigBlackMarketBuyerTotal(listing.price) <= market.money,
  );
  const listing = pickOne(affordable);
  if (!listing) return false;
  const mem = await getMemoryStatus(accountId);
  if (mem.full || mem.cap - mem.used < listing.dataQty) return false;
  await buyMarketListing(accountId, listing.id);
  return true;
}

async function trySteal(accountId: string, bot: BotRow): Promise<boolean> {
  if (bot.steal_done >= bot.steal_quota) return false;
  if (!(await isAppInstalled(accountId, "h4ck"))) return false;
  if (await runningManual(accountId)) return false;
  const mem = await getMemoryStatus(accountId);
  if (mem.full) {
    const packets = await listPackets(accountId);
    const sellable = packets.find(
      (p) => p.usableForScamSale && p.reservedByJobId == null,
    );
    if (sellable && (await isAppInstalled(accountId, "bigblackmarket"))) {
      await sellPacketToNpc(accountId, sellable.id);
    }
    return false;
  }
  const target = await pickStealTarget(accountId);
  if (!target) return false;
  await startHack(accountId, {
    hackType: "steal_data",
    targetId: target.targetId,
    targetKind: target.targetKind,
  });
  await pool.query(
    `UPDATE player_bots
     SET steal_done = steal_done + 1, updated_at = now()
     WHERE account_id = $1`,
    [accountId],
  );
  return true;
}

async function tryWork(accountId: string): Promise<boolean> {
  await installIfNeeded(accountId, "workworkwork");
  if (!(await isAppInstalled(accountId, "workworkwork"))) return false;
  if (await activeJobId(accountId)) {
    await markAttendanceAndPay(accountId);
    return false;
  }
  const job = pickOne([...JOB_IDS]) as JobId;
  await takeJob(accountId, job);
  await onJobTaken(accountId);
  return true;
}

async function tryFiga(accountId: string, bot: BotRow, gameDay: string): Promise<boolean> {
  if (bot.figa_run_id && bot.figa_run_token && bot.figa_fight_logs) {
    if (bot.figa_submit_after && bot.figa_submit_after.getTime() > Date.now()) {
      return false;
    }
    await submitFigaRun(
      accountId,
      bot.figa_run_id,
      bot.figa_fight_logs,
      bot.figa_run_token,
    );
    await pool.query(
      `UPDATE player_bots
       SET figa_run_id = NULL,
           figa_run_token = NULL,
           figa_submit_after = NULL,
           figa_fight_logs = NULL,
           figa_played_game_day = $2::date,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, gameDay],
    );
    return true;
  }
  if (bot.figa_played_game_day === gameDay) return false;
  await installIfNeeded(accountId, "figa");
  if (!(await isAppInstalled(accountId, "figa"))) return false;
  await markFigaTutorialSeen(accountId);
  const started = await startFigaRun(accountId, `bot-${accountId.slice(0, 12)}`);
  const logs = buildIdleFigaLogs(started.seed);
  const replay = replayFigaRun({ seed: started.seed, fightLogs: logs });
  const waitMs = Math.ceil(
    figaExpectedDurationMs(replay.ticksSimulated) / FIGA_TIMING_MIN_RATIO,
  );
  await pool.query(
    `UPDATE player_bots
     SET figa_run_id = $2,
         figa_run_token = $3,
         figa_submit_after = now() + ($4::int * interval '1 millisecond'),
         figa_fight_logs = $5::jsonb,
         updated_at = now()
     WHERE account_id = $1`,
    [accountId, started.runId, started.runToken, waitMs, JSON.stringify(logs)],
  );
  return true;
}

async function tryStock(accountId: string, bot: BotRow, gameDay: string): Promise<boolean> {
  if (bot.stock_bought_game_day === gameDay) return false;
  const money = await moneyOf(accountId);
  if (!(await isAppInstalled(accountId, "stockandtonic"))) {
    if (money < STOCK_AND_TONIC_PRICE) return false;
    const ok = await installIfNeeded(accountId, "stockandtonic");
    if (!ok) return false;
  }
  const status = await getStockAndTonicStatus(accountId);
  const listing = pickOne(
    status.listings.filter((row) => row.bankInventory > 0 && row.price > 0),
  );
  if (!listing) return false;
  const cost = listing.price + Math.floor(listing.price * STOCK_AND_TONIC_FEE_RATE);
  if (status.money < cost) return false;
  await buyShares(accountId, listing.id, 1);
  await pool.query(
    `UPDATE player_bots
     SET stock_bought_game_day = $2::date, updated_at = now()
     WHERE account_id = $1`,
    [accountId, gameDay],
  );
  return true;
}

async function tryAiAgents(accountId: string): Promise<boolean> {
  const money = await moneyOf(accountId);
  if (!(await isAppInstalled(accountId, "aiagents"))) {
    if (money < AI_AGENTS_PRICE) return false;
    const ok = await installIfNeeded(accountId, "aiagents");
    if (!ok) return false;
  }
  const status = await getAiAgentsStatus(accountId);
  if (status.ownedCount < 1) {
    await buyAiAgent(accountId);
    return true;
  }
  const idle = status.agents.find((agent) => agent.status !== "active");
  if (!idle) return false;
  const action = Math.random() < 0.5 ? "steal" : "scam";
  await activateAiAgent(accountId, {
    agentId: idle.id,
    action,
    riskBand: "easy",
    durationDays: AI_AGENT_RUN_DAYS_MIN,
  });
  return true;
}

async function loadBot(accountId: string): Promise<BotRow | null> {
  const { rows } = await pool.query<BotRow>(
    `SELECT account_id, enabled, game_day::text, steal_quota, sell_quota,
            steal_done, sell_done, next_action_at, figa_run_id, figa_run_token,
            figa_submit_after, figa_fight_logs, figa_played_game_day::text,
            stock_bought_game_day::text
     FROM player_bots WHERE account_id = $1`,
    [accountId],
  );
  return rows[0] ?? null;
}

/** Run pending F.I.G.A. submits and at most one other action for this bot. */
export async function tickOnePlayerBot(accountId: string): Promise<string | null> {
  const { rows: acc } = await pool.query<{
    is_bot: boolean;
    blocked_at: Date | null;
    anonymized_at: Date | null;
  }>(
    `SELECT is_bot, blocked_at, anonymized_at FROM accounts WHERE id = $1`,
    [accountId],
  );
  const account = acc[0];
  if (!account?.is_bot || account.blocked_at || account.anonymized_at) {
    return null;
  }

  let bot = await loadBot(accountId);
  if (!bot?.enabled) return null;

  await completeDueJobsForAttacker(accountId);
  await markAttendanceAndPay(accountId);

  const gameDay = getGlobalClock().gameDayUtc;
  bot = (await loadBot(accountId)) ?? bot;

  if (bot.figa_run_id) {
    try {
      if (await tryFiga(accountId, bot, gameDay)) return "figa";
    } catch (err) {
      console.warn(`[player-bot] figa submit failed for ${accountId}`, err);
      await pool.query(
        `UPDATE player_bots
         SET figa_run_id = NULL, figa_run_token = NULL,
             figa_submit_after = NULL, figa_fight_logs = NULL,
             updated_at = now()
         WHERE account_id = $1`,
        [accountId],
      );
    }
  }

  try {
    if (await advanceTutorial(accountId)) return "tutorial";
  } catch (err) {
    console.warn(`[player-bot] tutorial failed for ${accountId}`, err);
  }

  bot = await refreshDailyQuotas((await loadBot(accountId)) ?? bot, gameDay);
  if (bot.next_action_at && bot.next_action_at.getTime() > Date.now()) {
    return null;
  }

  const attempts: Array<() => Promise<boolean>> = [
    () => trySteal(accountId, bot!),
    () => trySell(accountId, bot!),
    () => tryBuyListing(accountId),
    () => tryWork(accountId),
    () => tryAiAgents(accountId),
    () => tryStock(accountId, bot!, gameDay),
    () => tryFiga(accountId, bot!, gameDay),
  ];

  for (const attempt of attempts) {
    try {
      if (await attempt()) {
        await scheduleNext(accountId);
        return "action";
      }
    } catch (err) {
      console.warn(`[player-bot] action failed for ${accountId}`, err);
    }
  }
  await scheduleNext(accountId);
  return null;
}

export async function tickPlayerBots(): Promise<{ acted: number }> {
  const { rows } = await pool.query<{ account_id: string }>(
    `SELECT b.account_id
     FROM player_bots b
     JOIN accounts a ON a.id = b.account_id
     WHERE b.enabled = TRUE
       AND a.is_bot = TRUE
       AND a.anonymized_at IS NULL
       AND a.blocked_at IS NULL`,
  );
  let acted = 0;
  for (const row of rows) {
    const result = await tickOnePlayerBot(row.account_id);
    if (result) acted += 1;
  }
  return { acted };
}
