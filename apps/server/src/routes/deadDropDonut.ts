import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  buyDeadDropDonutUpgrade,
  getDeadDropDonutStatus,
} from "../economy/deadDropDonut.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

function errorPayload(err: unknown, fallback: string) {
  const message = err instanceof Error ? err.message : fallback;
  return {
    error: message,
    code:
      err && typeof err === "object" && "code" in err
        ? (err as { code: string }).code
        : undefined,
  };
}

const upgradeSchema = z.object({
  upgradeId: z.enum([
    "quiet_keys",
    "bot_blanket",
    "quick_cool",
    "soft_restart",
  ]),
});

export async function deadDropDonutRoutes(app: FastifyInstance) {
  app.get("/api/deaddropdonut", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getDeadDropDonutStatus(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load Dead Drop Donut"));
    }
  });

  app.post("/api/deaddropdonut/upgrade", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = upgradeSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "upgradeId required" });
    }
    try {
      return await buyDeadDropDonutUpgrade(user.id, parsed.data.upgradeId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not buy upgrade"));
    }
  });
}
