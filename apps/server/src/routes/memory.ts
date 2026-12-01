import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import { getGlobalClock } from "../clock.js";
import { attemptStealData } from "../economy/hooks.js";
import { getMemoryStatus } from "../economy/memory.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

const stealSchema = z.object({
  targetId: z.string().min(1).optional(),
});

export async function memoryRoutes(app: FastifyInstance) {
  app.get("/api/memory", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const memory = await getMemoryStatus(user.id);
    return { memory, gameDayUtc: getGlobalClock().gameDayUtc };
  });

  /** Hook: Steal data — enforces memory-full gate. */
  app.post("/api/h4ck/steal-data", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = stealSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      return await attemptStealData(user.id, parsed.data.targetId);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Steal data blocked";
      return reply.status(errorStatus(err)).send({
        error: message,
        code:
          err && typeof err === "object" && "code" in err
            ? (err as { code: string }).code
            : undefined,
      });
    }
  });
}
