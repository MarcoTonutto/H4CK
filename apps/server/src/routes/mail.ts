import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  downloadMailAttachments,
  getMailStatus,
  markMailRead,
  sendMail,
} from "../economy/mail.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Mail error";
}

const sendSchema = z.object({
  toNick: z.string().min(1).max(24),
  title: z.string().min(1).max(2000),
  body: z.string().max(2000).optional(),
  money: z.number().int().min(0).optional(),
  packetId: z.string().uuid().nullable().optional(),
  dataSubjectKind: z
    .enum(["npc", "player", "company", "state"])
    .nullable()
    .optional(),
  dataSubjectId: z.string().min(1).max(80).nullable().optional(),
  dataQty: z.number().int().min(0).optional(),
  cardId: z.string().min(1).nullable().optional(),
  infectedCardId: z.string().uuid().nullable().optional(),
  cardQty: z.number().int().min(1).optional(),
  virusId: z.string().uuid().nullable().optional(),
  packId: z.string().uuid().nullable().optional(),
  componentId: z.string().uuid().nullable().optional(),
  specialId: z.string().uuid().nullable().optional(),
});

const readSchema = z.object({
  messageId: z.string().uuid(),
});

export async function mailRoutes(app: FastifyInstance) {
  app.get("/api/mail", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getMailStatus(user.id);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/mail/send", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = sendSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      return await sendMail(user.id, parsed.data);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/mail/read", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = readSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      return await markMailRead(user.id, parsed.data.messageId);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });

  app.post("/api/mail/download", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = readSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid body" });
    }
    try {
      return await downloadMailAttachments(user.id, parsed.data.messageId);
    } catch (err: unknown) {
      return reply.status(errorStatus(err)).send({ error: errorMessage(err) });
    }
  });
}
