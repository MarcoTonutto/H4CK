import { Redis } from "ioredis";
import { config } from "./config.js";

/** Redis client — ready for sessions cache, rate limits, job queues (BullMQ later). */
export const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 3,
  lazyConnect: true,
});

export async function connectRedis(): Promise<void> {
  if (redis.status === "ready" || redis.status === "connecting") {
    return;
  }
  await redis.connect();
}

export async function pingRedis(): Promise<boolean> {
  try {
    if (redis.status !== "ready") {
      await connectRedis();
    }
    const result = await redis.ping();
    return result === "PONG";
  } catch {
    return false;
  }
}
