/**
 * Shared Redis rate limits for spam-able player actions.
 * Security parameters (CHOICE), not game-design numbers.
 *
 * Redis INCR + EXPIRE, process Map fallback if Redis is down (same
 * numbers, not shared across processes). Never skip the limit.
 */
import { redis } from "../redis.js";

export const ACTION_RATE_LIMIT_MESSAGE = "Too many actions. Try again later.";
export const CHAT_RATE_LIMIT_MESSAGE = "Slow down. Chat rate limited";

/**
 * CHOICE: burst that a human can hit, plus hourly caps so one account
 * cannot fill chat or search logs. Chat keeps 1 message per second
 * (same feel as the old in-memory gap) plus 40/minute and 200/hour.
 */
export const ACTION_RATE_LIMITS = {
  chatDm: [
    { max: 1, windowSeconds: 1 },
    { max: 40, windowSeconds: 60 },
    { max: 200, windowSeconds: 60 * 60 },
  ],
  chatSyndicate: [
    { max: 1, windowSeconds: 1 },
    { max: 40, windowSeconds: 60 },
    { max: 200, windowSeconds: 60 * 60 },
  ],
  chatCompany: [
    { max: 1, windowSeconds: 1 },
    { max: 40, windowSeconds: 60 },
    { max: 200, windowSeconds: 60 * 60 },
  ],
  report: [
    { max: 5, windowSeconds: 10 * 60 },
    { max: 12, windowSeconds: 60 * 60 },
  ],
  syndicateJoin: [
    { max: 5, windowSeconds: 10 * 60 },
    { max: 15, windowSeconds: 60 * 60 },
  ],
  syndicateInvite: [
    { max: 8, windowSeconds: 10 * 60 },
    { max: 24, windowSeconds: 60 * 60 },
  ],
  marketOrder: [
    { max: 12, windowSeconds: 60 },
    { max: 80, windowSeconds: 60 * 60 },
  ],
  stockTrade: [
    { max: 20, windowSeconds: 60 },
    { max: 120, windowSeconds: 60 * 60 },
  ],
  userfacesSearch: [
    { max: 40, windowSeconds: 60 },
    { max: 200, windowSeconds: 60 * 60 },
  ],
  h4ckSearch: [
    { max: 40, windowSeconds: 60 },
    { max: 200, windowSeconds: 60 * 60 },
  ],
} as const;

export type ActionRateBucket = keyof typeof ACTION_RATE_LIMITS;

const PREFIX = "h4ck:action:";
const CHAT_BUCKETS = new Set<ActionRateBucket>([
  "chatDm",
  "chatSyndicate",
  "chatCompany",
]);

export class ActionRateLimitError extends Error {
  readonly statusCode = 429;
  readonly code = "RATE_LIMIT";
  constructor(
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super(message);
    this.name = "ActionRateLimitError";
  }
}

interface MemoryEntry {
  count: number;
  expiresAt: number;
}

const memory = new Map<string, MemoryEntry>();
const trackedKeys = new Set<string>();

function memoryGet(key: string): MemoryEntry | undefined {
  const cur = memory.get(key);
  if (!cur) return undefined;
  if (cur.expiresAt <= Date.now()) {
    memory.delete(key);
    trackedKeys.delete(key);
    return undefined;
  }
  return cur;
}

function memoryIncr(key: string, windowSeconds: number): number {
  const cur = memoryGet(key);
  if (!cur) {
    memory.set(key, {
      count: 1,
      expiresAt: Date.now() + windowSeconds * 1000,
    });
    trackedKeys.add(key);
    return 1;
  }
  cur.count += 1;
  return cur.count;
}

function memoryTtlSeconds(key: string): number {
  const cur = memoryGet(key);
  if (!cur) return 0;
  return Math.max(1, Math.ceil((cur.expiresAt - Date.now()) / 1000));
}

async function redisAvailable(): Promise<boolean> {
  try {
    return redis.status === "ready";
  } catch {
    return false;
  }
}

async function incr(key: string, windowSeconds: number): Promise<number> {
  trackedKeys.add(key);
  if (await redisAvailable()) {
    try {
      const n = await redis.incr(key);
      if (n === 1) {
        await redis.expire(key, windowSeconds);
      }
      return n;
    } catch {
      /* fall through to memory */
    }
  }
  return memoryIncr(key, windowSeconds);
}

async function ttlSeconds(key: string, fallback: number): Promise<number> {
  if (await redisAvailable()) {
    try {
      const ttl = await redis.ttl(key);
      if (ttl > 0) return ttl;
      if (ttl === -1) return fallback;
      return fallback;
    } catch {
      /* fall through */
    }
  }
  const mem = memoryTtlSeconds(key);
  return mem > 0 ? mem : fallback;
}

async function delKeys(...keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  if (await redisAvailable()) {
    try {
      await redis.del(...keys);
    } catch {
      /* fall through */
    }
  }
  for (const key of keys) {
    memory.delete(key);
    trackedKeys.delete(key);
  }
}

function subjectKey(raw: string): string {
  const trimmed = raw.trim();
  return (trimmed.length > 0 ? trimmed : "unknown").slice(0, 80);
}

export async function assertActionRateLimit(
  bucket: ActionRateBucket,
  subjectId: string,
): Promise<void> {
  const windows = ACTION_RATE_LIMITS[bucket];
  const id = subjectKey(subjectId);
  const message = CHAT_BUCKETS.has(bucket)
    ? CHAT_RATE_LIMIT_MESSAGE
    : ACTION_RATE_LIMIT_MESSAGE;
  for (const win of windows) {
    const key = `${PREFIX}${bucket}:${win.windowSeconds}:${id}`;
    const n = await incr(key, win.windowSeconds);
    if (n > win.max) {
      throw new ActionRateLimitError(
        message,
        await ttlSeconds(key, win.windowSeconds),
      );
    }
  }
}

export function applyRateLimitReply(
  reply: { header: (name: string, value: string) => unknown },
  err: unknown,
): void {
  if (err instanceof ActionRateLimitError) {
    reply.header("Retry-After", String(err.retryAfterSeconds));
  }
}

export function isActionRateLimitError(
  err: unknown,
): err is ActionRateLimitError {
  return err instanceof ActionRateLimitError;
}

/** Test helper: drop limiter keys for one bucket and subject. */
export async function resetActionRateLimitForTests(
  bucket: ActionRateBucket,
  subjectId: string,
): Promise<void> {
  const id = subjectKey(subjectId);
  const keys = ACTION_RATE_LIMITS[bucket].map(
    (win) => `${PREFIX}${bucket}:${win.windowSeconds}:${id}`,
  );
  await delKeys(...keys);
}

/** Test helper: drop every key this process has touched. */
export async function resetAllActionRateLimitsForTests(): Promise<void> {
  await delKeys(...trackedKeys);
  memory.clear();
  trackedKeys.clear();
}
