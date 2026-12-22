import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  INDUSTRY_SECTOR_IDS,
  MAX_EMPLOYEE_DAILY_SALARY,
  MIN_COMPANY_INVEST,
  MIN_EMPLOYEE_DAILY_SALARY,
  STOCK_DIVIDEND_FREQUENCIES,
  WORLD_NATION_IDS,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import { pool } from "../db/pool.js";
import {
  acceptApplication,
  applyToCompany,
  closeCompanySeat,
  fireEmployee,
  foundCompany,
  getEntrepeniourStatus,
  investInCompany,
  leaveCompany,
  moveCompanyHq,
  openCompanySeat,
  rejectApplication,
  setEmployeeSalary,
} from "../economy/entrepeniour.js";
import {
  goPublic,
  payManualDividend,
  setAutomaticDividend,
} from "../economy/stockAndTonic.js";
import { hookOnboardingSafe, onJobTaken } from "../gambero/service.js";

const foundSchema = z.object({
  name: z.string().min(3).max(40),
  nationId: z.enum(WORLD_NATION_IDS as unknown as [string, ...string[]]),
  sectorId: z.enum(INDUSTRY_SECTOR_IDS as unknown as [string, ...string[]]),
});

/** Floor 0; technical max = Number.MAX_SAFE_INTEGER (server enforces). */
const salarySchema = z.object({
  accountId: z.string().uuid(),
  dailySalary: z
    .number()
    .int()
    .min(MIN_EMPLOYEE_DAILY_SALARY)
    .max(MAX_EMPLOYEE_DAILY_SALARY),
});

const investSchema = z.object({
  amount: z.number().int().min(MIN_COMPANY_INVEST),
});

const openSeatSchema = z.object({
  nationId: z.enum(WORLD_NATION_IDS as unknown as [string, ...string[]]),
});

const seatIdSchema = z.object({
  seatId: z.string().uuid(),
});

const fireSchema = z.object({
  accountId: z.string().uuid(),
});

const applySchema = z.object({
  companyId: z.string().uuid(),
});

const applicationActionSchema = z.object({
  applicationId: z.string().uuid(),
});

function errorStatus(err: unknown): number {
  return err && typeof err === "object" && "statusCode" in err
    ? Number((err as { statusCode: number }).statusCode)
    : 500;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export async function entrepeniourRoutes(app: FastifyInstance) {
  app.get("/api/entrepeniour", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return getEntrepeniourStatus(user.id);
  });

  app.post("/api/entrepeniour/found", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = foundSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid founding payload" });
    }

    try {
      const company = await foundCompany(user.id, parsed.data);
      return { ok: true, company };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not found company") });
    }
  });

  app.post("/api/entrepeniour/salary", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = salarySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid salary payload" });
    }

    try {
      const company = await setEmployeeSalary(
        user.id,
        parsed.data.accountId,
        parsed.data.dailySalary,
      );
      return { ok: true, company };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not update salary") });
    }
  });

  app.post("/api/entrepeniour/invest", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = investSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid invest payload" });
    }

    try {
      const company = await investInCompany(user.id, parsed.data.amount);
      return { ok: true, company };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not invest") });
    }
  });

  app.post("/api/entrepeniour/seats", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = openSeatSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid seat payload" });
    }

    try {
      const company = await openCompanySeat(user.id, parsed.data.nationId);
      return { ok: true, company };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not open seat") });
    }
  });

  app.post("/api/entrepeniour/seats/close", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = seatIdSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid seat payload" });
    }

    try {
      const company = await closeCompanySeat(user.id, parsed.data.seatId);
      return { ok: true, company };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not close seat") });
    }
  });

  app.post("/api/entrepeniour/hq", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = seatIdSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid HQ payload" });
    }

    try {
      const company = await moveCompanyHq(user.id, parsed.data.seatId);
      return { ok: true, company };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not move HQ") });
    }
  });

  app.post("/api/entrepeniour/fire", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = fireSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid fire payload" });
    }

    try {
      const company = await fireEmployee(user.id, parsed.data.accountId);
      return { ok: true, company };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not fire employee") });
    }
  });

  app.post("/api/entrepeniour/apply", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = applySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid apply payload" });
    }

    try {
      return await applyToCompany(user.id, parsed.data.companyId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not apply") });
    }
  });

  app.post("/api/entrepeniour/applications/accept", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = applicationActionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid application payload" });
    }

    try {
      const company = await acceptApplication(
        user.id,
        parsed.data.applicationId,
      );
      const { rows: hired } = await pool.query<{
        applicant_account_id: string;
      }>(
        `SELECT applicant_account_id
         FROM company_job_applications
         WHERE id = $1`,
        [parsed.data.applicationId],
      );
      const hiredAccountId = hired[0]?.applicant_account_id;
      if (hiredAccountId) {
        hookOnboardingSafe("job-taken", hiredAccountId, () =>
          onJobTaken(hiredAccountId),
        );
      }
      return { ok: true, company };
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not accept application") });
    }
  });

  app.post("/api/entrepeniour/applications/reject", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const parsed = applicationActionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid application payload" });
    }

    try {
      return await rejectApplication(user.id, parsed.data.applicationId);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not reject application") });
    }
  });

  app.post("/api/entrepeniour/leave", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    try {
      return await leaveCompany(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not leave company") });
    }
  });

  app.post("/api/entrepeniour/go-public", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    try {
      return await goPublic(user.id);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not go public") });
    }
  });

  const dividendSchema = z.object({
    perShare: z.number().int().min(0),
    frequency: z.enum(
      STOCK_DIVIDEND_FREQUENCIES as unknown as [string, ...string[]],
    ),
  });

  app.post("/api/entrepeniour/stock/dividend", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = dividendSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid dividend settings" });
    }
    try {
      return await setAutomaticDividend(user.id, {
        perShare: parsed.data.perShare,
        frequency: parsed.data.frequency as (typeof STOCK_DIVIDEND_FREQUENCIES)[number],
      });
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not update dividend") });
    }
  });

  const manualDivSchema = z.object({
    perShare: z.number().int().min(1),
  });

  app.post("/api/entrepeniour/stock/dividend/manual", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = manualDivSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid manual dividend" });
    }
    try {
      return await payManualDividend(user.id, parsed.data.perShare);
    } catch (err: unknown) {
      return reply
        .status(errorStatus(err))
        .send({ error: errorMessage(err, "Could not pay dividend") });
    }
  });
}
