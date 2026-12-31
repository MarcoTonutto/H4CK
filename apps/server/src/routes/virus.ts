import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  getVirusStatus,
  listVirusOnAmarket,
  listVirusOnMarket,
  startVirusCamouflage,
  startVirusCraft,
} from "../economy/virus.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Virus error";
}

const craftSchema = z.object({
  virusType: z.string().min(1),
  data: z
    .array(
      z.object({
        subjectKind: z.enum(["npc", "player", "company", "state"]),
        subjectId: z.string().min(1).max(80),
        qty: z.number().int().min(1),
      }),
    )
    .min(1),
});

const camouflageSchema = z.object({
  virusId: z.string().uuid(),
  disguiseKind: z.enum([
    "card",
    "data",
    "card_and_data",
    "pack",
    "component",
    "special",
  ]),
  cardId: z.string().min(1).nullable().optional(),
  packetId: z.string().uuid().nullable().optional(),
  dataQty: z.number().int().min(0).optional(),
  cardQty: z.number().int().min(1).optional(),
  packId: z.string().uuid().nullable().optional(),
  componentId: z.string().uuid().nullable().optional(),
  specialId: z.string().uuid().nullable().optional(),
});

const listSchema = z.object({
  virusId: z.string().uuid(),
  // The listing service enforces the minimum price and explains it.
  price: z.number().int().min(0),
});

export async function virusRoutes(app: FastifyInstance) {
  app.get("/api/virus", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getVirusStatus(user.id);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/virus/craft", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = craftSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      return await startVirusCraft(
        user.id,
        parsed.data.virusType,
        parsed.data.data,
      );
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/virus/camouflage", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const body = request.body;
    if (body && typeof body === "object" && !Array.isArray(body)) {
      const input = body as Record<string, unknown>;
      const multipleCards =
        (input.disguiseKind !== "data" &&
          typeof input.cardQty === "number" &&
          input.cardQty > 1) ||
        Array.isArray(input.cardId) ||
        input.cardIds !== undefined ||
        input.cards !== undefined;
      if (multipleCards) {
        return reply.status(400).send({
          error: "Choose only one card to camouflage a virus",
          code: "CAMOUFLAGE_SINGLE_CARD",
        });
      }
    }
    const parsed = camouflageSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      return await startVirusCamouflage(user.id, parsed.data);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/virus/list-amarket", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = listSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      await listVirusOnAmarket(
        user.id,
        parsed.data.virusId,
        parsed.data.price,
      );
      return await getVirusStatus(user.id);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/virus/list-market", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = listSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      await listVirusOnMarket(
        user.id,
        parsed.data.virusId,
        parsed.data.price,
      );
      return await getVirusStatus(user.id);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });
}
