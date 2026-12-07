/**
 * F.I.G.A. server: run seeds, deterministic score validation, leaderboard,
 * and champion prize (×10 per takeover, paid once when taking #1).
 */
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  FIGA_CHAMPION_PRIZE_START,
  FIGA_MAX_LEVEL,
  FIGA_RUN_TTL_MS,
  FIGA_SUBMIT_MIN_INTERVAL_MS,
  figaChampionPrizeAfterTakeovers,
  replayFigaRun,
  validateFigaInputEvents,
  type FigaInputEvent,
  type FigaLeaderboardEntry,
  type FigaPublishResponse,
  type FigaStartRunResponse,
  type FigaStatusResponse,
  type FigaSubmitRunResponse,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "./ledger.js";
import { isAppInstalled } from "./store.js";

const LEADERBOARD_TOP = 20;
const lastSubmitAt = new Map<string, number>();

export function clearFigaRateLimitsForTests(): void {
  lastSubmitAt.clear();
}

function figaError(
  message: string,
  statusCode: number,
  code: string,
): Error & { statusCode: number; code: string } {
  return Object.assign(new Error(message), { statusCode, code });
}

async function requireFigaInstalled(accountId: string): Promise<void> {
  const ok = await isAppInstalled(accountId, "figa");
  if (!ok) {
    throw figaError("Install F.I.G.A. from the Store first", 403, "NOT_INSTALLED");
  }
}

async function ensurePlayerRow(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO figa_player (account_id) VALUES ($1)
     ON CONFLICT DO NOTHING`,
    [accountId],
  );
}

async function ensureMeta(client: PoolClient): Promise<void> {
  await client.query(
    `INSERT INTO figa_meta (id, next_prize, prize_takeovers)
     VALUES (1, $1, 0)
     ON CONFLICT (id) DO NOTHING`,
    [String(FIGA_CHAMPION_PRIZE_START)],
  );
}

async function loadLeaderboard(
  accountId: string,
): Promise<{
  entries: FigaLeaderboardEntry[];
  selfRank: number | null;
  championAccountId: string | null;
}> {
  const { rows: top } = await pool.query<{
    account_id: string;
    nick: string;
    best_score: string;
  }>(
    `SELECT p.account_id, COALESCE(u.nick, 'player') AS nick, p.best_score::text
     FROM figa_player p
     LEFT JOIN userfaces_profiles u ON u.account_id = p.account_id
     WHERE p.published = TRUE AND p.best_score > 0
     ORDER BY p.best_score DESC, p.updated_at ASC, p.account_id ASC
     LIMIT $1`,
    [LEADERBOARD_TOP],
  );

  const { rows: metaRows } = await pool.query<{
    champion_account_id: string | null;
  }>(`SELECT champion_account_id FROM figa_meta WHERE id = 1`);
  const championAccountId = metaRows[0]?.champion_account_id ?? null;

  const entries: FigaLeaderboardEntry[] = top.map((row, i) => ({
    rank: i + 1,
    nick: row.nick,
    score: Number(row.best_score),
    isSelf: row.account_id === accountId,
    champion: row.account_id === championAccountId && i === 0,
  }));

  const { rows: selfRows } = await pool.query<{
    best_score: string;
    published: boolean;
  }>(
    `SELECT best_score::text, published FROM figa_player WHERE account_id = $1`,
    [accountId],
  );
  const self = selfRows[0];
  let selfRank: number | null = null;
  if (self?.published && Number(self.best_score) > 0) {
    const inTop = entries.find((e) => e.isSelf);
    if (inTop) {
      selfRank = inTop.rank;
    } else {
      const { rows: rankRows } = await pool.query<{ rank: string }>(
        `SELECT 1 + COUNT(*)::text AS rank
         FROM figa_player
         WHERE published = TRUE
           AND best_score > 0
           AND (
             best_score > $2::bigint
             OR (best_score = $2::bigint AND updated_at < (
               SELECT updated_at FROM figa_player WHERE account_id = $1
             ))
             OR (best_score = $2::bigint AND updated_at = (
               SELECT updated_at FROM figa_player WHERE account_id = $1
             ) AND account_id < $1)
           )`,
        [accountId, self.best_score],
      );
      selfRank = Number(rankRows[0]?.rank ?? 0) || null;
      if (selfRank != null) {
        entries.push({
          rank: selfRank,
          nick: "You",
          score: Number(self.best_score),
          isSelf: true,
          champion: false,
        });
        // Resolve own nick
        const { rows: nickRows } = await pool.query<{ nick: string }>(
          `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
          [accountId],
        );
        const last = entries[entries.length - 1]!;
        last.nick = nickRows[0]?.nick ?? "You";
      }
    }
  }

  return { entries, selfRank, championAccountId };
}

export async function getFigaStatus(
  accountId: string,
): Promise<FigaStatusResponse> {
  const installed = await isAppInstalled(accountId, "figa");
  if (!installed) {
    const { rows: metaRows } = await pool.query<{
      next_prize: string;
      prize_takeovers: number;
    }>(`SELECT next_prize, prize_takeovers FROM figa_meta WHERE id = 1`);
    return {
      installed: false,
      bestScore: 0,
      published: false,
      hasChampionBadge: false,
      isCurrentChampion: false,
      nextChampionPrize:
        metaRows[0]?.next_prize ?? String(FIGA_CHAMPION_PRIZE_START),
      championPrizeTakeovers: metaRows[0]?.prize_takeovers ?? 0,
      seenTutorial: false,
      leaderboard: [],
      selfRank: null,
    };
  }

  const client = await pool.connect();
  try {
    await ensurePlayerRow(client, accountId);
    await ensureMeta(client);
  } finally {
    client.release();
  }

  const { rows } = await pool.query<{
    best_score: string;
    published: boolean;
    has_champion_badge: boolean;
    seen_tutorial: boolean;
  }>(
    `SELECT best_score::text, published, has_champion_badge, seen_tutorial
     FROM figa_player WHERE account_id = $1`,
    [accountId],
  );
  const row = rows[0]!;
  const { rows: metaRows } = await pool.query<{
    next_prize: string;
    prize_takeovers: number;
    champion_account_id: string | null;
  }>(
    `SELECT next_prize, prize_takeovers, champion_account_id
     FROM figa_meta WHERE id = 1`,
  );
  const meta = metaRows[0]!;
  const { entries, selfRank } = await loadLeaderboard(accountId);

  return {
    installed: true,
    bestScore: Number(row.best_score),
    published: row.published,
    hasChampionBadge: row.has_champion_badge,
    isCurrentChampion: meta.champion_account_id === accountId,
    nextChampionPrize: meta.next_prize,
    championPrizeTakeovers: meta.prize_takeovers,
    seenTutorial: row.seen_tutorial,
    leaderboard: entries,
    selfRank,
  };
}

export async function markFigaTutorialSeen(accountId: string): Promise<void> {
  await requireFigaInstalled(accountId);
  await pool.query(
    `INSERT INTO figa_player (account_id, seen_tutorial)
     VALUES ($1, TRUE)
     ON CONFLICT (account_id) DO UPDATE
       SET seen_tutorial = TRUE, updated_at = now()`,
    [accountId],
  );
}

export async function startFigaRun(
  accountId: string,
): Promise<FigaStartRunResponse> {
  await requireFigaInstalled(accountId);
  const runId = randomUUID();
  const seed = (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
  const expiresAt = new Date(Date.now() + FIGA_RUN_TTL_MS);
  await pool.query(
    `INSERT INTO figa_runs (id, account_id, seed, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [runId, accountId, seed, expiresAt.toISOString()],
  );
  return {
    runId,
    seed,
    expiresAt: expiresAt.toISOString(),
  };
}

function enforceSubmitRate(accountId: string): void {
  const now = Date.now();
  const prev = lastSubmitAt.get(accountId) ?? 0;
  if (now - prev < FIGA_SUBMIT_MIN_INTERVAL_MS) {
    throw figaError("Slow down", 429, "RATE_LIMIT");
  }
  lastSubmitAt.set(accountId, now);
}

export async function submitFigaRun(
  accountId: string,
  runId: string,
  fightLogs: FigaInputEvent[][],
): Promise<FigaSubmitRunResponse> {
  await requireFigaInstalled(accountId);
  enforceSubmitRate(accountId);

  if (!Array.isArray(fightLogs) || fightLogs.length === 0) {
    throw figaError("Empty run", 400, "EMPTY_RUN");
  }
  if (fightLogs.length > FIGA_MAX_LEVEL) {
    throw figaError("Too many fights", 400, "TOO_MANY_FIGHTS");
  }
  for (const log of fightLogs) {
    const err = validateFigaInputEvents(log);
    if (err) throw figaError(err, 400, "BAD_INPUT");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensurePlayerRow(client, accountId);

    const { rows: runRows } = await client.query<{
      seed: string;
      expires_at: Date;
      consumed_at: Date | null;
      account_id: string;
    }>(
      `SELECT seed::text, expires_at, consumed_at, account_id
       FROM figa_runs WHERE id = $1 FOR UPDATE`,
      [runId],
    );
    const run = runRows[0];
    if (!run || run.account_id !== accountId) {
      throw figaError("Unknown run", 404, "RUN_NOT_FOUND");
    }
    if (run.consumed_at) {
      throw figaError("Run already submitted", 409, "RUN_CONSUMED");
    }
    if (run.expires_at.getTime() < Date.now()) {
      throw figaError("Run expired", 400, "RUN_EXPIRED");
    }

    const seed = Number(run.seed) >>> 0;
    const replay = replayFigaRun({ seed, fightLogs });
    // Accept only what the server sim produced (includes speed bonus).
    const score = replay.score;

    const { rows: playerRows } = await client.query<{
      best_score: string;
    }>(
      `SELECT best_score::text FROM figa_player
       WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const prevBest = Number(playerRows[0]?.best_score ?? 0);
    const personalBest = score > prevBest;
    const bestScore = personalBest ? score : prevBest;

    if (personalBest) {
      await client.query(
        `UPDATE figa_player
         SET best_score = $2,
             last_submit_at = now(),
             updated_at = now()
         WHERE account_id = $1`,
        [accountId, score],
      );
    } else {
      await client.query(
        `UPDATE figa_player
         SET last_submit_at = now(), updated_at = now()
         WHERE account_id = $1`,
        [accountId],
      );
    }

    await client.query(
      `UPDATE figa_runs SET consumed_at = now() WHERE id = $1`,
      [runId],
    );

    await client.query("COMMIT");
    return {
      ok: true,
      levelsCleared: replay.levelsCleared,
      score,
      bestScore,
      personalBest,
      fights: replay.fights,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Publish (or keep published) the personal best on the leaderboard.
 * Paying the champion prize happens only when this account newly becomes #1.
 */
export async function publishFigaScore(
  accountId: string,
): Promise<FigaPublishResponse> {
  await requireFigaInstalled(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensurePlayerRow(client, accountId);
    await ensureMeta(client);

    const { rows: playerRows } = await client.query<{
      best_score: string;
      published: boolean;
      has_champion_badge: boolean;
    }>(
      `SELECT best_score::text, published, has_champion_badge
       FROM figa_player WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const player = playerRows[0]!;
    const bestScore = Number(player.best_score);
    if (bestScore <= 0) {
      throw figaError("Play a match before publishing", 400, "NO_SCORE");
    }

    await client.query(
      `UPDATE figa_player
       SET published = TRUE, updated_at = now()
       WHERE account_id = $1`,
      [accountId],
    );

    const { rows: metaRows } = await client.query<{
      champion_account_id: string | null;
      prize_takeovers: number;
      next_prize: string;
    }>(
      `SELECT champion_account_id, prize_takeovers, next_prize
       FROM figa_meta WHERE id = 1 FOR UPDATE`,
    );
    const meta = metaRows[0]!;

    const { rows: topRows } = await client.query<{ account_id: string }>(
      `SELECT account_id
       FROM figa_player
       WHERE published = TRUE AND best_score > 0
       ORDER BY best_score DESC, updated_at ASC, account_id ASC
       LIMIT 1`,
    );
    const topId = topRows[0]?.account_id ?? null;

    let becameChampion = false;
    let prizePaid: string | null = null;
    let hasChampionBadge = player.has_champion_badge;
    let nextPrize = meta.next_prize;
    let takeovers = meta.prize_takeovers;

    if (topId === accountId && meta.champion_account_id !== accountId) {
      // New #1 (not a self-improve while already champion).
      becameChampion = true;
      // Cap growth after the 15th takeover; always pay a safe integer.
      const prize = figaChampionPrizeAfterTakeovers(meta.prize_takeovers);
      const prizeNumber = Number(prize);
      if (!Number.isSafeInteger(prizeNumber) || prizeNumber <= 0) {
        // Should be unreachable with FIGA_CHAMPION_PRIZE_GROW_TAKEOVERS = 15.
        throw figaError(
          "Champion prize is too large to pay safely",
          500,
          "PRIZE_OVERFLOW",
        );
      }

      await applyMoneyDelta(
        client,
        accountId,
        prizeNumber,
        "figa_champion",
        "F.I.G.A. arena champion prize",
      );
      prizePaid = prize;
      hasChampionBadge = true;
      takeovers = meta.prize_takeovers + 1;
      nextPrize = figaChampionPrizeAfterTakeovers(takeovers);

      await client.query(
        `UPDATE figa_player
         SET has_champion_badge = TRUE, updated_at = now()
         WHERE account_id = $1`,
        [accountId],
      );
      await client.query(
        `UPDATE figa_meta
         SET champion_account_id = $1,
             prize_takeovers = $2,
             next_prize = $3,
             updated_at = now()
         WHERE id = 1`,
        [accountId, takeovers, nextPrize],
      );
    }

    await client.query("COMMIT");

    const { selfRank } = await loadLeaderboard(accountId);
    return {
      ok: true,
      published: true,
      bestScore,
      selfRank,
      becameChampion,
      prizePaid,
      hasChampionBadge,
      nextChampionPrize: nextPrize,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Unpublish without touching scores or champion state. */
export async function unpublishFigaScore(
  accountId: string,
): Promise<FigaPublishResponse> {
  await requireFigaInstalled(accountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensurePlayerRow(client, accountId);
    await ensureMeta(client);

    const { rows: playerRows } = await client.query<{
      best_score: string;
      has_champion_badge: boolean;
    }>(
      `SELECT best_score::text, has_champion_badge
       FROM figa_player WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const player = playerRows[0]!;

    await client.query(
      `UPDATE figa_player
       SET published = FALSE, updated_at = now()
       WHERE account_id = $1`,
      [accountId],
    );

    const { rows: metaRows } = await client.query<{
      champion_account_id: string | null;
      next_prize: string;
      prize_takeovers: number;
    }>(
      `SELECT champion_account_id, next_prize, prize_takeovers
       FROM figa_meta WHERE id = 1 FOR UPDATE`,
    );
    const meta = metaRows[0]!;

    // If the champion hides, crown the next published score (no prize).
    if (meta.champion_account_id === accountId) {
      const { rows: nextTop } = await client.query<{ account_id: string }>(
        `SELECT account_id
         FROM figa_player
         WHERE published = TRUE AND best_score > 0 AND account_id <> $1
         ORDER BY best_score DESC, updated_at ASC, account_id ASC
         LIMIT 1`,
        [accountId],
      );
      await client.query(
        `UPDATE figa_meta
         SET champion_account_id = $1, updated_at = now()
         WHERE id = 1`,
        [nextTop[0]?.account_id ?? null],
      );
    }

    await client.query("COMMIT");
    return {
      ok: true,
      published: false,
      bestScore: Number(player.best_score),
      selfRank: null,
      becameChampion: false,
      prizePaid: null,
      hasChampionBadge: player.has_champion_badge,
      nextChampionPrize: meta.next_prize,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
