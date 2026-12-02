import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session.js";
import { getGlobalNews23Status } from "../economy/globalnews23.js";

export async function globalNews23Routes(app: FastifyInstance) {
  app.get("/api/globalnews23", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getGlobalNews23Status(user.id);
  });
}
