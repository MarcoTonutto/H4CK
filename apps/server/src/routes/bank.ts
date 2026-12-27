import type { FastifyInstance } from "fastify";
import {
  DEV_MONEY_GRANT,
  type BankSummaryResponse,
  type LedgerEntry,
} from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import { getGlobalClock } from "../clock.js";
import { config } from "../config.js";
import {
  assertDevCheatsEnabled,
  grantDevMoney,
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
  const economy = await getPlayerEconomy(accountId);
  const money = Number(economy.money);

  const rows = await listLedger(accountId, 40);
  const ledger: LedgerEntry[] = rows.map((r) => ({
    id: r.id,
    amount: Number(r.amount),
    balanceAfter: Number(r.balance_after),
    kind: r.kind,
    memo: r.kind.startsWith("amarket_")
      ? r.memo.replace(/^Amarket /, "BigBlackMarket ")
      : r.memo,
    createdAt: r.created_at.toISOString(),
  }));

  const body: BankSummaryResponse = {
    money,
    ledger,
    gameDayUtc: getGlobalClock().gameDayUtc,
  };
  if (config.devCheats) {
    body.devCheats = true;
    body.devMoneyGrant = DEV_MONEY_GRANT;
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
   * DEV-only: grant +DEV_MONEY_GRANT once (no auto floor).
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
      const result = await grantDevMoney(user.id);
      const summary = await buildBankSummary(user.id);
      return { ok: true, granted: result.granted, bank: summary };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "DEV grant failed";
      return reply.status(errorStatus(err)).send({ error: message });
    }
  });
}
