import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session.js";
import { getOsStatus } from "../economy/police.js";

export async function osRoutes(app: FastifyInstance) {
  /** Lightweight shell status — heat + police lock (no salary side effects). */
  app.get("/api/os/status", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getOsStatus(user.id);
  });
}
