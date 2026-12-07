/**
 * Local smoke for F.I.G.A.: free Store install, deterministic submit with
 * ×2.3 + speed bonus scoring, champion prize ×10 capped after 15th takeover.
 */
import "dotenv/config";
import {
  FIGA_ARENA_WIDTH,
  FIGA_ATTACK_RANGE,
  FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS,
  FIGA_FIGHTER_HALF,
  FIGA_MAX_FIGHT_TICKS,
  FIGA_PRICE,
  createFigaFight,
  figaChampionPrizeAfterTakeovers,
  figaChampionPrizeCap,
  figaMulberry32,
  replayFigaRun,
  stepFigaFight,
  type FigaInputEvent,
  type FigaTickInput,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  clearFigaRateLimitsForTests,
  getFigaStatus,
  publishFigaScore,
  startFigaRun,
  submitFigaRun,
} from "../economy/figa.js";
import { listLedger } from "../economy/ledger.js";
import { getStoreStatus, installStoreApp } from "../economy/store.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

function gap(a: number, b: number): number {
  return Math.abs(a - b) - FIGA_FIGHTER_HALF * 2;
}

/**
 * Record a sparse log that beats one fight. Returns null if this seed/level
 * could not be cleared with the scripted spacing bot.
 */
function tryAutoWinFight(
  seed: number,
  level: number,
): FigaInputEvent[] | null {
  const fightSeed = (seed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
  const rng = figaMulberry32(fightSeed);
  const state = createFigaFight(fightSeed, level);
  const thinking = { tick: 0 };
  const events: FigaInputEvent[] = [];
  let last: FigaTickInput = {
    left: false,
    right: false,
    attack: false,
  };

  while (!state.winner && state.tick < FIGA_MAX_FIGHT_TICKS) {
    const g = gap(state.player.x, state.enemy.x);
    const enemyDanger =
      state.enemy.phase.kind === "startup" ||
      state.enemy.phase.kind === "active";
    const input: FigaTickInput = {
      left: false,
      right: false,
      attack: false,
    };
    if (state.player.phase.kind === "idle") {
      if (enemyDanger && g < FIGA_ATTACK_RANGE + 8) {
        // Back out of the incoming hit.
        if (state.player.x <= state.enemy.x) input.left = true;
        else input.right = true;
      } else if (g > FIGA_ATTACK_RANGE * 0.85) {
        if (state.player.x < state.enemy.x) input.right = true;
        else input.left = true;
      } else if (
        g <= FIGA_ATTACK_RANGE * 0.85 &&
        g >= 6 &&
        (state.enemy.phase.kind === "idle" ||
          state.enemy.phase.kind === "recovery" ||
          state.enemy.phase.kind === "stun")
      ) {
        input.attack = true;
      } else if (g < 6) {
        if (state.player.x <= state.enemy.x) input.left = true;
        else input.right = true;
      }
    }
    if (
      input.left !== last.left ||
      input.right !== last.right ||
      input.attack !== last.attack
    ) {
      const prev = events[events.length - 1];
      if (prev && prev.tick === state.tick) {
        prev.left = input.left;
        prev.right = input.right;
        prev.attack = input.attack;
      } else {
        events.push({ tick: state.tick, ...input });
      }
      last = { ...input };
    }
    stepFigaFight(state, input, rng, thinking);
  }
  if (events.length === 0) {
    events.push({ tick: 0, left: false, right: false, attack: false });
  }

  if (state.winner !== "player") return null;
  return events;
}

/** Start runs until the bot can clear `levels` fights in a row. */
async function startWinnableRun(
  accountId: string,
  levels: number,
): Promise<{ runId: string; seed: number; logs: FigaInputEvent[][] }> {
  for (let attempt = 0; attempt < 40; attempt++) {
    clearFigaRateLimitsForTests();
    const run = await startFigaRun(accountId);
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
    if (ok) return { runId: run.runId, seed: run.seed, logs };
  }
  throw new Error(`Could not find winnable F.I.G.A. seed for ${levels} levels`);
}

function expectedScore(seed: number, logs: FigaInputEvent[][]): number {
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
  clearFigaRateLimitsForTests();

  assert(FIGA_PRICE === 0, "F.I.G.A. Store price is 0");
  assert(FIGA_ARENA_WIDTH === 320, "arena width lock");
  assert(
    FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS === 15,
    "prize grows through 15 takeovers",
  );
  assert(
    figaChampionPrizeCap() === "1000000000000000",
    `prize cap 10^15 (got ${figaChampionPrizeCap()})`,
  );
  assert(
    figaChampionPrizeAfterTakeovers(14) === figaChampionPrizeCap(),
    "15th payout equals cap",
  );
  assert(
    figaChampionPrizeAfterTakeovers(20) === figaChampionPrizeCap(),
    "post-15 prize stays at cap",
  );

  // Isolate from prior smoke runs (global champion meta + published scores).
  await pool.query(`DELETE FROM figa_runs`);
  await pool.query(`DELETE FROM figa_player`);
  await pool.query(
    `UPDATE figa_meta
     SET champion_account_id = NULL,
         prize_takeovers = 0,
         next_prize = '10',
         updated_at = now()
     WHERE id = 1`,
  );

  const a = await makeAccount("A");
  const b = await makeAccount("B");

  // Not preinstalled
  {
    const store = await getStoreStatus(a);
    const listing = store.catalog.find((c) => c.listing.id === "figa");
    assert(listing, "F.I.G.A. in Store catalog");
    assert(listing!.listing.free === true, "F.I.G.A. free");
    assert(listing!.listing.price === 0, "F.I.G.A. price 0");
    assert(listing!.installed === false, "F.I.G.A. not preinstalled");
    assert(
      listing!.listing.blurb ===
        "Fight on one line, win with spacing, and climb the arena leaderboard.",
      "F.I.G.A. blurb",
    );
    assert(
      !store.installedAppIds.includes("figa"),
      "F.I.G.A. absent from home before install",
    );
  }

  // Free install like MoneyBank
  const install = await installStoreApp(a, "figa");
  assert(install.paid === 0, "install costs 0");
  await installStoreApp(b, "figa");

  // Player A clears 2 fights — score = server replay (base ×2.3 + speed bonus)
  const runA = await startWinnableRun(a, 2);
  const expectA = expectedScore(runA.seed, runA.logs);
  const submitA = await submitFigaRun(a, runA.runId, runA.logs);
  assert(submitA.levelsCleared === 2, `A cleared 2 (got ${submitA.levelsCleared})`);
  assert(
    submitA.score === expectA,
    `A score matches replay ${expectA} (got ${submitA.score})`,
  );
  assert(submitA.fights.length === 2, "A fights breakdown length 2");
  assert(
    submitA.fights.every((f) => Number.isInteger(f.totalPoints)),
    "A fight points are integers",
  );
  assert(submitA.personalBest === true, "A personal best");

  // Forged high score without matching log must not stick: start+empty fail
  clearFigaRateLimitsForTests();
  let forgedRejected = false;
  try {
    const forged = await startFigaRun(a);
    await submitFigaRun(a, forged.runId, []);
  } catch (err) {
    forgedRejected =
      err instanceof Error &&
      ((err as { code?: string }).code === "EMPTY_RUN" ||
        /empty/i.test(err.message));
  }
  assert(forgedRejected, "empty run rejected");

  // Publish A → champion prize 10
  clearFigaRateLimitsForTests();
  const pubA = await publishFigaScore(a);
  assert(pubA.becameChampion === true, "A becomes champion");
  assert(pubA.prizePaid === "10", `A prize 10 (got ${pubA.prizePaid})`);
  assert(pubA.hasChampionBadge === true, "A badge");
  assert(pubA.nextChampionPrize === "100", "next prize 100");

  {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [a],
    );
    assert(Number(rows[0]!.money) === 10, "A wallet +10");
    const ledger = await listLedger(a, 10);
    assert(
      ledger.some((e) => e.kind === "figa_champion" && Number(e.amount) === 10),
      "A figa_champion ledger",
    );
  }

  // Re-publish while still #1 pays nothing
  const pubA2 = await publishFigaScore(a);
  assert(pubA2.becameChampion === false, "A re-publish no prize");
  assert(pubA2.prizePaid === null, "A re-publish prize null");
  {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [a],
    );
    assert(Number(rows[0]!.money) === 10, "A wallet still 10");
  }

  // Improve own score while champion: still no prize
  const runA2 = await startWinnableRun(a, 3);
  const expectA2 = expectedScore(runA2.seed, runA2.logs);
  const submitA2 = await submitFigaRun(a, runA2.runId, runA2.logs);
  assert(submitA2.levelsCleared === 3, "A cleared 3");
  assert(
    submitA2.score === expectA2,
    `A score 3 matches replay ${expectA2} (got ${submitA2.score})`,
  );
  assert(submitA2.score > expectA, "A improved score vs first run");
  const pubA3 = await publishFigaScore(a);
  assert(pubA3.becameChampion === false, "self improve while #1 unpaid");
  assert(pubA3.prizePaid === null, "no second prize");
  {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [a],
    );
    assert(Number(rows[0]!.money) === 10, "A still 10 after self improve");
  }

  // Player B takes #1 with higher score → prize 100
  const runB = await startWinnableRun(b, 4);
  const expectB = expectedScore(runB.seed, runB.logs);
  const submitB = await submitFigaRun(b, runB.runId, runB.logs);
  assert(
    submitB.score === expectB,
    `B score matches replay ${expectB} (got ${submitB.score})`,
  );
  assert(submitB.score > submitA2.score, "B beats A's published best");
  const pubB = await publishFigaScore(b);
  assert(pubB.becameChampion === true, "B becomes champion");
  assert(pubB.prizePaid === "100", `B prize 100 (got ${pubB.prizePaid})`);
  assert(pubB.nextChampionPrize === "1000", "next prize 1000");
  {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [b],
    );
    assert(Number(rows[0]!.money) === 100, "B wallet +100");
  }

  const status = await getFigaStatus(b);
  assert(status.isCurrentChampion === true, "B current champion");
  assert(status.leaderboard[0]?.isSelf === true, "B tops board");
  assert(status.hasChampionBadge === true, "B badge");

  const statusA = await getFigaStatus(a);
  assert(statusA.hasChampionBadge === true, "A keeps past champion badge");
  assert(statusA.isCurrentChampion === false, "A no longer current champion");

  // Prize growth freezes after the 15th takeover (safe integer pay always).
  await pool.query(
    `UPDATE figa_meta
     SET prize_takeovers = $1,
         next_prize = $2,
         champion_account_id = $3,
         updated_at = now()
     WHERE id = 1`,
    [
      FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS - 1,
      figaChampionPrizeCap(),
      b,
    ],
  );
  // Give A a higher published score so they can take #1 at the capped prize.
  await pool.query(
    `UPDATE figa_player
     SET best_score = $2, published = true, updated_at = now()
     WHERE account_id = $1`,
    [a, submitB.score + 1_000_000],
  );
  clearFigaRateLimitsForTests();
  const pubCap = await publishFigaScore(a);
  assert(pubCap.becameChampion === true, "A takes #1 at prize cap");
  assert(
    pubCap.prizePaid === figaChampionPrizeCap(),
    `capped prize paid (got ${pubCap.prizePaid})`,
  );
  assert(
    pubCap.nextChampionPrize === figaChampionPrizeCap(),
    "next prize stays at cap after 15th",
  );
  {
    const { rows } = await pool.query<{
      prize_takeovers: number;
      next_prize: string;
    }>(`SELECT prize_takeovers, next_prize::text FROM figa_meta WHERE id = 1`);
    assert(
      rows[0]!.prize_takeovers === FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS,
      "takeovers = 15 after capped payout",
    );
    assert(
      rows[0]!.next_prize === figaChampionPrizeCap(),
      "meta next_prize frozen at cap",
    );
  }

  console.log("figa smoke OK");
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
