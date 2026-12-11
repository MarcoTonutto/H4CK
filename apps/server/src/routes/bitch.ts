import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  getBitchHolders,
  getBitchStatus,
  setBitchContinuousDelete,
  setBitchScanEnabled,
  upgradeBitchContinuousDelete,
} from "../economy/bitch.js";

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

const toggleSchema = z.object({
  enabled: z.boolean(),
});

const continuousDeleteSchema = z.object({
  enabled: z.boolean(),
  durationHours: z.number().int().optional(),
});

export async function bitchRoutes(app: FastifyInstance) {
  app.get("/api/bitch", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getBitchStatus(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load B.I.T.C.H."));
    }
  });

  app.get("/api/bitch/holders", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getBitchHolders(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load holders"));
    }
  });

  app.post("/api/bitch/scan", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = toggleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "enabled boolean required" });
    }
    try {
      return await setBitchScanEnabled(user.id, parsed.data.enabled);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not update scan"));
    }
  });

  app.post("/api/bitch/continuous-delete", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = continuousDeleteSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "enabled boolean required; durationHours when turning on",
      });
    }
    try {
      return await setBitchContinuousDelete(
        user.id,
        parsed.data.enabled,
        parsed.data.durationHours,
      );
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not update continuous delete"));
    }
  });

  app.post("/api/bitch/continuous-delete/upgrade", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await upgradeBitchContinuousDelete(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not upgrade continuous delete"));
    }
  });
}
