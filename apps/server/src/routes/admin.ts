import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  ADMIN_DELETE_CONFIRM_PHRASE,
  ADMIN_MUTE_HOURS_MAX,
  ADMIN_MUTE_HOURS_MIN,
  isAdminReportStatus,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  adminAdjustMoney,
  adminAdjustStockShares,
  adminBlockAccount,
  adminCreateInvite,
  adminDeleteAccount,
  adminDeleteSyndicateChatMessage,
  adminDissolveSyndicate,
  adminKickFromSyndicate,
  adminListInvites,
  adminMuteAccount,
  adminRenameNick,
  adminMuteSyndicateChat,
  adminSetServerLevels,
  adminPurgeSyndicateChat,
  adminRevokeInvite,
  adminUnblockAccount,
  adminUnmuteAccount,
  adminUnlockApp,
  assertAdminAccount,
  getAdminGameStats,
  getAdminPlayerDetail,
  listAdminPlayers,
} from "../economy/admin.js";
import { setPlayerBotEnabledByAccount } from "../economy/playerBots.js";
import {
  adminBlockFromReport,
  adminIgnoreReport,
  adminMuteFromReport,
  adminWarnFromReport,
  listAdminReports,
} from "../economy/adminReports.js";
import { isStoreCatalogId } from "../economy/store.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

const moneySchema = z.object({
  amount: z.number().int(),
  memo: z.string().min(1).max(160),
});

const unlockSchema = z.object({
  appId: z.string().min(1).max(64),
});

const muteSchema = z.object({
  hours: z.number().int().min(ADMIN_MUTE_HOURS_MIN).max(ADMIN_MUTE_HOURS_MAX),
  reason: z.string().min(1).max(500),
});

const unmuteSchema = z.object({
  reason: z.string().min(1).max(500),
});

const stockAdjustSchema = z.object({
  listingId: z.string().uuid(),
  qty: z.number().int().positive(),
  reason: z.string().min(1).max(500),
});

const deleteSchema = z.object({
  confirmIdentity: z.string().min(1).max(320),
  confirmPhrase: z.string().min(1).max(32),
});

const renameSchema = z.object({
  nick: z.string().min(1).max(24),
});

const botEnabledSchema = z.object({
  enabled: z.boolean(),
});

const serverLevelSchema = z.number().int().min(0);

const serverLevelsSchema = z.object({
  memoryLevel: serverLevelSchema,
  powerLevel: serverLevelSchema,
  speedLevel: serverLevelSchema,
  securityLevel: serverLevelSchema,
  lootLevel: serverLevelSchema,
});

export async function adminRoutes(app: FastifyInstance) {
  app.get("/api/admin/status", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      await assertAdminAccount(user.id);
      const stats = await getAdminGameStats();
      return { isAdmin: true, stats };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Admin access denied") });
    }
  });

  app.get("/api/admin/players", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const raw = request.query as {
      q?: unknown;
      limit?: unknown;
      offset?: unknown;
      sort?: unknown;
      order?: unknown;
    };
    const q = typeof raw.q === "string" ? raw.q : "";
    const limit =
      typeof raw.limit === "string" && /^\d+$/.test(raw.limit)
        ? Number(raw.limit)
        : 40;
    const offset =
      typeof raw.offset === "string" && /^\d+$/.test(raw.offset)
        ? Number(raw.offset)
        : 0;
    const sort = typeof raw.sort === "string" ? raw.sort : "createdAt";
    const order = typeof raw.order === "string" ? raw.order : "desc";
    try {
      const result = await listAdminPlayers(user.id, {
        query: q,
        limit,
        offset,
        sort,
        order,
      });
      return result;
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Failed to list players") });
    }
  });

  app.get<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        return await getAdminPlayerDetail(user.id, request.params.accountId);
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to load player") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/money",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = moneySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid money amount" });
      }
      try {
        const result = await adminAdjustMoney(
          user.id,
          request.params.accountId,
          parsed.data.amount,
          parsed.data.memo,
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to change money") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/unlock-app",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = unlockSchema.safeParse(request.body);
      if (!parsed.success || !isStoreCatalogId(parsed.data.appId)) {
        return reply.status(400).send({ error: "Invalid app" });
      }
      try {
        const result = await adminUnlockApp(
          user.id,
          request.params.accountId,
          parsed.data.appId,
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to unlock app") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/mute",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = muteSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid mute request" });
      }
      try {
        const result = await adminMuteAccount(
          user.id,
          request.params.accountId,
          parsed.data.hours,
          parsed.data.reason,
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to mute account") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/rename",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = renameSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid rename request" });
      }
      try {
        const result = await adminRenameNick(
          user.id,
          request.params.accountId,
          parsed.data.nick,
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to rename player") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/server-levels",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = serverLevelsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid ServerHub levels" });
      }
      try {
        return await adminSetServerLevels(
          user.id,
          request.params.accountId,
          parsed.data,
        );
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to set ServerHub levels") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/bot-enabled",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = botEnabledSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid bot toggle" });
      }
      try {
        await assertAdminAccount(user.id);
        await setPlayerBotEnabledByAccount(
          request.params.accountId,
          parsed.data.enabled,
          user.id,
        );
        return { ok: true, enabled: parsed.data.enabled };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to update bot") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/unmute",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = unmuteSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid unmute request" });
      }
      try {
        await adminUnmuteAccount(
          user.id,
          request.params.accountId,
          parsed.data.reason,
        );
        return { ok: true };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to unmute account") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/stock/grant",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = stockAdjustSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid stock grant" });
      }
      try {
        const result = await adminAdjustStockShares(
          user.id,
          request.params.accountId,
          { ...parsed.data, side: "grant" },
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to grant shares") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/stock/revoke",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = stockAdjustSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid stock revoke" });
      }
      try {
        const result = await adminAdjustStockShares(
          user.id,
          request.params.accountId,
          { ...parsed.data, side: "revoke" },
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to revoke shares") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/block",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        const result = await adminBlockAccount(
          user.id,
          request.params.accountId,
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to block account") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/unblock",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        await adminUnblockAccount(user.id, request.params.accountId);
        return { ok: true };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to unblock account") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/delete",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = deleteSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: `Closing an account requires the player name and the word ${ADMIN_DELETE_CONFIRM_PHRASE}`,
        });
      }
      try {
        await adminDeleteAccount(
          user.id,
          request.params.accountId,
          parsed.data.confirmIdentity,
          parsed.data.confirmPhrase,
        );
        return { ok: true };
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to delete account") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/syndicate/kick",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        return await adminKickFromSyndicate(user.id, request.params.accountId);
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to kick from syndicate") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/syndicate/dissolve",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        return await adminDissolveSyndicate(user.id, request.params.accountId);
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to dissolve syndicate") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/syndicate/purge-chat",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        return await adminPurgeSyndicateChat(user.id, request.params.accountId);
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to purge syndicate chat") });
      }
    },
  );

  app.post<{ Params: { accountId: string } }>(
    "/api/admin/players/:accountId/syndicate/mute",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        return await adminMuteSyndicateChat(user.id, request.params.accountId);
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to mute syndicate chat") });
      }
    },
  );

  app.get("/api/admin/invites", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      const invites = await adminListInvites(user.id);
      return { invites };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Failed to list invites") });
    }
  });

  app.post("/api/admin/invites", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      const created = await adminCreateInvite(user.id);
      return { invite: created };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Failed to create invite") });
    }
  });

  app.post<{ Params: { inviteId: string } }>(
    "/api/admin/invites/:inviteId/revoke",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        return await adminRevokeInvite(user.id, request.params.inviteId);
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to revoke invite") });
      }
    },
  );

  app.get("/api/admin/reports", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const raw =
      typeof (request.query as { status?: unknown }).status === "string"
        ? (request.query as { status: string }).status
        : "pending";
    const status =
      raw === "all" || isAdminReportStatus(raw) ? raw : "pending";
    try {
      return await listAdminReports(user.id, status);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Failed to list reports") });
    }
  });

  app.post<{ Params: { reportId: string } }>(
    "/api/admin/reports/:reportId/ignore",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        return await adminIgnoreReport(user.id, request.params.reportId);
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to ignore report") });
      }
    },
  );

  app.post<{ Params: { reportId: string } }>(
    "/api/admin/reports/:reportId/warn",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = z
        .object({ note: z.string().max(500).optional() })
        .safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid warning note" });
      }
      try {
        return await adminWarnFromReport(
          user.id,
          request.params.reportId,
          parsed.data.note ?? "",
        );
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to warn player") });
      }
    },
  );

  app.post<{ Params: { reportId: string } }>(
    "/api/admin/reports/:reportId/mute",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = z
        .object({
          hours: z
            .number()
            .int()
            .min(ADMIN_MUTE_HOURS_MIN)
            .max(ADMIN_MUTE_HOURS_MAX),
          note: z.string().max(500).optional(),
        })
        .safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({
          error: `Mute duration must be a whole number of hours from ${ADMIN_MUTE_HOURS_MIN} to ${ADMIN_MUTE_HOURS_MAX}`,
        });
      }
      try {
        return await adminMuteFromReport(
          user.id,
          request.params.reportId,
          parsed.data.hours,
          parsed.data.note ?? "",
        );
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to mute player") });
      }
    },
  );

  app.post<{ Params: { reportId: string } }>(
    "/api/admin/reports/:reportId/block",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      try {
        return await adminBlockFromReport(user.id, request.params.reportId);
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({ error: errorMessage(err, "Failed to block account") });
      }
    },
  );

  app.post(
    "/api/admin/syndicate/chat/delete",
    async (request, reply) => {
      const user = await requireUser(request, reply);
      if (!user) return;
      const parsed = z
        .object({ messageId: z.string().uuid() })
        .safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({ error: "messageId required" });
      }
      try {
        return await adminDeleteSyndicateChatMessage(
          user.id,
          parsed.data.messageId,
        );
      } catch (err: unknown) {
        return reply
          .status(errorStatus(err))
          .send({
            error: errorMessage(err, "Failed to delete syndicate message"),
          });
      }
    },
  );
}
