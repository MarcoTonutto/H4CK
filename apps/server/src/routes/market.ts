import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import { attemptBuyData } from "../economy/hooks.js";
import {
  cancelMarketListing,
  createMarketListing,
  getMarketStatus,
} from "../economy/market.js";
import { sellPacketToNpc } from "../h4ck/sell.js";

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

const createSchema = z.object({
  packetId: z.string().uuid(),
  price: z.number().int().min(0),
});

const cancelSchema = z.object({
  listingId: z.string().uuid(),
});

const buySchema = z.object({
  listingId: z.string().uuid(),
});

const sellNpcSchema = z.object({
  packetId: z.string().uuid(),
});

export async function marketRoutes(app: FastifyInstance) {
  app.get("/api/market", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getMarketStatus(user.id);
  });

  app.post("/api/market/list", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = createSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      const listing = await createMarketListing(
        user.id,
        parsed.data.packetId,
        parsed.data.price,
      );
      return { ok: true, listing };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not create listing"));
    }
  });

  app.post("/api/market/cancel", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = cancelSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      return await cancelMarketListing(user.id, parsed.data.listingId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not cancel listing"));
    }
  });

  app.post("/api/market/buy-data", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = buySchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      return await attemptBuyData(user.id, parsed.data);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Buy data blocked"));
    }
  });

  app.post("/api/market/sell-npc", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = sellNpcSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid data id" });
    }

    try {
      const result = await sellPacketToNpc(user.id, parsed.data.packetId);
      return { ok: true, ...result };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not sell data"));
    }
  });
}
