import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session.js";
import {
  ensureOnboardingStarted,
  getOnboardingStatus,
} from "../gambero/service.js";

export async function gamberoRoutes(app: FastifyInstance) {
  app.get("/api/gambero/onboarding", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const status =
      (await getOnboardingStatus(user.id)) ??
      (await ensureOnboardingStarted(user.id));
    // Daily offers retired 2026-12-14; field kept null for older clients.
    return { onboarding: status, daily: null };
  });
}
