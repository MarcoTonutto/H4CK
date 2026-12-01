import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session.js";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../notifications/service.js";

export async function notificationRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/notifications", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const query = request.query as { limit?: string };
    const limit = query.limit ? Number(query.limit) : 40;
    return listNotifications(user.id, Number.isFinite(limit) ? limit : 40);
  });

  app.post("/api/notifications/read-all", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return markAllNotificationsRead(user.id);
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
