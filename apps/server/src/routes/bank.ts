import type { FastifyInstance } from "fastify";
import type { BankSummaryResponse, LedgerEntry } from "@h4ck/shared";
import { requireUser } from "../auth/session.js";
import { getGlobalClock } from "../clock.js";
import { listLedger } from "../economy/ledger.js";
import { getPlayerEconomy } from "../economy/salary.js";

export async function bankRoutes(app: FastifyInstance) {
  app.get("/api/bank", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;

    const economy = await getPlayerEconomy(user.id);
    const rows = await listLedger(user.id, 40);
    const ledger: LedgerEntry[] = rows.map((r) => ({
      id: r.id,
      amount: Number(r.amount),
      balanceAfter: Number(r.balance_after),
      kind: r.kind,
      memo: r.memo,
      createdAt: r.created_at.toISOString(),
    }));

    const body: BankSummaryResponse = {
      money: Number(economy.money),
      ledger,
      gameDayUtc: getGlobalClock().gameDayUtc,
    };
    return body;
  });
}
