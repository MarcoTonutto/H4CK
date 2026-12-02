import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { INDUSTRY_SECTOR_IDS, WORLD_NATION_IDS } from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  foundCompany,
  getEntrepeniourStatus,
} from "../economy/entrepeniour.js";

const foundSchema = z.object({
  name: z.string().min(3).max(40),
  nationId: z.enum(WORLD_NATION_IDS as unknown as [string, ...string[]]),
  sectorId: z.enum(INDUSTRY_SECTOR_IDS as unknown as [string, ...string[]]),
});

export async function entrepeniourRoutes(app: FastifyInstance) {
  app.get("/api/entrepeniour", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getEntrepeniourStatus(user.id);
  });

  app.post("/api/entrepeniour/found", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = foundSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid founding payload" });
    }

    try {
      const company = await foundCompany(user.id, parsed.data);
      return { ok: true, company };
    } catch (err: unknown) {
      const status =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode: number }).statusCode)
          : 500;
      const message =
        err instanceof Error ? err.message : "Could not found company";
      return reply.status(status).send({ error: message });
    }
  });
}
