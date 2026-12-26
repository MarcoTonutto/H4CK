import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  activateAiAgent,
  buyAiAgent,
  getAiAgentsStatus,
  setAiAgentNotifications,
  stopAiAgent,
  upgradeAiAgentDataYield,
} from "../economy/aiAgents.js";
import { aiAgentRunCost } from "@h4ck/shared";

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

const activateSchema = z.object({
  agentId: z.string().uuid(),
  durationDays: z.number().int().min(1).max(30),
  action: z.enum(["steal", "scam", "disinfo"]).optional(),
  riskBand: z.enum(["easy", "mid", "hard"]).optional(),
  nationId: z.string().min(1).optional(),
  sectorId: z.string().min(1).optional(),
  direction: z.enum(["up", "down"]).optional(),
});

const stopSchema = z.object({
  agentId: z.string().uuid(),
});

const notificationsSchema = z.object({
  agentId: z.string().uuid(),
  enabled: z.boolean(),
});

const upgradeSchema = z.object({
  agentId: z.string().uuid(),
});

const quoteSchema = z.object({
  durationDays: z.coerce.number().int().min(1).max(30),
});

export async function aiAgentsRoutes(app: FastifyInstance) {
  app.get("/api/ai-agents", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getAiAgentsStatus(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load DataCrawlers"));
    }
  });

  app.get("/api/ai-agents/quote", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = quoteSchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({ error: "durationDays 1 to 30 required" });
    }
    try {
      return {
        durationDays: parsed.data.durationDays,
        cost: aiAgentRunCost(parsed.data.durationDays),
      };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not quote run"));
    }
  });

  app.post("/api/ai-agents/buy", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await buyAiAgent(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not buy crawler"));
    }
  });

  app.post("/api/ai-agents/activate", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = activateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "Invalid activate body (agentId, durationDays)",
      });
    }
    try {
      return await activateAiAgent(user.id, parsed.data);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not activate crawler"));
    }
  });

  app.post("/api/ai-agents/stop", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = stopSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "agentId required" });
    }
    try {
      return await stopAiAgent(user.id, parsed.data.agentId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not stop crawler"));
    }
  });

  app.post("/api/ai-agents/notifications", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = notificationsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: "agentId and enabled required" });
    }
    try {
      return await setAiAgentNotifications(
        user.id,
        parsed.data.agentId,
        parsed.data.enabled,
      );
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not update crawler notifications"));
    }
  });

  app.post("/api/ai-agents/upgrade", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = upgradeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "agentId required" });
    }
    try {
      return await upgradeAiAgentDataYield(user.id, parsed.data.agentId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not upgrade crawler Data Yield"));
    }
  });
}
