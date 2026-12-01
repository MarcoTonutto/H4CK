import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session.js";
import {
  buyFirstServer,
  createBackup,
  getServerHubStatus,
} from "../economy/serverhub.js";
import {
  hookOnboardingSafe,
  onBackupCreated,
  onServerPurchased,
} from "../gambero/service.js";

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
      const result = await buyFirstServer(user.id);
      hookOnboardingSafe("server-bought", user.id, () =>
        onServerPurchased(user.id),
      );
      return { ok: true, ...result };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Could not buy server";
      return reply.status(errorStatus(err)).send({ error: message });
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
