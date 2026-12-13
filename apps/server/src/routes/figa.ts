import type { FastifyInstance } from "fastify";
import {
  FIGA_SUBMIT_BODY_MAX_BYTES,
  type FigaInputEvent,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  getFigaStatus,
  markFigaTutorialSeen,
  normalizeFigaClientIp,
  startFigaRun,
  submitFigaRun,
} from "../economy/figa.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "F.I.G.A. error";
}

export async function figaRoutes(app: FastifyInstance) {
  app.get("/api/figa", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getFigaStatus(user.id);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/figa/tutorial-seen", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      await markFigaTutorialSeen(user.id);
      return { ok: true };
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/figa/start", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await startFigaRun(user.id, normalizeFigaClientIp(request.ip));
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post(
    "/api/figa/submit",
    { bodyLimit: FIGA_SUBMIT_BODY_MAX_BYTES },
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const body = request.body as {
        runId?: string;
        runToken?: string;
        fightLogs?: FigaInputEvent[][];
      };
      if (!body?.runId || typeof body.runId !== "string") {
        return reply.status(400).send({ error: "runId required" });
      }
      if (!body?.runToken || typeof body.runToken !== "string") {
        return reply.status(400).send({ error: "runToken required" });
      }
      if (!Array.isArray(body.fightLogs)) {
        return reply.status(400).send({ error: "fightLogs required" });
      }
      try {
        return await submitFigaRun(
          user.id,
          body.runId,
          body.fightLogs,
          body.runToken,
        );
      } catch (err: unknown) {
        return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
      }
    },
  );
}
