/**
 * Local smoke for F.I.G.A.: free Store install, deterministic submit,
 * champion prize ×10 idempotent.
 */
import "dotenv/config";
import {
  FIGA_ARENA_WIDTH,
  FIGA_ATTACK_RANGE,
  FIGA_FIGHTER_HALF,
  FIGA_MAX_FIGHT_TICKS,
  FIGA_PRICE,
  createFigaFight,
  figaMulberry32,
  figaScoreForClearedLevels,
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

function autoWinFight(seed: number, level: number): FigaInputEvent[] {
  const log = tryAutoWinFight(seed, level);
  assert(log, `auto-win failed on level ${level}`);
  return log!;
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

  // Player A clears 2 fights
  const runA = await startWinnableRun(a, 2);
  const submitA = await submitFigaRun(a, runA.runId, runA.logs);
  assert(submitA.levelsCleared === 2, `A cleared 2 (got ${submitA.levelsCleared})`);
  assert(
    submitA.score === figaScoreForClearedLevels(2),
    `A score 300 (got ${submitA.score})`,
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
  const submitA2 = await submitFigaRun(a, runA2.runId, runA2.logs);
  assert(submitA2.levelsCleared === 3, "A cleared 3");
  assert(submitA2.score === 600, "A score 600");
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
  const submitB = await submitFigaRun(b, runB.runId, runB.logs);
  assert(submitB.score === 1000, `B score 1000 (got ${submitB.score})`);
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
