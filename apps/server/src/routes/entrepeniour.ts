import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  INDUSTRY_SECTOR_IDS,
  MAX_EMPLOYEE_DAILY_SALARY,
  MIN_COMPANY_INVEST,
  MIN_EMPLOYEE_DAILY_SALARY,
  WORLD_NATION_IDS,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import {
  foundCompany,
  getEntrepeniourStatus,
  investInCompany,
  openCompanySeat,
  setEmployeeSalary,
} from "../economy/entrepeniour.js";

const foundSchema = z.object({
  name: z.string().min(3).max(40),
  nationId: z.enum(WORLD_NATION_IDS as unknown as [string, ...string[]]),
  sectorId: z.enum(INDUSTRY_SECTOR_IDS as unknown as [string, ...string[]]),
});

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
}
