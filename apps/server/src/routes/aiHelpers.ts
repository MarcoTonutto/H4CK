import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AI_HELPER_HACK_TYPES, SCAM_PACKETS_FOR_CAP } from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  activateAiHelper,
  buyAiHelper,
  configureAiHelper,
  getAiHelpersStatus,
  stopAiHelper,
  upgradeAiHelperDataYield,
  upgradeAiHelperPause,
} from "../economy/aiHelpers.js";
import { searchTargetsFor } from "../h4ck/service.js";
import { isAppInstalled } from "../economy/store.js";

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

const configureSchema = z.object({
  helperId: z.string().uuid(),
  hackType: z.enum(AI_HELPER_HACK_TYPES),
  targetKind: z.enum(["npc", "player", "company", "state"]),
  targetId: z.string().min(1),
  packetQty: z.number().int().positive().max(SCAM_PACKETS_FOR_CAP).optional(),
  sectorId: z.string().min(1).optional(),
  direction: z.enum(["up", "down"]).optional(),
});

const activateSchema = z.object({
  helperId: z.string().uuid(),
  durationDays: z.number().int().min(1).max(30),
});

const idSchema = z.object({
  helperId: z.string().uuid(),
});

const searchSchema = z.object({
  kind: z.enum(["person", "company", "nation"]),
  q: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(40).optional(),
});

export async function aiHelpersRoutes(app: FastifyInstance) {
  app.get("/api/ai-helpers", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getAiHelpersStatus(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load AIHelpers"));
    }
  });

  app.get("/api/ai-helpers/targets", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = searchSchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({ error: "kind required" });
    }
    try {
      if (!(await isAppInstalled(user.id, "aihelpers"))) {
        return reply.status(403).send({ error: "AIHelpers is not installed" });
      }
      return await searchTargetsFor(user.id, {
        category: parsed.data.kind,
        q: parsed.data.q,
        limit: parsed.data.limit,
        appGate: "aihelpers",
      });
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not search targets"));
    }
  });

  app.post("/api/ai-helpers/buy", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await buyAiHelper(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not buy helper"));
    }
  });

  app.post("/api/ai-helpers/configure", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = configureSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid helper setup" });
    }
    try {
      return await configureAiHelper(user.id, parsed.data);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not set helper"));
    }
  });

  app.post("/api/ai-helpers/activate", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = activateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "Invalid activate body (helperId, durationDays)",
      });
    }
    try {
      return await activateAiHelper(user.id, parsed.data);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not start helper"));
    }
  });

  app.post("/api/ai-helpers/stop", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = idSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "helperId required" });
    }
    try {
      return await stopAiHelper(user.id, parsed.data.helperId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not stop helper"));
    }
  });

  app.post("/api/ai-helpers/upgrade-yield", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = idSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "helperId required" });
    }
    try {
      return await upgradeAiHelperDataYield(user.id, parsed.data.helperId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not upgrade Data Yield"));
    }
  });

  app.post("/api/ai-helpers/upgrade-pause", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = idSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "helperId required" });
    }
    try {
      return await upgradeAiHelperPause(user.id, parsed.data.helperId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not upgrade pause"));
    }
  });
}
