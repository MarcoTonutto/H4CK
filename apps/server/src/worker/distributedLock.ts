import { randomUUID } from "node:crypto";
import { redis } from "../redis.js";

const RELEASE_IF_OWNER = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

export type LockLog = {
  info: (obj: unknown, msg?: string) => void;
  warn?: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
};

/**
 * Run `fn` only if this process holds a Redis lock (SET NX + expiry).
 * Single-instance: always acquires when Redis is up → same tick cadence.
 * Multi-instance: only one runner executes the body per key.
 * If Redis is down, fail open and run (alpha single-node behaviour).
 */
export async function withDistributedLock(
  key: string,
  ttlMs: number,
  fn: () => Promise<void>,
  log?: LockLog,
): Promise<"ran" | "skipped" | "ran_unlocked"> {
  const token = randomUUID();
  let acquired = false;
  let unlocked = false;

  try {
    const result = await redis.set(key, token, "PX", ttlMs, "NX");
    if (result !== "OK") {
      return "skipped";
    }
    acquired = true;
  } catch (err) {
    unlocked = true;
    log?.warn?.({ err, key }, "Distributed lock unavailable — running unlocked");
  }

  try {
    await fn();
    return unlocked ? "ran_unlocked" : "ran";
  } finally {
    if (acquired) {
      try {
        await redis.eval(RELEASE_IF_OWNER, 1, key, token);
      } catch (err) {
        log?.warn?.({ err, key }, "Distributed lock release failed");
      }
    }
  }
}
