import type { FastifyInstance } from "fastify";
import { query } from "../db/pool.js";
import { pingRedis } from "../redis.js";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", async () => {
    let postgres = false;
    let redis = false;

    try {
      await query("SELECT 1");
      postgres = true;
    } catch {
      postgres = false;
    }

    redis = await pingRedis();

    const ok = postgres; // Redis is "ready" but not hard-required for alpha stub
    return {
      status: ok ? "ok" : "degraded",
      postgres,
      redis,
    };
  });
}
