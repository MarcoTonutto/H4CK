import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  applyRateLimitReply,
  assertActionRateLimit,
} from "../security/actionRateLimit.js";
import {
  cancelMarketBounty,
  createMarketBounty,
  fillMarketBounty,
} from "../economy/bounty.js";
import {
  cancelMarketVirusBounty,
  createMarketVirusBounty,
  fillMarketVirusBounty,
} from "../economy/virusBounty.js";
import { attemptBuyData } from "../economy/hooks.js";
import {
  cancelMarketListing,
  createMarketListing,
  createMarketListingFromSubject,
  getMarketStatus,
} from "../economy/market.js";
import {
  sellNpcBatch,
  sellPacketToNpc,
  sellSubjectQtyToNpc,
} from "../h4ck/sell.js";
import { setInventoryLock } from "../economy/itemLock.js";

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

function sendCaught(
  reply: {
    status: (code: number) => { send: (body: unknown) => unknown };
    header: (name: string, value: string) => unknown;
  },
  err: unknown,
  fallback: string,
) {
  applyRateLimitReply(reply, err);
  return reply.status(errorStatus(err)).send(errorPayload(err, fallback));
}

const targetKindSchema = z.enum(["npc", "player", "company", "state"]);

const createSchema = z.union([
  z.object({
    packetId: z.string().uuid(),
    // The listing service enforces the minimum price and explains it.
    price: z.number().int().min(0),
    qty: z.number().int().positive().optional(),
  }),
  z.object({
    subjectKind: targetKindSchema,
    subjectId: z.string().min(1),
    qty: z.number().int().positive(),
    // The listing service enforces the minimum price and explains it.
    price: z.number().int().min(0),
  }),
]);

const cancelSchema = z.object({
  listingId: z.string().uuid(),
});

const buySchema = z.object({
  listingId: z.string().uuid(),
});

const sellNpcSchema = z.union([
  z.object({
    packetId: z.string().uuid(),
    qty: z.number().int().positive().optional(),
  }),
  z.object({
    subjectKind: targetKindSchema,
    subjectId: z.string().min(1),
    qty: z.number().int().positive(),
  }),
]);

const sellNpcBatchSchema = z.object({
  lines: z
    .array(
      z.object({
        subjectKind: targetKindSchema,
        subjectId: z.string().min(1),
        qty: z.number().int().positive(),
        packetId: z.string().uuid().optional(),
      }),
    )
    .min(1)
    .max(500),
});

const bountySubjectKindSchema = z.enum(["player", "company", "state"]);

const createBountySchema = z.object({
  subjectKind: bountySubjectKindSchema,
  subjectId: z.string().min(1),
  qty: z.number().int().positive(),
  price: z.number().int().min(0),
});

const createVirusBountySchema = z.object({
  virusType: z.string().min(1),
  qty: z.number().int().positive(),
  price: z.number().int().min(0),
});

const bountyIdSchema = z.object({
  bountyId: z.string().uuid(),
});

const lockSchema = z.union([
  z.object({
    kind: z.literal("data"),
    subjectKind: targetKindSchema,
    subjectId: z.string().min(1),
    packetId: z.string().uuid().optional(),
    locked: z.boolean(),
  }),
  z.object({
    kind: z.literal("card"),
    cardId: z.string().min(1),
    locked: z.boolean(),
  }),
  z.object({
    kind: z.literal("virus"),
    virusId: z.string().uuid(),
    locked: z.boolean(),
  }),
  z.object({
    kind: z.literal("pack"),
    packId: z.string().uuid(),
    locked: z.boolean(),
  }),
  z.object({
    kind: z.literal("component"),
    componentId: z.string().uuid(),
    locked: z.boolean(),
  }),
  z.object({
    kind: z.literal("special"),
    specialId: z.string().uuid(),
    locked: z.boolean(),
  }),
]);

export async function marketRoutes(app: FastifyInstance) {
  app.get("/api/market", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getMarketStatus(user.id);
  });

  app.post("/api/market/lock", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = lockSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      return await setInventoryLock(user.id, parsed.data);
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not update item lock");
    }
  });

  app.post("/api/market/list", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = createSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      await assertActionRateLimit("marketOrder", user.id);
      const body = parsed.data;
      const listing =
        "packetId" in body
          ? await createMarketListing(
              user.id,
              body.packetId,
              body.price,
              body.qty,
            )
          : await createMarketListingFromSubject(
              user.id,
              body.subjectKind,
              body.subjectId,
              body.qty,
              body.price,
            );
      return { ok: true, listing };
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not create listing");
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
      await assertActionRateLimit("marketOrder", user.id);
      try {
        return await cancelMarketListing(user.id, parsed.data.listingId);
      } catch (err) {
        const status =
          err && typeof err === "object" && "statusCode" in err
            ? Number((err as { statusCode: number }).statusCode)
            : 0;
        if (status !== 404) throw err;
        const { cancelVirusListing } = await import("../economy/virus.js");
        await cancelVirusListing(user.id, parsed.data.listingId);
        return { ok: true };
      }
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not cancel listing");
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
      await assertActionRateLimit("marketOrder", user.id);
      return await attemptBuyData(user.id, parsed.data);
    } catch (err: unknown) {
      return sendCaught(reply, err, "Buy data blocked");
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
      await assertActionRateLimit("marketOrder", user.id);
      const body = parsed.data;
      const result =
        "packetId" in body
          ? await sellPacketToNpc(user.id, body.packetId, body.qty)
          : await sellSubjectQtyToNpc(
              user.id,
              body.subjectKind,
              body.subjectId,
              body.qty,
            );
      return { ok: true, ...result };
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not sell data");
    }
  });

  /** Multi-subject NPC sale: one rate-limit hit, one atomic credit. */
  app.post("/api/market/sell-npc-batch", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = sellNpcBatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid sale selection" });
    }

    try {
      await assertActionRateLimit("marketOrder", user.id);
      return await sellNpcBatch(user.id, parsed.data.lines);
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not sell data");
    }
  });

  app.post("/api/market/bounty", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = createBountySchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      await assertActionRateLimit("marketOrder", user.id);
      const body = parsed.data;
      const bounty = await createMarketBounty(
        user.id,
        body.subjectKind,
        body.subjectId,
        body.qty,
        body.price,
      );
      return { ok: true, bounty };
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not create bounty");
    }
  });

  app.post("/api/market/bounty/cancel", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = bountyIdSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      await assertActionRateLimit("marketOrder", user.id);
      return await cancelMarketBounty(user.id, parsed.data.bountyId);
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not cancel bounty");
    }
  });

  app.post("/api/market/bounty/fill", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = bountyIdSchema
      .extend({ infectedPacketId: z.string().uuid().optional() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      await assertActionRateLimit("marketOrder", user.id);
      return await fillMarketBounty(
        user.id,
        parsed.data.bountyId,
        parsed.data.infectedPacketId,
      );
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not fill bounty");
    }
  });

  app.post("/api/market/virus-bounty", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = createVirusBountySchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      await assertActionRateLimit("marketOrder", user.id);
      const bounty = await createMarketVirusBounty(
        user.id,
        parsed.data.virusType,
        parsed.data.qty,
        parsed.data.price,
      );
      return { ok: true, bounty };
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not create virus bounty");
    }
  });

  app.post("/api/market/virus-bounty/cancel", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = bountyIdSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      await assertActionRateLimit("marketOrder", user.id);
      return await cancelMarketVirusBounty(user.id, parsed.data.bountyId);
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not cancel virus bounty");
    }
  });

  app.post("/api/market/virus-bounty/fill", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = bountyIdSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      await assertActionRateLimit("marketOrder", user.id);
      return await fillMarketVirusBounty(user.id, parsed.data.bountyId);
    } catch (err: unknown) {
      return sendCaught(reply, err, "Could not fill virus bounty");
    }
  });
}
