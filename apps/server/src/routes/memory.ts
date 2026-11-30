import type { FastifyInstance } from "fastify";
import type { MarketStatusResponse } from "@h4ck/shared";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import { getGlobalClock } from "../clock.js";
import { query } from "../db/pool.js";
import { attemptBuyData, attemptStealData } from "../economy/hooks.js";
import { getMemoryStatus } from "../economy/memory.js";
import { isAppInstalled } from "../economy/store.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

const stealSchema = z.object({
  targetId: z.string().min(1).optional(),
});

const buySchema = z.object({
  listingId: z.string().min(1).optional(),
  qty: z.number().int().positive().optional(),
});

export async function memoryRoutes(app: FastifyInstance) {
  app.get("/api/memory", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const memory = await getMemoryStatus(user.id);
    return { memory, gameDayUtc: getGlobalClock().gameDayUtc };
  });

  /** Hook: Steal data — enforces memory-full gate (H4CK job deferred). */
  app.post("/api/h4ck/steal-data", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = stealSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }

    try {
      return await attemptStealData(user.id, parsed.data.targetId);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Steal data blocked";
      return reply.status(errorStatus(err)).send({
        error: message,
        code:
          err && typeof err === "object" && "code" in err
            ? (err as { code: string }).code
            : undefined,
      });
    }
  });

  /** BigBlackMarket stub listing surface + buy-data memory gate. */
  app.get("/api/market", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const installed = await isAppInstalled(user.id, "bigblackmarket");
    const memory = await getMemoryStatus(user.id);
    let money = 0;
    if (installed) {
      const { rows } = await query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [user.id],
      );
      money = Number(rows[0]?.money ?? 0);
    }

    const body: MarketStatusResponse = {
      installed,
      listings: [],
      money,
      memory,
      gameDayUtc: getGlobalClock().gameDayUtc,
      note: installed
        ? "Listings stub — P2P market fills in a later slice."
        : "Install BigBlackMarket from Store (100000) to unlock.",
    };
    return body;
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
      const message = err instanceof Error ? err.message : "Buy data blocked";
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
