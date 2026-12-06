import type { FastifyInstance } from "fastify";
import { STORE_CATALOG_IDS, type StoreCatalogId } from "@h4ck/shared";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  getStoreStatus,
  installStoreApp,
  saveHomeLayout,
} from "../economy/store.js";
import {
  hookOnboardingSafe,
  onAppInstalled,
} from "../gambero/service.js";

const installSchema = z.object({
  appId: z.enum(
    STORE_CATALOG_IDS as unknown as [
      StoreCatalogId,
      ...StoreCatalogId[],
    ],
  ),
});

const homeLayoutSchema = z.object({
  items: z.array(z.string()).max(64),
});

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

export async function storeRoutes(app: FastifyInstance) {
  app.get("/api/store", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getStoreStatus(user.id);
  });

  app.put("/api/store/home-layout", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = homeLayoutSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid home layout" });
    }

    try {
      const homeLayout = await saveHomeLayout(user.id, parsed.data.items);
      return { ok: true, homeLayout };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Could not save home layout";
      return reply.status(errorStatus(err)).send({ error: message });
    }
  });

  app.post("/api/store/install", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = installSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid app id" });
    }

    try {
      const result = await installStoreApp(user.id, parsed.data.appId);
      hookOnboardingSafe("app-installed", user.id, () =>
        onAppInstalled(user.id, parsed.data.appId),
      );
      return { ok: true, ...result };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Could not install app";
      return reply.status(errorStatus(err)).send({ error: message });
    }
  });
}
