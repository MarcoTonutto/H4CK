import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { STOCK_IPO_TOTAL_SHARES } from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  applyRateLimitReply,
  assertActionRateLimit,
} from "../security/actionRateLimit.js";
import {
  buyShares,
  getStockAndTonicStatus,
  getStockListingDetail,
  sellShares,
} from "../economy/stockAndTonic.js";

const tradeSchema = z.object({
  listingId: z.string().uuid(),
  qty: z.number().int().min(1).max(STOCK_IPO_TOTAL_SHARES),
});

function errorStatus(err: unknown): number {
  return err && typeof err === "object" && "statusCode" in err
    ? Number((err as { statusCode: number }).statusCode)
    : 500;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export async function stockAndTonicRoutes(app: FastifyInstance) {
  app.get("/api/stockandtonic", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getStockAndTonicStatus(user.id);
  });

  app.get("/api/stockandtonic/listings/:id", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const { id } = request.params as { id: string };
    try {
      return await getStockListingDetail(user.id, id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not load listing") });
    }
  });

  app.post("/api/stockandtonic/buy", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = tradeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid buy payload" });
    }
    try {
      await assertActionRateLimit("stockTrade", user.id);
      return await buyShares(user.id, parsed.data.listingId, parsed.data.qty);
    } catch (err: unknown) {
      applyRateLimitReply(reply, err);
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not buy shares") });
    }
  });

  app.post("/api/stockandtonic/sell", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = tradeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid sell payload" });
    }
    try {
      await assertActionRateLimit("stockTrade", user.id);
      return await sellShares(user.id, parsed.data.listingId, parsed.data.qty);
    } catch (err: unknown) {
      applyRateLimitReply(reply, err);
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not sell shares") });
    }
  });
}
