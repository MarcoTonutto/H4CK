import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session.js";
import {
  ensureDailyJob,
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
    const daily = await ensureDailyJob(user.id);
    return { onboarding: status, daily };
  });
}
