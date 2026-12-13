import type { FastifyInstance } from "fastify";
import { query } from "../db/pool.js";

/**
 * Public probe: ok / unavailable only. Postgres and Redis details stay off
 * the public JSON so a scan cannot tell which dependency is down.
 */
export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", async (_request, reply) => {
    try {
      await query("SELECT 1");
    } catch {
      return reply.status(503).send({ status: "unavailable" });
    }
    return { status: "ok" };
  });
}
