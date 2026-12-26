import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { isFakeNewserHackType, SCAM_PACKETS_FOR_CAP } from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  applyRateLimitReply,
  assertActionRateLimit,
} from "../security/actionRateLimit.js";
import { assertDevCheatsEnabled } from "../economy/devCheats.js";
import { attemptStartAi } from "../economy/hooks.js";
import {
  buyParallelThreads,
  cancelHack,
  forceCompleteJob,
  getH4ckStatus,
  listH4ckHistory,
  searchTargetsFor,
  startHack,
} from "../h4ck/service.js";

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

const startSchema = z.object({
  hackType: z.enum([
    "steal_data",
    "scam",
    "disinfo",
    "spy",
    "hidden_port",
    "sabotage",
    "block_services",
    "electoral_interference",
    "counter_hack",
  ]),
  targetId: z.string().min(1),
  targetKind: z.enum(["npc", "player", "company", "state"]),
  packetId: z.string().uuid().optional(),
  packetQty: z.number().int().positive().max(SCAM_PACKETS_FOR_CAP).optional(),
  missionId: z.string().min(1).optional(),
  sectorId: z.string().min(1).optional(),
  direction: z.enum(["up", "down"]).optional(),
});

const startAiSchema = z.object({
  agentId: z.string().min(1).optional(),
});

const targetSearchSchema = z.object({
  kind: z.enum(["person", "company", "nation"]),
  q: z.string().max(80).optional(),
  usableOnly: z
    .union([z.literal("1"), z.literal("true"), z.literal("0"), z.literal("false")])
    .optional(),
  limit: z.coerce.number().int().min(1).max(40).optional(),
});

const historySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  hackType: z
    .enum([
      "steal_data",
      "scam",
      "disinfo",
      "spy",
      "hidden_port",
      "sabotage",
      "block_services",
      "electoral_interference",
      "counter_hack",
    ])
    .optional(),
  status: z
    .enum(["succeeded", "failed", "cancelled_by_police", "cancelled"])
    .optional(),
  origin: z.enum(["manual", "ai_agents"]).optional(),
  agentId: z.string().uuid().optional(),
});

const cancelSchema = z.object({
  jobId: z.string().uuid(),
});

export async function h4ckRoutes(app: FastifyInstance) {
  app.get("/api/h4ck", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getH4ckStatus(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load H4CK"));
    }
  });

  /** Settled jobs for this player (manual + AI Agents), newest first. */
  app.get("/api/h4ck/history", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = historySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "Invalid history query",
      });
    }

    try {
      return await listH4ckHistory(user.id, parsed.data);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load H4CK history"));
    }
  });

  /** Kind-scoped target picker: person/company search, nation list by power. */
  app.get("/api/h4ck/targets", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = targetSearchSchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "kind must be person | company | nation",
      });
    }

    try {
      await assertActionRateLimit("h4ckSearch", user.id);
      const usableOnly =
        parsed.data.usableOnly === "1" || parsed.data.usableOnly === "true";
      return await searchTargetsFor(user.id, {
        category: parsed.data.kind,
        q: parsed.data.q,
        usableOnly,
        limit: parsed.data.limit,
      });
    } catch (err: unknown) {
      applyRateLimitReply(reply, err);
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not search targets"));
    }
  });

  app.post("/api/h4ck/start", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = startSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid start body" });
    }

    try {
      if (isFakeNewserHackType(parsed.data.hackType)) {
        return reply.status(400).send({
          error:
            "This nation job starts from FakeNewser, not H4CK. Get FakeNewser from Store.",
          code: "HACK_MOVED_TO_FAKENEWSER",
        });
      }
      const job = await startHack(user.id, parsed.data);
      return { ok: true, job };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not start hack"));
    }
  });

  /**
   * Cancel a running manual hack owned by the caller.
   * Full refund of start money + release reserved data; no heat / target
   * effects. Idempotent when already cancelled.
   */
  app.post("/api/h4ck/cancel", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = cancelSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid cancel body" });
    }

    try {
      return await cancelHack(user.id, parsed.data.jobId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not cancel hack"));
    }
  });

  /** Buy one Parallel Threads upgrade (raises concurrent manual hack cap). */
  app.post("/api/h4ck/parallel-threads", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    try {
      return await buyParallelThreads(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not buy Parallel Threads"));
    }
  });

  /** AI Agents memory gate (post-MVP loop deferred). */
  app.post("/api/h4ck/start-ai", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = startAiSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      return await attemptStartAi(user.id, parsed.data.agentId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Start AI blocked"));
    }
  });

  /**
   * DEV-only: force-complete the running job (succeed or fail for heat tests).
   * Returns 404 when NODE_ENV=production or cheats are off.
   */
  app.post("/api/h4ck/dev/force-complete", async (request, reply) => {
    try {
      assertDevCheatsEnabled();
    } catch {
      return reply.status(404).send({ error: "Not found" });
    }

    const user = await requireUser(request, reply);
    if (!user) return;

    const outcomeSchema = z.object({
      outcome: z.enum(["succeeded", "failed"]).optional(),
      jobId: z.string().uuid().optional(),
    });
    const parsed = outcomeSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      const job = await forceCompleteJob(
        user.id,
        parsed.data.outcome,
        parsed.data.jobId,
      );
      return { ok: true, job };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Force complete failed"));
    }
  });
}
