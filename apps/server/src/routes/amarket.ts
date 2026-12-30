import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  buyAmarketListing,
  buyAmarketStoreOffer,
  cancelAmarketBounty,
  cancelAmarketListing,
  createAmarketBounty,
  createAmarketListing,
  fillAmarketBounty,
  getAmarketStatus,
  openAmarketPack,
} from "../economy/amarket.js";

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

export async function amarketRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/amarket", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    try {
      return await getAmarketStatus(user.id);
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Amarket status failed"));
    }
  });

  app.post("/api/amarket/pack", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z
      .object({ kind: z.enum(["standard", "premium"]) })
      .safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid pack request" });
    }
    try {
      return await openAmarketPack(user.id, body.data.kind);
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Pack open failed"));
    }
  });

  app.post("/api/amarket/store/buy", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z
      .object({ cardId: z.string().min(1) })
      .safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid Store buy" });
    }
    try {
      return await buyAmarketStoreOffer(user.id, body.data.cardId);
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Store buy failed"));
    }
  });

  app.post("/api/amarket/list", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z
      .object({
        cardId: z.string().min(1),
        qty: z.number().int().positive(),
        // The listing service enforces the minimum price and explains it.
        price: z.number().int().min(0),
        infectedCardId: z.string().uuid().optional(),
      })
      .safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid listing" });
    }
    try {
      return await createAmarketListing(
        user.id,
        body.data.cardId,
        body.data.qty,
        body.data.price,
        body.data.infectedCardId,
      );
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "List failed"));
    }
  });

  app.post("/api/amarket/cancel", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z
      .object({ listingId: z.string().uuid() })
      .safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid cancel" });
    }
    try {
      try {
        await cancelAmarketListing(user.id, body.data.listingId);
      } catch {
        const { cancelVirusListing } = await import("../economy/virus.js");
        await cancelVirusListing(user.id, body.data.listingId);
      }
      return { ok: true };
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Cancel failed"));
    }
  });

  app.post("/api/amarket/buy", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z
      .object({ listingId: z.string().uuid() })
      .safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid buy" });
    }
    try {
      const { buyVirusListing } = await import("../economy/virus.js");
      const boughtVirus = await buyVirusListing(
        user.id,
        body.data.listingId,
        "market",
      );
      if (boughtVirus) {
        const { getAmarketStatus } = await import("../economy/amarket.js");
        return await getAmarketStatus(user.id);
      }
      return await buyAmarketListing(user.id, body.data.listingId);
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Buy failed"));
    }
  });

  app.post("/api/amarket/bounty", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z
      .object({
        cardId: z.string().min(1),
        qty: z.number().int().positive(),
        price: z.number().int().min(0),
      })
      .safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid bounty" });
    }
    try {
      return await createAmarketBounty(
        user.id,
        body.data.cardId,
        body.data.qty,
        body.data.price,
      );
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Bounty failed"));
    }
  });

  app.post("/api/amarket/bounty/cancel", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z
      .object({ bountyId: z.string().uuid() })
      .safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid cancel" });
    }
    try {
      await cancelAmarketBounty(user.id, body.data.bountyId);
      return { ok: true };
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Bounty cancel failed"));
    }
  });

  app.post("/api/amarket/bounty/fill", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z
      .object({
        bountyId: z.string().uuid(),
        infectedCardId: z.string().uuid().optional(),
      })
      .safeParse(req.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid fill" });
    }
    try {
      return await fillAmarketBounty(
        user.id,
        body.data.bountyId,
        body.data.infectedCardId,
      );
    } catch (err) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Bounty fill failed"));
    }
  });
}
