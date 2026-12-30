import type { FastifyInstance, FastifyReply } from "fastify";
import { requireUser } from "../auth/session.js";
import { getCasynoStatus, spinCasyno } from "../economy/casyno.js";

function sendError(reply: FastifyReply, err: unknown, fallback: string) {
  const known = err as { statusCode?: number; code?: string } | null;
  if (err instanceof Error && typeof known?.statusCode === "number") {
    return reply
      .status(known.statusCode)
      .send({ error: err.message, code: known.code });
  }
  reply.log.error(err);
  return reply.status(500).send({ error: fallback });
}

export async function casynoRoutes(app: FastifyInstance) {
  app.get("/api/casyno", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getCasynoStatus(user.id);
    } catch (err: unknown) {
      return sendError(reply, err, "Could not load Casyno");
    }
  });

  app.post("/api/casyno/spin", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const bet = (request.body as { bet?: unknown } | null | undefined)?.bet;
    try {
      return await spinCasyno(user.id, bet as number);
    } catch (err: unknown) {
      return sendError(reply, err, "Could not spin");
    }
  });
}
