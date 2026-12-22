import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session.js";
import { getMissionsStatus } from "../missions/service.js";

export async function missionsRoutes(app: FastifyInstance) {
  app.get("/api/missions", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getMissionsStatus(user.id);
  });
}
