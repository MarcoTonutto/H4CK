import type { FastifyInstance } from "fastify";
import {
  DEV_MONEY_FLOOR,
  type BankSummaryResponse,
  type LedgerEntry,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import { getGlobalClock } from "../clock.js";
import { config } from "../config.js";
import {
  assertDevCheatsEnabled,
  ensureDevMoneyFloor,
  grantDevMoneyFloor,
} from "../economy/devCheats.js";
import { listLedger } from "../economy/ledger.js";
import { getPlayerEconomy } from "../economy/salary.js";

function errorStatus(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 500;
}

async function buildBankSummary(
  accountId: string,
): Promise<BankSummaryResponse> {
  let money: number;
  if (config.devCheats) {
    const floor = await ensureDevMoneyFloor(accountId);
    money = floor.money;
  } else {
    const economy = await getPlayerEconomy(accountId);
    money = Number(economy.money);
  }

  const rows = await listLedger(accountId, 40);
  const ledger: LedgerEntry[] = rows.map((r) => ({
    id: r.id,
    amount: Number(r.amount),
    balanceAfter: Number(r.balance_after),
    kind: r.kind,
    memo: r.memo,
    createdAt: r.created_at.toISOString(),
  }));

  const body: BankSummaryResponse = {
    money,
    ledger,
    gameDayUtc: getGlobalClock().gameDayUtc,
  };
  if (config.devCheats) {
    body.devCheats = true;
    body.devMoneyFloor = DEV_MONEY_FLOOR;
  }
  return body;
}

export async function bankRoutes(app: FastifyInstance) {
  app.get("/api/bank", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    return buildBankSummary(user.id);
  });

  /**
   * DEV-only: refill wallet to DEV_MONEY_FLOOR.
   * Returns 404 when NODE_ENV=production or cheats are off.
   */
  app.post("/api/bank/dev/top-up", async (request, reply) => {
    try {
      assertDevCheatsEnabled();
    } catch {
      return reply.status(404).send({ error: "Not found" });
    }

    const user = await requireUser(request, reply);
    if (!user) return;

    try {
      const result = await grantDevMoneyFloor(user.id);
      const summary = await buildBankSummary(user.id);
      return { ok: true, toppedUp: result.toppedUp, bank: summary };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "DEV top-up failed";
      return reply.status(errorStatus(err)).send({ error: message });
    }
  });
}
