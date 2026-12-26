import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  FAKENEWSER_HACK_TYPES,
  isFakeNewserHackType,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import { pool } from "../db/pool.js";
import { getFakeNewserStatus } from "../h4ck/fakenewser.js";
import { cancelHack, startHack } from "../h4ck/service.js";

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
  hackType: z.enum(FAKENEWSER_HACK_TYPES),
  targetId: z.string().min(1),
  sectorId: z.string().min(1).optional(),
  direction: z.enum(["up", "down"]).optional(),
});

const cancelSchema = z.object({
  jobId: z.string().uuid(),
});

export async function fakeNewserRoutes(app: FastifyInstance) {
  app.get("/api/fakenewser", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getFakeNewserStatus(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load FakeNewser"));
    }
  });

  app.post("/api/fakenewser/start", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = startSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid start body" });
    }
    try {
      const job = await startHack(user.id, {
        hackType: parsed.data.hackType,
        targetId: parsed.data.targetId,
        targetKind: "state",
        sectorId: parsed.data.sectorId,
        direction: parsed.data.direction,
      });
      return { ok: true, job };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not start FakeNewser job"));
    }
  });

  app.post("/api/fakenewser/cancel", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = cancelSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid cancel body" });
    }
    try {
      const { rows } = await pool.query<{ hack_type: string }>(
        `SELECT hack_type FROM hack_jobs
         WHERE id = $1 AND attacker_id = $2`,
        [parsed.data.jobId, user.id],
      );
      const hackType = rows[0]?.hack_type;
      if (hackType && !isFakeNewserHackType(hackType)) {
        return reply.status(400).send({
          error: "This job is not a FakeNewser job",
          code: "FAKENEWSER_JOB_ONLY",
        });
      }
      return await cancelHack(user.id, parsed.data.jobId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not cancel FakeNewser job"));
    }
  });
}
