/**
 * Player-company chat HTTP surface (header tray).
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { COMPANY_CHAT_MESSAGE_MAX } from "@h4ck/shared";
import {
  getCompanyChatStatus,
  listCompanyChat,
  markCompanyChatRead,
  sendCompanyChatMessage,
} from "../economy/companyChat.js";
import { requireUser } from "../auth/session.js";
import { applyRateLimitReply } from "../security/actionRateLimit.js";
import { sendToAccount } from "../realtime/hub.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    const code = Number((err as { statusCode: number }).statusCode);
    if (Number.isFinite(code) && code >= 400 && code < 600) return code;
  }
  return 500;
}

function errorPayload(err: unknown, fallback: string): { error: string; code?: string } {
  const message =
    err instanceof Error && err.message ? err.message : fallback;
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: string }).code)
      : undefined;
  return code ? { error: message, code } : { error: message };
}

export async function companyChatRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/company/chat/status", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getCompanyChatStatus(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load company chat status"));
    }
  });

  app.get("/api/company/chat", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const q = request.query as { before?: string; limit?: string };
    const before =
      typeof q.before === "string" && q.before.length > 0
        ? q.before
        : undefined;
    const limitRaw = q.limit ? Number(q.limit) : undefined;
    const limit =
      limitRaw !== undefined && Number.isFinite(limitRaw)
        ? Math.floor(limitRaw)
        : undefined;
    try {
      return await listCompanyChat(user.id, { before, limit });
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load company chat"));
    }
  });

  app.post("/api/company/chat/read", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      await markCompanyChatRead(user.id);
      return { ok: true };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not mark company chat read"));
    }
  });

  app.post("/api/company/chat", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({
        body: z.string().min(1).max(COMPANY_CHAT_MESSAGE_MAX),
      })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "body required" });
    }
    try {
      const { message, recipientIds } = await sendCompanyChatMessage(
        user.id,
        parsed.data.body,
      );
      for (const recipientId of recipientIds) {
        sendToAccount(recipientId, {
          type: "company.chat.message",
          message,
        });
      }
      return { message };
    } catch (err: unknown) {
      applyRateLimitReply(reply, err);
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not send company chat"));
    }
  });
}
