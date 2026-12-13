/**
 * Local smoke for F.I.G.A.: free Store install, defend/strike timing,
 * deterministic submit with linear 100×n + speed bonus, auto leaderboard + fixed
 * champion prize (10 000) paid once whenever first place changes hands.
 */
import "dotenv/config";
import {
  FIGA_AI_LOG_KAPPA,
  FIGA_AI_LOG_TAU,
  FIGA_ARENA_WIDTH,
  FIGA_CHAMPION_PRIZE,
  FIGA_MAX_FIGHT_TICKS,
  FIGA_MAX_LEVEL,
  FIGA_PRICE,
  createFigaEnemyThinking,
  createFigaFight,
  figaAiForLevel,
  figaAiSkill01,
  figaChampionPrizeAmount,
  figaExpectedDurationMs,
  figaMulberry32,
  figaScoreCmp,
  figaTimingVerdict,
  replayFigaRun,
  stepFigaFight,
  type FigaInputEvent,
  type FigaTickInput,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { redis } from "../redis.js";
import { hashPassword } from "../auth/crypto.js";
import {
  ageFigaRunForTests,
  cleanupExpiredFigaRuns,
  clearFigaRateLimitsForTests,
  getFigaStatus,
  listFigaAuditForAdmin,
  startFigaRun,
  submitFigaRun,
} from "../economy/figa.js";
import { listLedger } from "../economy/ledger.js";
import { getStoreStatus, installStoreApp } from "../economy/store.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

/**
 * Patient one-button bot: stay on guard, strike only when the foe is exposed.
 */
function tryAutoWinFight(
  seed: number,
  level: number,
): FigaInputEvent[] | null {
  const fightSeed = (seed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
  const rng = figaMulberry32(fightSeed);
  const state = createFigaFight(fightSeed, level);
  const thinking = createFigaEnemyThinking();
  const events: FigaInputEvent[] = [];
  let last: FigaTickInput = { press: false };
  let pressTicksLeft = 0;

  while (!state.winner && state.tick < FIGA_MAX_FIGHT_TICKS) {
    let wantPress = false;
    if (state.countdown != null) {
      wantPress = false;
    } else if (pressTicksLeft > 0) {
      wantPress = true;
      pressTicksLeft -= 1;
    } else if (
      state.player.phase.kind === "defend" &&
      state.enemy.phase.kind === "exposed"
    ) {
      wantPress = true;
      pressTicksLeft = 1;
    }

    const input: FigaTickInput = { press: wantPress };
    if (input.press !== last.press) {
      const prev = events[events.length - 1];
      if (prev && prev.tick === state.tick) {
        prev.press = input.press;
      } else {
        events.push({ tick: state.tick, press: input.press });
      }
      last = { ...input };
    }
    stepFigaFight(state, input, rng, thinking);
  }
  if (events.length === 0) {
    events.push({ tick: 0, press: false });
  }

  if (state.winner !== "player") return null;
  return events;
}

/** Start runs until the bot can clear `levels` fights in a row. */
async function startWinnableRun(
  accountId: string,
  levels: number,
): Promise<{
  runId: string;
  runToken: string;
  seed: number;
  logs: FigaInputEvent[][];
}> {
  for (let attempt = 0; attempt < 80; attempt++) {
    await clearFigaRateLimitsForTests();
    await pool.query(`DELETE FROM figa_runs WHERE account_id = $1`, [
      accountId,
    ]);
    const run = await startFigaRun(accountId, "127.0.0.1");
    const logs: FigaInputEvent[][] = [];
    let ok = true;
    for (let level = 1; level <= levels; level++) {
      const log = tryAutoWinFight(run.seed, level);
      if (!log) {
        ok = false;
        break;
      }
      logs.push(log);
    }
    if (ok) {
      return {
        runId: run.runId,
        runToken: run.runToken,
        seed: run.seed,
        logs,
      };
    }
  }
  throw new Error(`Could not find winnable F.I.G.A. seed for ${levels} levels`);
}

async function submitHonest(
  accountId: string,
  runId: string,
  runToken: string,
  seed: number,
  logs: FigaInputEvent[][],
) {
  const replay = replayFigaRun({ seed, fightLogs: logs });
  const waitMs = figaExpectedDurationMs(replay.ticksSimulated) + 50;
  await ageFigaRunForTests(runId, waitMs);
  return submitFigaRun(accountId, runId, logs, runToken);
}

function expectedScore(seed: number, logs: FigaInputEvent[][]): string {
  return replayFigaRun({ seed, fightLogs: logs }).score;
}

async function makeAccount(tag: string): Promise<string> {
  const email = `smoke-figa-${tag}-${Date.now()}@example.com`;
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
  const nick = `Figa${tag}${Date.now().toString(36).slice(-4)}`;
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, $3, '')`,
    [accountId, nick, nick.toLowerCase()],
  );
  return accountId;
}

async function main() {
  await clearFigaRateLimitsForTests();

  assert(FIGA_PRICE === 0, "F.I.G.A. Store price is 0");
  assert(FIGA_ARENA_WIDTH === 320, "arena width lock");
  assert(FIGA_CHAMPION_PRIZE === 10_000, "fixed champion prize 10000");
  assert(
    figaChampionPrizeAmount() === "10000",
    `prize string 10000 (got ${figaChampionPrizeAmount()})`,
  );
  assert(FIGA_AI_LOG_TAU === 4, "AI log tau proposal 4");
  assert(FIGA_AI_LOG_KAPPA === 1.2, "AI log kappa proposal 1.2");
  assert(FIGA_MAX_LEVEL === 500, "technical fight cap 500");
  assert(figaAiSkill01(1) === 0, "level 1 AI skill 0");
  assert(figaAiSkill01(100) < 1, "log skill never reaches 1");
  assert(
    figaAiForLevel(1).missOpeningChance >
      figaAiForLevel(100).missOpeningChance,
    "easy AI misses openings more than late-run AI",
  );

  await pool.query(`DELETE FROM figa_audit_log`);
  await pool.query(`DELETE FROM figa_runs`);
  await pool.query(`DELETE FROM figa_player`);
  await pool.query(
    `UPDATE figa_meta
     SET champion_account_id = NULL,
         prize_takeovers = 0,
         next_prize = '10000',
         updated_at = now()
     WHERE id = 1`,
  );

  const a = await makeAccount("A");
  const b = await makeAccount("B");

  {
    const store = await getStoreStatus(a);
    const listing = store.catalog.find((c) => c.listing.id === "figa");
    assert(listing, "F.I.G.A. in Store catalog");
    assert(listing!.listing.free === true, "F.I.G.A. free");
    assert(listing!.installed === false, "F.I.G.A. not preinstalled");
    assert(
      listing!.listing.blurb ===
        "One button duel: guard when still, strike when they are open, climb the arena leaderboard.",
      "F.I.G.A. blurb",
    );
  }

  const install = await installStoreApp(a, "figa");
  assert(install.paid === 0, "install costs 0");
  await installStoreApp(b, "figa");

  const runA = await startWinnableRun(a, 2);
  const expectA = expectedScore(runA.seed, runA.logs);
  const submitA = await submitHonest(
    a,
    runA.runId,
    runA.runToken,
    runA.seed,
    runA.logs,
  );
  assert(submitA.levelsCleared === 2, `A cleared 2 (got ${submitA.levelsCleared})`);
  assert(
    submitA.score === expectA,
    `A score matches replay ${expectA} (got ${submitA.score})`,
  );
  assert(submitA.becameChampion === true, "A becomes champion on submit");
  assert(
    submitA.prizePaid === "10000",
    `A prize 10000 (got ${submitA.prizePaid})`,
  );
  assert(
    submitA.nextChampionPrize === "10000",
    "next prize stays 10000 after first payout",
  );

  {
    const ledger = await listLedger(a, 10);
    assert(
      ledger.some(
        (e) => e.kind === "figa_champion" && Number(e.amount) === 10_000,
      ),
      "A figa_champion ledger",
    );
  }

  await clearFigaRateLimitsForTests();
  let forgedRejected = false;
  try {
    const forged = await startFigaRun(a, "127.0.0.1");
    await submitFigaRun(a, forged.runId, [], forged.runToken);
  } catch (err) {
    forgedRejected =
      err instanceof Error &&
      ((err as { code?: string }).code === "EMPTY_RUN" ||
        /empty/i.test(err.message));
  }
  assert(forgedRejected, "empty run rejected");

  const runA2 = await startWinnableRun(a, 3);
  const submitA2 = await submitHonest(
    a,
    runA2.runId,
    runA2.runToken,
    runA2.seed,
    runA2.logs,
  );
  assert(submitA2.levelsCleared === 3, "A cleared 3");
  assert(submitA2.becameChampion === false, "self improve while #1 unpaid");
  assert(submitA2.prizePaid === null, "no second pay for same reign");

  const runB = await startWinnableRun(b, 4);
  const submitB = await submitHonest(
    b,
    runB.runId,
    runB.runToken,
    runB.seed,
    runB.logs,
  );
  assert(figaScoreCmp(submitB.score, submitA2.score) > 0, "B beats A's best");
  assert(submitB.becameChampion === true, "B becomes champion");
  assert(
    submitB.prizePaid === "10000",
    `B prize 10000 (got ${submitB.prizePaid})`,
  );

  const status = await getFigaStatus(b);
  assert(status.isCurrentChampion === true, "B current champion");
  assert(status.nextChampionPrize === "10000", "status next prize fixed");
  assert(status.hasChampionBadge === true, "B has Arena Champion badge");

  // Same player taking #1 again after being overtaken still gets 10000 once.
  await pool.query(
    `UPDATE figa_player
     SET best_score = $2::numeric, updated_at = now()
     WHERE account_id = $1`,
    [a, (BigInt(submitB.score) + 1_000_000n).toString(10)],
  );
  await clearFigaRateLimitsForTests();
  const runRetake = await startWinnableRun(a, 1);
  const submitRetake = await submitHonest(
    a,
    runRetake.runId,
    runRetake.runToken,
    runRetake.seed,
    runRetake.logs,
  );
  assert(submitRetake.becameChampion === true, "A retakes #1");
  assert(
    submitRetake.prizePaid === "10000",
    `retake prize 10000 (got ${submitRetake.prizePaid})`,
  );

  {
    const ledger = await listLedger(a, 20);
    const championPays = ledger.filter((e) => e.kind === "figa_champion");
    assert(
      championPays.length === 2,
      `A paid twice across two reigns (got ${championPays.length})`,
    );
  }

  // Spam mash must lose on level 1 (strike whenever able).
  {
    const seed = 0x51a55;
    const fightSeed = (seed ^ Math.imul(1, 0x9e3779b9)) >>> 0;
    const rng = figaMulberry32(fightSeed);
    const state = createFigaFight(fightSeed, 1);
    const thinking = { tick: 0 };
    const spamLog: FigaInputEvent[] = [];
    let last = false;
    while (!state.winner && state.tick < FIGA_MAX_FIGHT_TICKS) {
      const want =
        state.player.phase.kind === "defend" || state.tick % 2 === 0;
      if (want !== last) {
        spamLog.push({ tick: state.tick, press: want });
        last = want;
      }
      stepFigaFight(state, { press: want }, rng, thinking);
    }
    assert(state.winner === "enemy", "spam mash loses to foe");
    const spam = replayFigaRun({ seed, fightLogs: [spamLog] });
    assert(spam.levelsCleared === 0, "spam mash clears 0 levels");
    assert(spam.diedOnLevel === 1, "spam dies on level 1");
  }

  // Instant precomputed submit is rejected; the session cannot be retried.
  {
    await clearFigaRateLimitsForTests();
    const instant = await startWinnableRun(a, 1);
    let impossible = false;
    try {
      await submitFigaRun(
        a,
        instant.runId,
        instant.logs,
        instant.runToken,
      );
    } catch (err) {
      impossible =
        err instanceof Error &&
        ((err as { code?: string }).code === "IMPOSSIBLE_TIMING" ||
          /time spent/i.test(err.message));
    }
    assert(impossible, "instant submit rejected as impossible timing");
    const audit = await listFigaAuditForAdmin(a, 20);
    assert(
      audit.some((row) => row.kind === "impossible_timing"),
      "impossible timing logged for admin",
    );
    let reused = false;
    try {
      await ageFigaRunForTests(instant.runId, 60_000);
      await clearFigaRateLimitsForTests();
      await submitFigaRun(
        a,
        instant.runId,
        instant.logs,
        instant.runToken,
      );
    } catch (err) {
      reused =
        err instanceof Error &&
        ((err as { code?: string }).code === "RUN_CONSUMED" ||
          /already submitted/i.test(err.message));
    }
    assert(reused, "impossible submit consumes the run session");
  }

  // Starting a new run burns the previous unused session.
  {
    await clearFigaRateLimitsForTests();
    await pool.query(`DELETE FROM figa_runs WHERE account_id = $1`, [a]);
    const first = await startFigaRun(a, "127.0.0.1");
    const second = await startFigaRun(a, "127.0.0.1");
    let burned = false;
    try {
      await submitFigaRun(
        a,
        first.runId,
        [[{ tick: 0, press: false }]],
        first.runToken,
      );
    } catch (err) {
      burned =
        err instanceof Error &&
        ((err as { code?: string }).code === "RUN_CONSUMED" ||
          /already submitted/i.test(err.message));
    }
    assert(burned, "previous run consumed when a new run starts");
    assert(second.runId !== first.runId, "new run id");
    assert(figaTimingVerdict(100, 600) === "impossible", "timing helper lock");
    assert(figaTimingVerdict(10_000, 600) === "ok", "honest duration ok");
  }

  // Suspect timing: score kept, champion prize withheld, flagged for Admin.
  {
    const c = await makeAccount("C");
    await installStoreApp(c, "figa");
    await pool.query(`UPDATE figa_player SET best_score = 0`);
    await pool.query(
      `UPDATE figa_meta SET champion_account_id = NULL, prize_takeovers = 0`,
    );
    const runC = await startWinnableRun(c, 2);
    const replayC = replayFigaRun({ seed: runC.seed, fightLogs: runC.logs });
    const suspectMs = Math.max(
      1,
      Math.floor(figaExpectedDurationMs(replayC.ticksSimulated) * 0.6),
    );
    assert(
      figaTimingVerdict(suspectMs, replayC.ticksSimulated) === "suspect",
      "60% of expected is suspect",
    );
    await ageFigaRunForTests(runC.runId, suspectMs);
    await clearFigaRateLimitsForTests();
    const submitC = await submitFigaRun(
      c,
      runC.runId,
      runC.logs,
      runC.runToken,
    );
    assert(submitC.ok === true, "suspect run still records a score");
    assert(
      submitC.score === replayC.score,
      "suspect score matches replay",
    );
    assert(submitC.becameChampion === false, "suspect run does not crown");
    assert(submitC.prizePaid === null, "suspect run does not pay prize");
    const ledgerC = await listLedger(c, 10);
    assert(
      !ledgerC.some((e) => e.kind === "figa_champion"),
      "no champion ledger on suspect run",
    );
    const auditC = await listFigaAuditForAdmin(c, 10);
    assert(
      auditC.some((row) => row.kind === "suspect_timing"),
      "suspect timing logged for admin",
    );
    const statusC = await getFigaStatus(c);
    assert(
      figaScoreCmp(statusC.bestScore, "0") > 0,
      "suspect score stays on the board",
    );
    assert(
      statusC.isCurrentChampion === false,
      "suspect #1 is not crowned",
    );
  }

  {
    await pool.query(
      `UPDATE figa_runs
       SET consumed_at = now() - interval '7 hours'
       WHERE consumed_at IS NOT NULL`,
    );
    const cleaned = await cleanupExpiredFigaRuns();
    assert(cleaned > 0, "cleanup deletes old consumed runs");
  }

  console.log("figa smoke OK");
  await pool.end();
  try {
    redis.disconnect();
  } catch {
    /* ignore */
  }
}

main().catch(async (err) => {
  console.error(err);
  try {
    await pool.end();
  } catch {
    /* ignore */
  }
  try {
    redis.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
