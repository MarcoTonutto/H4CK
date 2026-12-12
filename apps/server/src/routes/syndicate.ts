import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import {
  acceptSyndicateInvite,
  acceptSyndicateJoinRequest,
  cancelSyndicateJoinRequest,
  createSyndicate,
  declineSyndicateInvite,
  declineSyndicateJoinRequest,
  depositToSyndicateVault,
  dissolveSyndicateAsLeader,
  getSyndicateStatus,
  inviteToSyndicate,
  kickSyndicateMember,
  leaveSyndicate,
  requestSyndicateJoin,
  searchActiveSyndicates,
  setSyndicateVaultLootShare,
  setSyndicateVice,
  transferSyndicateLeadership,
} from "../economy/syndicate.js";
import {
  cancelSyndicateGroupAttack,
  createSyndicateGroupAttack,
  joinSyndicateGroupAttack,
  leaveSyndicateGroupAttack,
  listSyndicateGroupAttacks,
  sellSyndicateInventory,
} from "../economy/syndicateGroupAttacks.js";
import { buySyndicateUpgrade } from "../economy/syndicateUpgrades.js";
import {
  listSyndicateChat,
  markSyndicateChatRead,
  muteSyndicateChatMember,
  notifySyndicateChatRecipients,
  reportSyndicateChatMessage,
  sendSyndicateChatMessage,
  unmuteSyndicateChatMember,
} from "../economy/syndicateChat.js";
import { sendToAccount } from "../realtime/hub.js";
import { REPORT_REASONS } from "@h4ck/shared";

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

export async function syndicateRoutes(app: FastifyInstance) {
  app.get("/api/syndicate", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await getSyndicateStatus(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load Syndicate Coordinator"));
    }
  });

  app.post("/api/syndicate/create", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ name: z.string().min(1).max(64) })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "name required" });
    }
    try {
      return await createSyndicate(user.id, parsed.data.name);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not create syndicate"));
    }
  });

  app.post("/api/syndicate/invite", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ nick: z.string().min(1).max(32) })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "nick required" });
    }
    try {
      return await inviteToSyndicate(user.id, parsed.data.nick);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not invite"));
    }
  });

  app.get("/api/syndicate/search", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const q =
      typeof (request.query as { q?: unknown }).q === "string"
        ? (request.query as { q: string }).q
        : "";
    try {
      const results = await searchActiveSyndicates(user.id, q);
      return { results };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not search syndicates"));
    }
  });

  app.post("/api/syndicate/join-request", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ syndicateId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "syndicateId required" });
    }
    try {
      return await requestSyndicateJoin(user.id, parsed.data.syndicateId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not request join"));
    }
  });

  app.post("/api/syndicate/join-request/cancel", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ requestId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "requestId required" });
    }
    try {
      return await cancelSyndicateJoinRequest(user.id, parsed.data.requestId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not cancel join request"));
    }
  });

  app.post("/api/syndicate/join-request/accept", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ requestId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "requestId required" });
    }
    try {
      return await acceptSyndicateJoinRequest(user.id, parsed.data.requestId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not accept join request"));
    }
  });

  app.post("/api/syndicate/join-request/decline", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ requestId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "requestId required" });
    }
    try {
      return await declineSyndicateJoinRequest(user.id, parsed.data.requestId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not decline join request"));
    }
  });

  app.post("/api/syndicate/invite/accept", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ inviteId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "inviteId required" });
    }
    try {
      return await acceptSyndicateInvite(user.id, parsed.data.inviteId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not accept invite"));
    }
  });

  app.post("/api/syndicate/invite/decline", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ inviteId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "inviteId required" });
    }
    try {
      return await declineSyndicateInvite(user.id, parsed.data.inviteId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not decline invite"));
    }
  });

  app.post("/api/syndicate/leave", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await leaveSyndicate(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not leave syndicate"));
    }
  });

  app.post("/api/syndicate/kick", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ accountId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "accountId required" });
    }
    try {
      return await kickSyndicateMember(user.id, parsed.data.accountId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not kick member"));
    }
  });

  app.post("/api/syndicate/vice", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ accountId: z.string().uuid().nullable() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "accountId required (or null)" });
    }
    try {
      return await setSyndicateVice(user.id, parsed.data.accountId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not set Vice"));
    }
  });

  app.post("/api/syndicate/transfer", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ accountId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "accountId required" });
    }
    try {
      return await transferSyndicateLeadership(user.id, parsed.data.accountId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not transfer leadership"));
    }
  });

  app.post("/api/syndicate/deposit", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ amount: z.number().int().positive() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "amount required" });
    }
    try {
      return await depositToSyndicateVault(user.id, parsed.data.amount);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not deposit"));
    }
  });

  app.post("/api/syndicate/loot-share", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ vaultLootSharePct: z.union([z.literal(0), z.literal(25), z.literal(50)]) })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "vaultLootSharePct must be 0, 25, or 50" });
    }
    try {
      return await setSyndicateVaultLootShare(
        user.id,
        parsed.data.vaultLootSharePct,
      );
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not set loot share"));
    }
  });

  app.post("/api/syndicate/dissolve", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await dissolveSyndicateAsLeader(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not dissolve syndicate"));
    }
  });

  app.get("/api/syndicate/attacks", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return { attacks: await listSyndicateGroupAttacks(user.id) };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not list group attacks"));
    }
  });

  app.post("/api/syndicate/attacks", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({
        targetKind: z.enum(["company", "state"]),
        targetId: z.string().min(1),
        hackType: z.string().min(1),
      })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid group attack body" });
    }
    try {
      return await createSyndicateGroupAttack(user.id, parsed.data);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not create group attack"));
    }
  });

  app.post("/api/syndicate/attacks/join", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ attackId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "attackId required" });
    }
    try {
      return await joinSyndicateGroupAttack(user.id, parsed.data.attackId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not join group attack"));
    }
  });

  app.post("/api/syndicate/attacks/leave", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ attackId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "attackId required" });
    }
    try {
      return await leaveSyndicateGroupAttack(user.id, parsed.data.attackId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not leave group attack"));
    }
  });

  app.post("/api/syndicate/attacks/cancel", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ attackId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "attackId required" });
    }
    try {
      return await cancelSyndicateGroupAttack(user.id, parsed.data.attackId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not cancel group attack"));
    }
  });

  app.post("/api/syndicate/upgrade", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ upgradeId: z.string().min(1) })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "upgradeId required" });
    }
    try {
      return await buySyndicateUpgrade(user.id, parsed.data.upgradeId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not buy upgrade"));
    }
  });

  app.post("/api/syndicate/inventory/sell", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({
        subjectKind: z.enum(["npc", "player", "company", "state"]),
        subjectId: z.string().min(1),
        qty: z.number().int().positive(),
      })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid sell body" });
    }
    try {
      return await sellSyndicateInventory(user.id, parsed.data);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not sell shared data"));
    }
  });

  app.get("/api/syndicate/chat", async (request, reply) => {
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
      return await listSyndicateChat(user.id, { before, limit });
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not load syndicate chat"));
    }
  });

  app.post("/api/syndicate/chat/read", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      await markSyndicateChatRead(user.id);
      return { ok: true };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not mark syndicate chat read"));
    }
  });

  app.post("/api/syndicate/chat", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ body: z.string().min(1).max(2000) })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "body required" });
    }
    try {
      const { message, recipientIds } = await sendSyndicateChatMessage(
        user.id,
        parsed.data.body,
      );
      for (const recipientId of recipientIds) {
        sendToAccount(recipientId, {
          type: "syndicate.chat.message",
          message,
        });
      }
      await notifySyndicateChatRecipients(recipientIds, message);
      return { message };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not send syndicate chat"));
    }
  });

  app.post("/api/syndicate/chat/mute", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ accountId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "accountId required" });
    }
    try {
      return await muteSyndicateChatMember(user.id, parsed.data.accountId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not mute member"));
    }
  });

  app.post("/api/syndicate/chat/unmute", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({ accountId: z.string().uuid() })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "accountId required" });
    }
    try {
      return await unmuteSyndicateChatMember(user.id, parsed.data.accountId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not unmute member"));
    }
  });

  app.post("/api/syndicate/chat/report", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = z
      .object({
        messageId: z.string().uuid(),
        reason: z.enum(REPORT_REASONS),
        note: z.string().max(500).optional(),
      })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "invalid report body" });
    }
    try {
      return await reportSyndicateChatMessage(
        user.id,
        parsed.data.messageId,
        parsed.data.reason,
        parsed.data.note ?? "",
      );
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send(errorPayload(err, "Could not report message"));
    }
  });
}
