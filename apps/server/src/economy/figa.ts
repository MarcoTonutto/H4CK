/**
 * F.I.G.A. server: run seeds, deterministic score validation, leaderboard,
 * and fixed champion prize (paid once when first place changes hands).
 * Best scores always appear on the leaderboard (no publish switch).
 */
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import {
  FIGA_CHAMPION_PRIZE,
  FIGA_LEADERBOARD_TOP,
  FIGA_MAX_LEVEL,
  FIGA_REPLAY_MAX_MS,
  FIGA_RUN_CLEANUP_CONSUMED_AFTER_MS,
  FIGA_RUN_CLEANUP_EXPIRED_AFTER_MS,
  FIGA_RUN_TTL_MS,
  FIGA_STARTS_PER_ACCOUNT_PER_DAY,
  FIGA_STARTS_PER_ACCOUNT_PER_HOUR,
  FIGA_STARTS_PER_IP_PER_DAY,
  FIGA_STARTS_PER_IP_PER_HOUR,
  FIGA_SUBMIT_BODY_MAX_BYTES,
  FIGA_SUBMIT_MIN_INTERVAL_MS,
  figaChampionPrizeAmount,
  figaExpectedDurationMs,
  figaScoreCmp,
  figaTimingVerdict,
  replayFigaRun,
  validateFigaInputEvents,
  type FigaAuditKind,
  type FigaInputEvent,
  type FigaLeaderboardEntry,
  type FigaStartRunResponse,
  type FigaStatusResponse,
  type FigaSubmitRunResponse,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { redis } from "../redis.js";
import { applyMoneyDelta } from "./ledger.js";
import { isAppInstalled } from "./store.js";

const lastSubmitAt = new Map<string, number>();

export async function clearFigaRateLimitsForTests(): Promise<void> {
  lastSubmitAt.clear();
  try {
    const keys = await redis.keys("figa:submit:*");
    if (keys.length > 0) await redis.del(...keys);
  } catch {
    /* Redis optional in tests */
  }
}

function figaError(
  message: string,
  statusCode: number,
  code: string,
): Error & { statusCode: number; code: string } {
  return Object.assign(new Error(message), { statusCode, code });
}

function isFigaCodedError(
  err: unknown,
  code: string,
): boolean {
  return Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === code,
  );
}

export function normalizeFigaClientIp(raw: string | undefined | null): string {
  let ip = (raw ?? "").trim().toLowerCase();
  if (ip.startsWith("::ffff:")) ip = ip.slice("::ffff:".length);
  if (!ip) return "unknown";
  if (ip.length > 45) return ip.slice(0, 45);
  return ip;
}

function runTokensEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

async function countFigaStarts(
  client: PoolClient,
  whereSql: string,
  params: unknown[],
): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM figa_runs WHERE ${whereSql}`,
    params,
  );
  return Number(rows[0]?.n ?? 0);
}

async function enforceStartCaps(
  client: PoolClient,
  accountId: string,
  ip: string,
): Promise<void> {
  const accountHour = await countFigaStarts(
    client,
    `account_id = $1 AND created_at > now() - interval '1 hour'`,
    [accountId],
  );
  if (accountHour >= FIGA_STARTS_PER_ACCOUNT_PER_HOUR) {
    throw figaError(
      "Too many arena starts from this account. Try again later.",
      429,
      "START_CAP_ACCOUNT",
    );
  }
  const accountDay = await countFigaStarts(
    client,
    `account_id = $1 AND created_at > now() - interval '24 hours'`,
    [accountId],
  );
  if (accountDay >= FIGA_STARTS_PER_ACCOUNT_PER_DAY) {
    throw figaError(
      "Too many arena starts from this account. Try again later.",
      429,
      "START_CAP_ACCOUNT",
    );
  }
  const ipHour = await countFigaStarts(
    client,
    `client_ip = $1 AND created_at > now() - interval '1 hour'`,
    [ip],
  );
  if (ipHour >= FIGA_STARTS_PER_IP_PER_HOUR) {
    throw figaError(
      "Too many arena starts from this network. Try again later.",
      429,
      "START_CAP_IP",
    );
  }
  const ipDay = await countFigaStarts(
    client,
    `client_ip = $1 AND created_at > now() - interval '24 hours'`,
    [ip],
  );
  if (ipDay >= FIGA_STARTS_PER_IP_PER_DAY) {
    throw figaError(
      "Too many arena starts from this network. Try again later.",
      429,
      "START_CAP_IP",
    );
  }
}

async function writeFigaAudit(
  client: PoolClient,
  opts: {
    accountId: string;
    runId: string | null;
    kind: FigaAuditKind;
    score: string;
    levelsCleared: number;
    elapsedMs: number;
    ticksSimulated: number;
    detail?: Record<string, unknown>;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO figa_audit_log (
       account_id, run_id, kind, score, levels_cleared,
       elapsed_ms, ticks_simulated, detail
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      opts.accountId,
      opts.runId,
      opts.kind,
      opts.score,
      opts.levelsCleared,
      opts.elapsedMs,
      opts.ticksSimulated,
      JSON.stringify(opts.detail ?? {}),
    ],
  );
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
    [figaChampionPrizeAmount()],
  );
  // Keep stored next_prize aligned with the fixed prize (legacy ×10 rows).
  await client.query(
    `UPDATE figa_meta SET next_prize = $1 WHERE id = 1 AND next_prize IS DISTINCT FROM $1`,
    [figaChampionPrizeAmount()],
  );
}

/**
 * If the stored champion closed their account, crown the current living #1
 * without paying the prize again. The prize is paid only when a living
 * player takes first place with a new score.
 */
export async function recrownFigaChampionIfClosed(
  client?: PoolClient,
): Promise<void> {
  if (!client) {
    const own = await pool.connect();
    try {
      await own.query("BEGIN");
      await recrownFigaChampionIfClosed(own);
      await own.query("COMMIT");
    } catch (err) {
      await own.query("ROLLBACK");
      throw err;
    } finally {
      own.release();
    }
    return;
  }

  await ensureMeta(client);
  const { rows: metaRows } = await client.query<{
    champion_account_id: string | null;
  }>(
    `SELECT champion_account_id FROM figa_meta WHERE id = 1 FOR UPDATE`,
  );
  const championId = metaRows[0]?.champion_account_id ?? null;
  if (championId) {
    const { rows: champRows } = await client.query<{
      anonymized_at: Date | null;
      is_npc: boolean;
    }>(
      `SELECT anonymized_at, is_npc FROM accounts WHERE id = $1`,
      [championId],
    );
    const champ = champRows[0];
    if (champ && !champ.anonymized_at && !champ.is_npc) return;
  } else {
    return;
  }

  const { rows: topRows } = await client.query<{ account_id: string }>(
    `SELECT p.account_id
     FROM figa_player p
     JOIN accounts a ON a.id = p.account_id
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
     WHERE p.best_score > 0
     ORDER BY p.best_score DESC, p.updated_at ASC, p.account_id ASC
     LIMIT 1`,
  );
  const topId = topRows[0]?.account_id ?? null;
  await client.query(
    `UPDATE figa_meta
     SET champion_account_id = $1, updated_at = now()
     WHERE id = 1`,
    [topId],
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
     JOIN accounts a ON a.id = p.account_id
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
     LEFT JOIN userfaces_profiles u ON u.account_id = p.account_id
     WHERE p.best_score > 0
     ORDER BY p.best_score DESC, p.updated_at ASC, p.account_id ASC
     LIMIT $1`,
    [FIGA_LEADERBOARD_TOP],
  );

  const { rows: metaRows } = await pool.query<{
    champion_account_id: string | null;
  }>(`SELECT champion_account_id FROM figa_meta WHERE id = 1`);
  const championAccountId = metaRows[0]?.champion_account_id ?? null;

  const entries: FigaLeaderboardEntry[] = top.map((row, i) => ({
    rank: i + 1,
    nick: row.nick,
    score: row.best_score,
    isSelf: row.account_id === accountId,
    champion: row.account_id === championAccountId && i === 0,
  }));

  const { rows: selfRows } = await pool.query<{
    best_score: string;
  }>(
    `SELECT best_score::text FROM figa_player WHERE account_id = $1`,
    [accountId],
  );
  const self = selfRows[0];
  let selfRank: number | null = null;
  if (self && figaScoreCmp(self.best_score, "0") > 0) {
    const inTop = entries.find((e) => e.isSelf);
    if (inTop) {
      selfRank = inTop.rank;
    } else {
      const { rows: rankRows } = await pool.query<{ rank: string }>(
        `SELECT 1 + COUNT(*)::text AS rank
         FROM figa_player p
         JOIN accounts a ON a.id = p.account_id
           AND a.is_npc = FALSE
           AND a.anonymized_at IS NULL
         WHERE p.best_score > 0
           AND (
             p.best_score > $2::numeric
             OR (p.best_score = $2::numeric AND p.updated_at < (
               SELECT updated_at FROM figa_player WHERE account_id = $1
             ))
             OR (p.best_score = $2::numeric AND p.updated_at = (
               SELECT updated_at FROM figa_player WHERE account_id = $1
             ) AND p.account_id < $1)
           )`,
        [accountId, self.best_score],
      );
      selfRank = Number(rankRows[0]?.rank ?? 0) || null;
      if (selfRank != null) {
        entries.push({
          rank: selfRank,
          nick: "You",
          score: self.best_score,
          isSelf: true,
          champion: false,
        });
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

/**
 * If this account is the new #1 (and was not already champion), pay the
 * prize once and crown them. Mutates DB inside the open transaction.
 */
async function maybePayChampionPrize(
  client: PoolClient,
  accountId: string,
  hasChampionBadge: boolean,
): Promise<{
  becameChampion: boolean;
  prizePaid: string | null;
  hasChampionBadge: boolean;
  nextPrize: string;
}> {
  await ensureMeta(client);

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
    `SELECT p.account_id
     FROM figa_player p
     JOIN accounts a ON a.id = p.account_id
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
     WHERE p.best_score > 0
     ORDER BY p.best_score DESC, p.updated_at ASC, p.account_id ASC
     LIMIT 1`,
  );
  const topId = topRows[0]?.account_id ?? null;

  let becameChampion = false;
  let prizePaid: string | null = null;
  let badge = hasChampionBadge;
  const nextPrize = figaChampionPrizeAmount();

  // Pay only when #1 changes hands (not when the current champion improves).
  if (topId === accountId && meta.champion_account_id !== accountId) {
    becameChampion = true;
    const prizeNumber = FIGA_CHAMPION_PRIZE;

    await applyMoneyDelta(
      client,
      accountId,
      prizeNumber,
      "figa_champion",
      "F.I.G.A. arena champion prize",
    );
    prizePaid = nextPrize;
    badge = true;
    const takeovers = meta.prize_takeovers + 1;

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

  return {
    becameChampion,
    prizePaid,
    hasChampionBadge: badge,
    nextPrize,
  };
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
      bestScore: "0",
      hasChampionBadge: false,
      isCurrentChampion: false,
      nextChampionPrize: figaChampionPrizeAmount(),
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
    has_champion_badge: boolean;
    seen_tutorial: boolean;
  }>(
    `SELECT best_score::text, has_champion_badge, seen_tutorial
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
  await recrownFigaChampionIfClosed();
  const { rows: metaAfter } = await pool.query<{
    next_prize: string;
    prize_takeovers: number;
    champion_account_id: string | null;
  }>(
    `SELECT next_prize, prize_takeovers, champion_account_id
     FROM figa_meta WHERE id = 1`,
  );
  const liveMeta = metaAfter[0] ?? meta;
  const { entries, selfRank } = await loadLeaderboard(accountId);

  return {
    installed: true,
    bestScore: row.best_score,
    hasChampionBadge: row.has_champion_badge,
    isCurrentChampion: liveMeta.champion_account_id === accountId,
    nextChampionPrize: figaChampionPrizeAmount(),
    championPrizeTakeovers: liveMeta.prize_takeovers,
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
  clientIp = "unknown",
): Promise<FigaStartRunResponse> {
  await requireFigaInstalled(accountId);
  const ip = normalizeFigaClientIp(clientIp);
  const runId = randomUUID();
  const runToken = randomBytes(32).toString("hex");
  const seed = (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
  const expiresAt = new Date(Date.now() + FIGA_RUN_TTL_MS);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await enforceStartCaps(client, accountId, ip);
    // One active run per player: previous open sessions cannot be submitted.
    await client.query(
      `UPDATE figa_runs
       SET consumed_at = now()
       WHERE account_id = $1 AND consumed_at IS NULL`,
      [accountId],
    );
    await client.query(
      `INSERT INTO figa_runs
         (id, account_id, seed, run_token, client_ip, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [runId, accountId, seed, runToken, ip, expiresAt.toISOString()],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return {
    runId,
    runToken,
    seed,
    expiresAt: expiresAt.toISOString(),
  };
}

async function enforceSubmitRate(accountId: string): Promise<void> {
  const now = Date.now();
  const prev = lastSubmitAt.get(accountId) ?? 0;
  if (now - prev < FIGA_SUBMIT_MIN_INTERVAL_MS) {
    throw figaError("Slow down", 429, "RATE_LIMIT");
  }
  try {
    const key = `figa:submit:${accountId}`;
    const ok = await redis.set(
      key,
      "1",
      "PX",
      FIGA_SUBMIT_MIN_INTERVAL_MS,
      "NX",
    );
    if (ok !== "OK") {
      throw figaError("Slow down", 429, "RATE_LIMIT");
    }
  } catch (err) {
    if (isFigaCodedError(err, "RATE_LIMIT")) throw err;
    // Redis down: in-memory map still applies on this process.
  }
  lastSubmitAt.set(accountId, now);
}

function assertFightLogsPayload(fightLogs: FigaInputEvent[][]): void {
  if (!Array.isArray(fightLogs) || fightLogs.length === 0) {
    throw figaError("Empty run", 400, "EMPTY_RUN");
  }
  if (fightLogs.length > FIGA_MAX_LEVEL) {
    throw figaError("Too many fights", 400, "TOO_MANY_FIGHTS");
  }
  const bytes = Buffer.byteLength(JSON.stringify(fightLogs), "utf8");
  if (bytes > FIGA_SUBMIT_BODY_MAX_BYTES) {
    throw figaError("Fight log is too large.", 413, "PAYLOAD_TOO_LARGE");
  }
  for (const log of fightLogs) {
    const err = validateFigaInputEvents(log);
    if (err) throw figaError(err, 400, "BAD_INPUT");
  }
}

export async function submitFigaRun(
  accountId: string,
  runId: string,
  fightLogs: FigaInputEvent[][],
  runToken: string,
): Promise<FigaSubmitRunResponse> {
  await requireFigaInstalled(accountId);
  await enforceSubmitRate(accountId);
  assertFightLogsPayload(fightLogs);
  if (typeof runToken !== "string" || runToken.length < 16) {
    throw figaError("Run token required", 400, "RUN_TOKEN");
  }

  const client = await pool.connect();
  let seed = 0;
  let createdAtMs = 0;
  try {
    await client.query("BEGIN");
    await ensurePlayerRow(client, accountId);
    await ensureMeta(client);

    const { rows: runRows } = await client.query<{
      seed: string;
      expires_at: Date;
      consumed_at: Date | null;
      account_id: string;
      run_token: string;
      created_at: Date;
    }>(
      `SELECT seed::text, expires_at, consumed_at, account_id,
              run_token, created_at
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
    if (!runTokensEqual(runToken, run.run_token)) {
      throw figaError("Unknown run", 404, "RUN_NOT_FOUND");
    }

    seed = Number(run.seed) >>> 0;
    createdAtMs = run.created_at.getTime();

    // Burn the session even if replay or timing later fails, so a bot
    // cannot wait and retry the same precomputed log.
    await client.query(
      `UPDATE figa_runs SET consumed_at = now() WHERE id = $1`,
      [runId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    client.release();
    throw err;
  }

  let replay;
  try {
    replay = replayFigaRun({
      seed,
      fightLogs,
      deadlineMs: FIGA_REPLAY_MAX_MS,
    });
  } catch (err) {
    client.release();
    throw err;
  }

  const elapsedMs = Math.max(0, Date.now() - createdAtMs);
  const expectedMs = figaExpectedDurationMs(replay.ticksSimulated);
  const timing = replay.timedOut
    ? "impossible"
    : figaTimingVerdict(elapsedMs, replay.ticksSimulated);

  try {
    await client.query("BEGIN");
    await ensurePlayerRow(client, accountId);
    await ensureMeta(client);

    if (replay.timedOut) {
      await writeFigaAudit(client, {
        accountId,
        runId,
        kind: "replay_timeout",
        score: "0",
        levelsCleared: 0,
        elapsedMs,
        ticksSimulated: replay.ticksSimulated,
        detail: { expectedMs, replayMaxMs: FIGA_REPLAY_MAX_MS },
      });
      await client.query("COMMIT");
      throw figaError("Arena simulation took too long.", 503, "REPLAY_TIMEOUT");
    }

    if (timing === "impossible") {
      await writeFigaAudit(client, {
        accountId,
        runId,
        kind: "impossible_timing",
        score: replay.score,
        levelsCleared: replay.levelsCleared,
        elapsedMs,
        ticksSimulated: replay.ticksSimulated,
        detail: { expectedMs },
      });
      await client.query("COMMIT");
      throw figaError(
        "This fight log does not match the time spent.",
        400,
        "IMPOSSIBLE_TIMING",
      );
    }

    const score = replay.score;
    const { rows: playerRows } = await client.query<{
      best_score: string;
      has_champion_badge: boolean;
    }>(
      `SELECT best_score::text, has_champion_badge FROM figa_player
       WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const prevBest = playerRows[0]?.best_score ?? "0";
    const hasBadge = playerRows[0]?.has_champion_badge ?? false;
    const personalBest = figaScoreCmp(score, prevBest) > 0;
    const bestScore = personalBest ? score : prevBest;

    if (personalBest) {
      await client.query(
        `UPDATE figa_player
         SET best_score = $2::numeric,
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

    const suspect = timing === "suspect";
    if (suspect) {
      await writeFigaAudit(client, {
        accountId,
        runId,
        kind: "suspect_timing",
        score,
        levelsCleared: replay.levelsCleared,
        elapsedMs,
        ticksSimulated: replay.ticksSimulated,
        detail: {
          expectedMs,
          personalBest,
          championPrizeWithheld: true,
        },
      });
    }

    // Prize and crown only when timing is clean. Suspect scores stay on the
    // board and are never removed.
    await recrownFigaChampionIfClosed(client);
    const prize = suspect
      ? {
          becameChampion: false,
          prizePaid: null,
          hasChampionBadge: hasBadge,
          nextPrize: figaChampionPrizeAmount(),
        }
      : await maybePayChampionPrize(client, accountId, hasBadge);

    await client.query("COMMIT");

    try {
      const { maybeGrantAmarketPlayDrop } = await import("./amarket.js");
      await maybeGrantAmarketPlayDrop(accountId, "figa");
    } catch {
      /* Amarket optional / pre-migration */
    }

    const { selfRank } = await loadLeaderboard(accountId);
    return {
      ok: true,
      levelsCleared: replay.levelsCleared,
      score,
      bestScore,
      personalBest,
      fights: replay.fights,
      becameChampion: prize.becameChampion,
      prizePaid: prize.prizePaid,
      hasChampionBadge: prize.hasChampionBadge,
      nextChampionPrize: prize.nextPrize,
      selfRank,
    };
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* idle after a committed reject path */
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Drop old consumed / expired run rows so start spam cannot fill the table.
 * Player scores in figa_player are never touched.
 */
export async function cleanupExpiredFigaRuns(): Promise<number> {
  const { rows } = await pool.query<{ n: string }>(
    `WITH deleted AS (
       DELETE FROM figa_runs
       WHERE
         (
           consumed_at IS NOT NULL
           AND consumed_at < now() - ($1 * interval '1 millisecond')
         )
         OR (
           consumed_at IS NULL
           AND expires_at < now() - ($2 * interval '1 millisecond')
         )
       RETURNING 1
     )
     SELECT COUNT(*)::text AS n FROM deleted`,
    [
      FIGA_RUN_CLEANUP_CONSUMED_AFTER_MS,
      FIGA_RUN_CLEANUP_EXPIRED_AFTER_MS,
    ],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function listFigaAuditForAdmin(
  accountId: string,
  limit = 40,
): Promise<
  Array<{
    id: string;
    kind: string;
    score: string;
    levelsCleared: number;
    elapsedMs: number;
    ticksSimulated: number;
    detail: unknown;
    createdAt: string;
  }>
> {
  const { rows } = await pool.query<{
    id: string;
    kind: string;
    score: string;
    levels_cleared: number;
    elapsed_ms: number;
    ticks_simulated: number;
    detail: unknown;
    created_at: Date;
  }>(
    `SELECT id, kind, score, levels_cleared, elapsed_ms, ticks_simulated,
            detail, created_at
     FROM figa_audit_log
     WHERE account_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [accountId, Math.min(200, Math.max(1, limit))],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    score: r.score,
    levelsCleared: r.levels_cleared,
    elapsedMs: r.elapsed_ms,
    ticksSimulated: r.ticks_simulated,
    detail: r.detail,
    createdAt: r.created_at.toISOString(),
  }));
}

/** Tests only: pretend this run started `elapsedMs` ago. */
export async function ageFigaRunForTests(
  runId: string,
  elapsedMs: number,
): Promise<void> {
  await pool.query(
    `UPDATE figa_runs
     SET created_at = now() - ($2 * interval '1 millisecond')
     WHERE id = $1`,
    [runId, Math.max(0, elapsedMs)],
  );
}
