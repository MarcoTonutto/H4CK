import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  getAntivirusStatus,
  removeAntivirusInfection,
  startAntivirusScan,
} from "../economy/antivirus.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Antivirus error";
}

const removeSchema = z.object({
  infectionId: z.string().uuid(),
});

export async function antivirusRoutes(app: FastifyInstance) {
  app.get("/api/antivirus", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getAntivirusStatus(user.id);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/antivirus/scan", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await startAntivirusScan(user.id);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/antivirus/remove", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = removeSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      return await removeAntivirusInfection(user.id, parsed.data.infectionId);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });
}
