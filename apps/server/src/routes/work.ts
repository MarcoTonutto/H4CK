import type { FastifyInstance } from "fastify";
import {
  JOB_LIST,
  JOBS,
  SALARY_ABSENCE_CAP_DAYS,
  SALARY_PARTIAL_RATE,
  type JobId,
  type WorkStatusResponse,
} from "@h4ck/shared";
import { z } from "zod";
import { requireUser } from "../auth/session.js";
import { getGlobalClock } from "../clock.js";
import {
  getPlayerCompanyWorkRole,
  getWorkCompanyBoard,
  getWorkEmployerDesk,
} from "../economy/entrepeniour.js";
import {
  getPlayerEconomy,
  isJobId,
  quitJob,
  takeJob,
} from "../economy/salary.js";
import {
  hookOnboardingSafe,
  onJobTaken,
} from "../gambero/service.js";

const takeSchema = z.object({
  jobId: z.enum([
    "software_engineer",
    "crypto_lover",
    "influencer",
    "network_technician",
    "accountant",
  ]),
});

const boardQuerySchema = z.object({
  q: z.string().max(40).optional(),
});

export async function workRoutes(app: FastifyInstance) {
  app.get("/api/work", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const economy = await getPlayerEconomy(user.id);
    const clock = getGlobalClock();
    const activeJobId = isJobId(economy.active_job_id)
      ? economy.active_job_id
      : null;
    const playerCompany = await getPlayerCompanyWorkRole(user.id);

    const body: WorkStatusResponse = {
      jobs: JOB_LIST,
      employment: {
        activeJobId,
        activeJob: activeJobId ? JOBS[activeJobId] : null,
        lastSalaryGameDay: economy.last_salary_game_day,
        lastLoginGameDay: economy.last_login_game_day,
        salaryAbsenceDays: economy.salary_absence_days,
        todaySalaryPaid: economy.last_salary_game_day === clock.gameDayUtc,
      },
      money: Number(economy.money),
      gameDayUtc: clock.gameDayUtc,
      partialRate: SALARY_PARTIAL_RATE,
      absenceCapDays: SALARY_ABSENCE_CAP_DAYS,
      playerCompany,
    };
    return body;
  });

  app.get("/api/work/companies", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = boardQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid search query" });
    }

    return getWorkCompanyBoard(user.id, parsed.data.q ?? "");
  });

  app.get("/api/work/employer", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getWorkEmployerDesk(user.id);
  });

  app.post("/api/work/take", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = takeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid job id" });
    }

    try {
      await takeJob(user.id, parsed.data.jobId as JobId);
      hookOnboardingSafe("job-taken", user.id, () => onJobTaken(user.id));
      return reply.status(200).send({ ok: true });
    } catch (err: unknown) {
      const status =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode: number }).statusCode)
          : 500;
      const message = err instanceof Error ? err.message : "Could not take job";
      return reply.status(status).send({ error: message });
    }
  });

  app.post("/api/work/quit", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    await quitJob(user.id);
    return { ok: true };
  });
}
