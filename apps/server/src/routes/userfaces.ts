import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  PLAYER_AVATAR_GALLERY,
  PLAYER_AVATAR_GALLERY_SERIES,
  PLAYER_AVATAR_GALLERY_SERIES_LABELS,
  REPORT_REASONS,
  USERFACES_BIO_MAX,
  USERFACES_LOOKUP_NICK_PATTERN,
  USERFACES_NICK_MAX,
  USERFACES_NICK_MIN,
  USERFACES_NICK_PATTERN,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  ActionRateLimitError,
  applyRateLimitReply,
  assertActionRateLimit,
} from "../security/actionRateLimit.js";
import { SocialError } from "../social/errors.js";
import {
  listConversations,
  listMessages,
  openConversationWithNick,
  sendMessage,
} from "../social/chat.js";
import {
  getMeStatus,
  upsertMyProfile,
} from "../social/profile.js";
import {
  getPublicProfileForViewer,
  searchPublicProfiles,
} from "../social/profileView.js";
import { findNpcPersonaByNick } from "@h4ck/shared";
import { startHack } from "../h4ck/service.js";
import { getProfileByNick } from "../social/profile.js";
import {
  addToPersonList,
  listPersonList,
  removeFromPersonList,
} from "../social/personLists.js";
import {
  blockNick,
  isReportReason,
  muteNick,
  reportNick,
  unblockNick,
  unmuteNick,
} from "../social/relations.js";
import { notifyChatMessage } from "../notifications/service.js";
import { sendToAccount } from "../realtime/hub.js";
import {
  ensureOnboardingStarted,
  hookOnboardingSafe,
  onPlayerNickReady,
} from "../gambero/service.js";

function sendSocialError(
  reply: {
    status: (code: number) => { send: (body: unknown) => unknown };
    header: (name: string, value: string) => unknown;
  },
  err: unknown,
) {
  applyRateLimitReply(reply, err);
  if (err instanceof SocialError || err instanceof ActionRateLimitError) {
    return reply.status(err.statusCode).send({
      error: err.message,
      code: err.code,
    });
  }
  throw err;
}

const nickSchema = z
  .string()
  .min(USERFACES_NICK_MIN)
  .max(USERFACES_NICK_MAX)
  .regex(USERFACES_NICK_PATTERN);

const lookupNickSchema = z
  .string()
  .min(USERFACES_NICK_MIN)
  .max(USERFACES_NICK_MAX)
  .regex(USERFACES_LOOKUP_NICK_PATTERN);

const upsertSchema = z.object({
  nick: nickSchema,
  bio: z.string().max(USERFACES_BIO_MAX).optional(),
  avatarId: z.string().max(40).nullable().optional(),
});

const openChatSchema = z.object({
  nick: lookupNickSchema,
});

const sendSchema = z.object({
  body: z.string().min(1).max(500),
});

const nickBodySchema = z.object({
  nick: lookupNickSchema,
});

const reportSchema = z.object({
  nick: lookupNickSchema,
  reason: z.enum(REPORT_REASONS),
  note: z.string().max(500).optional(),
  messageId: z.string().uuid().optional(),
});

export async function userFacesRoutes(app: FastifyInstance) {
  app.get("/api/userfaces/me", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const status = await getMeStatus(user.id);
    if (status.profile) {
      hookOnboardingSafe("ensure", user.id, () =>
        ensureOnboardingStarted(user.id).then(() => undefined),
      );
    }
    return status;
  });

  app.put("/api/userfaces/me", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = upsertSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid nick or bio" });
    }
    try {
      const profile = await upsertMyProfile(
        user.id,
        parsed.data.nick,
        parsed.data.bio,
        parsed.data.avatarId,
      );
      sendToAccount(user.id, {
        type: "userfaces.profile",
        nick: profile.nick,
        avatarUrl: profile.avatarUrl ?? "",
        avatarId: profile.avatarId ?? null,
      });
      // Await first ping so UserFaces can show Gambero immediately
      try {
        await onPlayerNickReady(user.id);
      } catch {
        hookOnboardingSafe("nick-ready-retry", user.id, () =>
          onPlayerNickReady(user.id),
        );
      }
      return { profile };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.get("/api/userfaces/avatars", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const series = PLAYER_AVATAR_GALLERY_SERIES.map((id) => ({
      id,
      label: PLAYER_AVATAR_GALLERY_SERIES_LABELS[id],
      avatars: PLAYER_AVATAR_GALLERY.filter((a) => a.series === id).map((a) => ({
        id: a.id,
        url: a.url,
        index: a.index,
      })),
    }));
    return { series };
  });

  app.get("/api/userfaces/search", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const q =
      typeof (request.query as { q?: string }).q === "string"
        ? (request.query as { q: string }).q
        : "";
    try {
      await assertActionRateLimit("userfacesSearch", user.id);
      const results = await searchPublicProfiles(q);
      return { results };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.get("/api/userfaces/profile/:nick", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const { nick } = request.params as { nick: string };
    try {
      const profile = await getPublicProfileForViewer(user.id, nick);
      return { profile };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  /** Start Spy on a profile nick (players + person NPCs). */
  app.post("/api/userfaces/spy", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = nickBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid nick" });
    }
    try {
      const nick = parsed.data.nick;
      const npc = findNpcPersonaByNick(nick);
      let targetId: string;
      let targetKind: "player" | "npc";
      if (npc) {
        if (npc.id === "npc-gambero") {
          return reply.status(400).send({
            error: "Spy is not available on this profile yet",
            code: "SPY_KIND_UNSUPPORTED",
          });
        }
        targetId = npc.id;
        targetKind = "npc";
      } else {
        const profile = await getProfileByNick(nick);
        if (!profile) {
          return reply.status(404).send({ error: "Player not found" });
        }
        if (profile.accountId === user.id) {
          return reply.status(400).send({
            error: "Cannot spy on yourself",
            code: "SPY_SELF",
          });
        }
        targetId = profile.accountId;
        targetKind = "player";
      }
      const job = await startHack(user.id, {
        hackType: "spy",
        targetId,
        targetKind,
      });
      return { job };
    } catch (err) {
      if (err instanceof SocialError) {
        return sendSocialError(reply, err);
      }
      const status =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode: number }).statusCode)
          : 500;
      return reply.status(status).send({
        error: err instanceof Error ? err.message : "Could not start Spy",
        code:
          err && typeof err === "object" && "code" in err
            ? (err as { code: string }).code
            : undefined,
      });
    }
  });

  app.get("/api/userfaces/conversations", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      const conversations = await listConversations(user.id);
      return { conversations };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.post("/api/userfaces/conversations", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = openChatSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid nick" });
    }
    try {
      const conversation = await openConversationWithNick(
        user.id,
        parsed.data.nick,
      );
      return { conversation };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.get(
    "/api/userfaces/conversations/:id/messages",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const { id } = request.params as { id: string };
      const query = request.query as { before?: string; limit?: string };
      const before =
        typeof query.before === "string" ? query.before : undefined;
      const limit = query.limit ? Number(query.limit) : 50;
      try {
        const messages = await listMessages(user.id, id, before, limit);
        return { messages };
      } catch (err) {
        return sendSocialError(reply, err);
      }
    },
  );

  app.post(
    "/api/userfaces/conversations/:id/messages",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const { id } = request.params as { id: string };
      const parsed = sendSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid message body" });
      }
      try {
        const { message, peerId, peerMutedSender } = await sendMessage(
          user.id,
          id,
          parsed.data.body,
        );
        if (!peerMutedSender) {
          sendToAccount(peerId, { type: "chat.message", message });
          await notifyChatMessage(peerId, {
            conversationId: message.conversationId,
            senderNick: message.senderNick,
            body: message.body,
            messageId: message.id,
          });
        }
        return { message };
      } catch (err) {
        return sendSocialError(reply, err);
      }
    },
  );

  app.post("/api/userfaces/mute", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = nickBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid nick" });
    }
    try {
      await muteNick(user.id, parsed.data.nick);
      return { ok: true };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.delete("/api/userfaces/mute/:nick", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const { nick } = request.params as { nick: string };
    try {
      await unmuteNick(user.id, nick);
      return { ok: true };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.post("/api/userfaces/block", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = nickBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid nick" });
    }
    try {
      await blockNick(user.id, parsed.data.nick);
      return { ok: true };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.delete("/api/userfaces/block/:nick", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const { nick } = request.params as { nick: string };
    try {
      await unblockNick(user.id, nick);
      return { ok: true };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.post("/api/userfaces/report", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = reportSchema.safeParse(request.body);
    if (!parsed.success || !isReportReason(parsed.data?.reason ?? "")) {
      return reply.status(400).send({ error: "Invalid report payload" });
    }
    try {
      const result = await reportNick(
        user.id,
        parsed.data.nick,
        parsed.data.reason,
        parsed.data.note,
        parsed.data.messageId,
      );
      return { ok: true, reportId: result.id };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  // Owner-private person lists (friends = one-way direct add; attack targets private).
  app.get("/api/userfaces/friends", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const results = await listPersonList(user.id, "friends");
    return { results };
  });

  app.post("/api/userfaces/friends", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = nickBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid nick" });
    }
    try {
      const entry = await addToPersonList(user.id, "friends", parsed.data.nick);
      return { ok: true, entry };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.delete("/api/userfaces/friends/:nick", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const { nick } = request.params as { nick: string };
    try {
      await removeFromPersonList(user.id, "friends", nick);
      return { ok: true };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.get("/api/userfaces/targets", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const results = await listPersonList(user.id, "attack_targets");
    return { results };
  });

  app.post("/api/userfaces/targets", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = nickBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid nick" });
    }
    try {
      const entry = await addToPersonList(
        user.id,
        "attack_targets",
        parsed.data.nick,
      );
      return { ok: true, entry };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.get("/api/userfaces/showcase/choices", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      const { listShowcaseChoices } = await import("../social/showcase.js");
      return { choices: await listShowcaseChoices(user.id) };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.get("/api/userfaces/showcase/feed", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      const { listShowcaseFeed } = await import("../social/showcase.js");
      return { posts: await listShowcaseFeed(user.id) };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.post("/api/userfaces/showcase", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const body = z
      .object({
        kind: z.enum(["data", "card", "virus", "pack", "component", "special"]),
        key: z.string().min(1).max(120),
      })
      .safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid showcase item" });
    }
    try {
      const { addToShowcase } = await import("../social/showcase.js");
      return { item: await addToShowcase(user.id, body.data.kind, body.data.key) };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.delete("/api/userfaces/showcase/:id", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const { id } = request.params as { id: string };
    try {
      const { removeFromShowcase } = await import("../social/showcase.js");
      await removeFromShowcase(user.id, id);
      return { ok: true };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.post("/api/userfaces/showcase/heart", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const body = z.object({ postId: z.string().uuid() }).safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Invalid post" });
    }
    try {
      const { toggleShowcaseHeart } = await import("../social/showcase.js");
      return await toggleShowcaseHeart(user.id, body.data.postId);
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });

  app.delete("/api/userfaces/targets/:nick", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const { nick } = request.params as { nick: string };
    try {
      await removeFromPersonList(user.id, "attack_targets", nick);
      return { ok: true };
    } catch (err) {
      return sendSocialError(reply, err);
    }
  });
}
