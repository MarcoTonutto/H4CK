import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ServerAxisId } from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  createBackup,
  getServerHubStatus,
  upgradeServerAxis,
} from "../economy/serverhub.js";
import {
  hookOnboardingSafe,
  onBackupCreated,
  onServerPurchased,
} from "../gambero/service.js";

const AXIS_IDS = ["memory", "power", "speed", "security", "loot"] as const;

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

export async function serverHubRoutes(app: FastifyInstance) {
  app.get("/api/serverhub", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    try {
      return await getServerHubStatus(user.id);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Could not load ServerHub";
      return reply.status(errorStatus(err)).send({ error: message });
    }
  });

  app.post("/api/serverhub/buy-server", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    try {
      const result = await upgradeServerAxis(user.id, "memory");
      if (result.levelAfter === 1) {
        hookOnboardingSafe("server-bought", user.id, () =>
          onServerPurchased(user.id),
        );
      }
      return { ok: true, ...result };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Could not buy server";
      return reply.status(errorStatus(err)).send({ error: message });
    }
  });

  app.post("/api/serverhub/upgrade", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = z
      .object({ axis: z.enum(AXIS_IDS) })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({
        error: "axis must be memory | power | speed | security | loot",
      });
    }

    try {
      const axis = parsed.data.axis as ServerAxisId;
      const result = await upgradeServerAxis(user.id, axis);
      if (axis === "memory" && result.levelAfter === 1) {
        hookOnboardingSafe("server-bought", user.id, () =>
          onServerPurchased(user.id),
        );
      }
      return { ok: true, ...result };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Could not upgrade axis";
      return reply.status(errorStatus(err)).send({
        error: message,
        code:
          err && typeof err === "object" && "code" in err
            ? (err as { code: string }).code
            : undefined,
      });
    }
  });

  app.post("/api/serverhub/backup", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    try {
      const result = await createBackup(user.id);
      hookOnboardingSafe("backup", user.id, () => onBackupCreated(user.id));
      return { ok: true, ...result };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Could not create backup";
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
