import type { FastifyInstance } from "fastify";
import {
  OS_NOTIFICATION_CHANNELS,
  type OsNotificationChannel,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../notifications/service.js";

function parseChannel(raw: unknown): OsNotificationChannel {
  if (
    typeof raw === "string" &&
    (OS_NOTIFICATION_CHANNELS as readonly string[]).includes(raw)
  ) {
    return raw as OsNotificationChannel;
  }
  return "all";
}

export async function notificationRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/notifications", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const query = request.query as { limit?: string; channel?: string };
    const limit = query.limit ? Number(query.limit) : 40;
    const channel = parseChannel(query.channel);
    return listNotifications(
      user.id,
      Number.isFinite(limit) ? limit : 40,
      channel,
    );
  });

  app.post("/api/notifications/read-all", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const body = (request.body ?? {}) as { channel?: string };
    const query = request.query as { channel?: string };
    const channel = parseChannel(body.channel ?? query.channel);
    return markAllNotificationsRead(user.id, channel);
  });

  app.post("/api/notifications/:id/read", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const { id } = request.params as { id: string };
    const notification = await markNotificationRead(user.id, id);
    if (!notification) {
      return reply.status(404).send({ error: "Notification not found" });
    }
    return { notification };
  });
}
