/**
 * Login and registration rate limits (Redis, in-memory fallback).
 *
 * CHOICE (security parameters, not game design):
 * - Login: 10 failed tries per email per 15 minutes, then 15 minute pause.
 * - Login: 20 tries per IP per 15 minutes (includes successes: bcrypt cost).
 * - Register: 5 tries per IP per hour, 3 per email per hour.
 * Shared across processes via Redis. If Redis is down, a process-local map
 * still applies the same numbers (not shared, fail-open for availability).
 */
import { redis } from "../redis.js";

export const AUTH_RATE_LIMIT = {
  loginMaxFailuresPerAccount: 10,
  loginAccountWindowSeconds: 15 * 60,
  loginLockoutSeconds: 15 * 60,
  loginMaxAttemptsPerIp: 20,
  loginIpWindowSeconds: 15 * 60,
  registerMaxPerIp: 5,
  registerIpWindowSeconds: 60 * 60,
  registerMaxPerEmail: 3,
  registerEmailWindowSeconds: 60 * 60,
} as const;

export const AUTH_RATE_LIMIT_MESSAGE = "Too many attempts. Try again later.";

const PREFIX = "h4ck:auth:";

export class AuthRateLimitError extends Error {
  readonly statusCode = 429;
  constructor(readonly retryAfterSeconds: number) {
    super(AUTH_RATE_LIMIT_MESSAGE);
    this.name = "AuthRateLimitError";
  }
}

interface MemoryEntry {
  count: number;
  expiresAt: number;
}

const memory = new Map<string, MemoryEntry>();

function memoryGet(key: string): MemoryEntry | undefined {
  const cur = memory.get(key);
  if (!cur) return undefined;
  if (cur.expiresAt <= Date.now()) {
    memory.delete(key);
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
    return 1;
  }
  cur.count += 1;
  return cur.count;
}

function memorySetFlag(key: string, windowSeconds: number): void {
  memory.set(key, {
    count: 1,
    expiresAt: Date.now() + windowSeconds * 1000,
  });
}

function memoryTtlSeconds(key: string): number {
  const cur = memoryGet(key);
  if (!cur) return 0;
  return Math.max(1, Math.ceil((cur.expiresAt - Date.now()) / 1000));
}

async function redisAvailable(): Promise<boolean> {
  try {
    if (redis.status === "ready") return true;
    if (redis.status === "connecting" || redis.status === "connect") {
      return false;
    }
    return false;
  } catch {
    return false;
  }
}

async function incr(key: string, windowSeconds: number): Promise<number> {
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

async function exists(key: string): Promise<boolean> {
  if (await redisAvailable()) {
    try {
      return (await redis.exists(key)) === 1;
    } catch {
      /* fall through */
    }
  }
  return memoryGet(key) !== undefined;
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

async function setFlag(key: string, windowSeconds: number): Promise<void> {
  if (await redisAvailable()) {
    try {
      await redis.set(key, "1", "EX", windowSeconds);
      return;
    } catch {
      /* fall through */
    }
  }
  memorySetFlag(key, windowSeconds);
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
  for (const key of keys) memory.delete(key);
}

function loginFailKey(email: string): string {
  return `${PREFIX}login:fail:${email}`;
}
function loginLockKey(email: string): string {
  return `${PREFIX}login:lock:${email}`;
}
function loginIpKey(ip: string): string {
  return `${PREFIX}login:ip:${ip}`;
}
function registerIpKey(ip: string): string {
  return `${PREFIX}register:ip:${ip}`;
}
function registerEmailKey(email: string): string {
  return `${PREFIX}register:email:${email}`;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function assertLoginNotLimited(
  ip: string,
  email: string,
): Promise<void> {
  const ipKey = loginIpKey(ip || "unknown");
  const ipCount = await incr(ipKey, AUTH_RATE_LIMIT.loginIpWindowSeconds);
  if (ipCount > AUTH_RATE_LIMIT.loginMaxAttemptsPerIp) {
    throw new AuthRateLimitError(
      await ttlSeconds(ipKey, AUTH_RATE_LIMIT.loginIpWindowSeconds),
    );
  }

  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const lockKey = loginLockKey(normalized);
  if (await exists(lockKey)) {
    throw new AuthRateLimitError(
      await ttlSeconds(lockKey, AUTH_RATE_LIMIT.loginLockoutSeconds),
    );
  }
}

export async function recordLoginFailure(
  ip: string,
  email: string,
): Promise<void> {
  void ip;
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const failKey = loginFailKey(normalized);
  const n = await incr(failKey, AUTH_RATE_LIMIT.loginAccountWindowSeconds);
  if (n >= AUTH_RATE_LIMIT.loginMaxFailuresPerAccount) {
    await setFlag(
      loginLockKey(normalized),
      AUTH_RATE_LIMIT.loginLockoutSeconds,
    );
  }
}

export async function recordLoginSuccess(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  await delKeys(loginFailKey(normalized), loginLockKey(normalized));
}

export async function assertRegisterNotLimited(
  ip: string,
  email: string,
): Promise<void> {
  const ipCount = await incr(
    registerIpKey(ip || "unknown"),
    AUTH_RATE_LIMIT.registerIpWindowSeconds,
  );
  if (ipCount > AUTH_RATE_LIMIT.registerMaxPerIp) {
    throw new AuthRateLimitError(
      await ttlSeconds(
        registerIpKey(ip || "unknown"),
        AUTH_RATE_LIMIT.registerIpWindowSeconds,
      ),
    );
  }

  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const emailCount = await incr(
    registerEmailKey(normalized),
    AUTH_RATE_LIMIT.registerEmailWindowSeconds,
  );
  if (emailCount > AUTH_RATE_LIMIT.registerMaxPerEmail) {
    throw new AuthRateLimitError(
      await ttlSeconds(
        registerEmailKey(normalized),
        AUTH_RATE_LIMIT.registerEmailWindowSeconds,
      ),
    );
  }
}

function emailActionKey(action: string, kind: "ip" | "email", value: string) {
  return `${PREFIX}email:${action}:${kind}:${value}`;
}

/** Separate counters using the existing registration limits. */
export async function assertAccountEmailNotLimited(
  action: "password_reset" | "email_confirmation",
  ip: string,
  email = "",
): Promise<void> {
  const ipKey = emailActionKey(action, "ip", ip || "unknown");
  const ipCount = await incr(ipKey, AUTH_RATE_LIMIT.registerIpWindowSeconds);
  if (ipCount > AUTH_RATE_LIMIT.registerMaxPerIp) {
    throw new AuthRateLimitError(
      await ttlSeconds(ipKey, AUTH_RATE_LIMIT.registerIpWindowSeconds),
    );
  }
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const emailKey = emailActionKey(action, "email", normalized);
  const emailCount = await incr(
    emailKey,
    AUTH_RATE_LIMIT.registerEmailWindowSeconds,
  );
  if (emailCount > AUTH_RATE_LIMIT.registerMaxPerEmail) {
    throw new AuthRateLimitError(
      await ttlSeconds(emailKey, AUTH_RATE_LIMIT.registerEmailWindowSeconds),
    );
  }
}

/** Drop email-keyed sign-in counters after the address is removed. */
export async function forgetAuthEmailCounters(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  await delKeys(
    loginFailKey(normalized),
    loginLockKey(normalized),
    registerEmailKey(normalized),
    emailActionKey("password_reset", "email", normalized),
    emailActionKey("email_confirmation", "email", normalized),
  );
}

/** Test helper: drop limiter keys for an IP / email pair. */
export async function resetAuthRateLimitForTests(
  ip: string,
  email: string,
): Promise<void> {
  const normalized = normalizeEmail(email);
  await delKeys(
    loginFailKey(normalized),
    loginLockKey(normalized),
    loginIpKey(ip || "unknown"),
    registerIpKey(ip || "unknown"),
    registerEmailKey(normalized),
  );
}
